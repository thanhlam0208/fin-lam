/* Fin Lâm 5.4.1. Pure journal functions. All money is integral VND. */
'use strict';
const FinLedger=(()=>{
 const names=['accounts','tx','loans','deposits','bills','debts','recurring','budgets','goals','assets'];
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const copy=x=>structuredClone(x);
 const key=(name,id)=>name+'/'+id;
 function entries(d){
   const m=new Map();
   for(const n of names)for(const x of d[n])m.set(key(n,x.id),x);
   for(const [k,v] of Object.entries(d))if(!names.includes(k)&&k!=='loginMode')m.set(key('meta',k),v);
   return m
 }
 function materialize(m){
   const d=Object.fromEntries(names.map(n=>[n,[]]));
   for(const [k,v] of m){
     const p=k.indexOf('/'),name=k.slice(0,p),id=k.slice(p+1);
     if(name==='meta'&&/^[A-Za-z][A-Za-z0-9_]*$/.test(id)&&!names.includes(id)&&!['constructor','prototype','loginMode'].includes(id))d[id]=v;
     else if(names.includes(name)&&id===v.id)d[name].push(v);
     else throw Error('FL_INVALID')
   }
   return d
 }
 // Each change has a before and after image. An empty tuple means absence.
 function diff(before,after){
   const a=entries(before),b=entries(after),out=[];
   for(const k of new Set([...a.keys(),...b.keys()])){
     if(!same(a.get(k),b.get(k)))out.push([k,a.has(k)?[a.get(k)]:[],b.has(k)?[b.get(k)]:[]])
   }
   return out
 }
 function apply(base,changes,reverse=false){
   const m=entries(base);
   for(const [k,a,b] of changes){
     const [was,now]=reverse?[b,a]:[a,b];
     if(!same(m.has(k)?[m.get(k)]:[],was))throw Error('FL_INVALID');
     if(now.length)m.set(k,now[0]);else m.delete(k)
   }
   return materialize(m)
 }
 function group(k,v){
   if(k.startsWith('tx/')){
     for(const [id,n] of [['depositId','deposits'],['loanId','loans'],['billId','bills']])if(v[id])return key(n,v[id]);
     if(v.recurringId)return key('period',v.recurringId+'/'+v.date.slice(0,7))
   }
   if(k.startsWith('budgets/'))return key('budget',JSON.stringify([v.month,v.category]));
   return k
 }
 function groups(d){
   const g=new Map();
   for(const [k,v] of entries(d)){
     const id=group(k,v);
     if(!g.has(id))g.set(id,[]);
     g.get(id).push([k,v])
   }
   for(const list of g.values())list.sort((a,b)=>a[0].localeCompare(b[0]));
   return g
 }
 const signature=t=>JSON.stringify([t.date,t.account,t.type,t.to||'',t.amount,String(t.note||'').trim().toLowerCase(),t.category||'']);
 // Only a user deletion of the exact previous value authorizes its removal.
 function proves(d,n,x){
   return (d.trash52||[]).some(r=>r.kind===n&&r.at>Date.now()-2592000000&&r.item.id===x.id&&same(r.item,x))
 }
 function unexplained(from,to){return missing(from,to).some(([n,x])=>!proves(to,n,x))}
 // A shared daily posting is already reflected in the balance on the device that
 // reconciled it. Compare effects per wallet, not merely "modified since base".
 const zWallet=a=>!!a&&(!!a.yieldConfig||String(a.name||'').toLowerCase().replace(/[^a-z]/g,'')==='zalopay');
 const auto=t=>!!t&&t.type==='in'&&t.id==='yield:'+t.account+':'+t.date;
 function dayOfYield(t){
   if(!auto(t))return '';
   if(validDate(t.yieldDay))return t.yieldDay;
   return t.time==='23:59'?t.date:''
 }
 // Before 5.4, auto IDs used the earning day. From 5.4, the ID uses the
 // following payout date. Link overlapping IDs *before* making decisions:
 // consecutive days form one choice, so a selection cannot shift later indexes.
 function yieldKey(t){
   if(t?.type!=='in')return '';
   let d=dayOfYield(t);
   if(!d&&t.category==='Lãi ZaloPay'&&validDate(t.date))
     d=new Date(Date.parse(t.date)-86400000).toISOString().slice(0,10);
   return d?t.account+'/'+d:''
 }
 function overlapsYield(t,tx){
   const k=yieldKey(t);
   return k&&tx.some(u=>u.id!==t.id&&(auto(t)||auto(u))&&yieldKey(u)===k)
 }
 function yieldChoices(left,right,decide,out){
   const slots=new Map(),edges=new Map(),taken=new Set();
   for(const side of [left,right])for(const [id,list] of side){
     if(!id.startsWith('tx/'))continue;
     const t=list[0][1],k=yieldKey(t);
     if(!k)continue;
     if(!slots.has(k))slots.set(k,[]);
     slots.get(k).push({side,id,t})
   }
   function link(x,y){
     if(!edges.has(x))edges.set(x,[]);
     edges.get(x).push(y)
   }
   for(const items of slots.values()){
     // Previously coexisting postings are never rewritten by this upgrade.
     if(items.length!==2)continue;
     for(const i of items)for(const j of items){
       if(i.side!==j.side&&i.id!==j.id&&(auto(i.t)||auto(j.t)))link(i.id,j.id)
     }
   }
   for(const id of edges.keys()){
     if(taken.has(id))continue;
     const keys=new Set([id]);
     for(const k of keys){
       taken.add(k);
       for(const j of edges.get(k))keys.add(j)
     }
     const rows=map=>[...keys].flatMap(k=>map.get(k)||[]).sort((a,b)=>a[0].localeCompare(b[0]));
     const selected=decide('yieldPair',rows(left),rows(right));
     for(const [k,v] of selected)out.set(k,[[k,v]])
   }
   return taken
 }
 function effect(t,wallet){
   if(!t)return '';
   const incoming=t.type==='transfer'&&t.to===wallet;
   if(t.account!==wallet&&!incoming)return '';
   return JSON.stringify([t.account,t.to||'',t.type,t.amount,t.date,t.time||'',
      !!t.reconciled,auto(t)?dayOfYield(t):t.category==='Lãi ZaloPay'])
 }
 // Cursor movement is automatic, but a change of rate, activation, opening
 // balance, exceptions or other user settings is never decided by a timestamp.
 function cursorMerge(old,left,right){
   const [o,l,r]=[old,left,right].map(x=>x?.[0]?.[1]);
   if(!o?.yieldConfig||!l?.yieldConfig||!r?.yieldConfig)return;
   const bare=a=>({...a,yieldConfig:{...a.yieldConfig,nextDate:''}});
   if(!same(bare(o),bare(l))||!same(bare(o),bare(r)))return;
   const [b,x,y]=[o,l,r].map(a=>a.yieldConfig.nextDate);
   if([b,x,y].every(validDate)&&x>=b&&y>=b)return x>=y?left:right
 }
 function balanceReviews(base,local,remote,policy){
   const index=d=>({tx:new Map(d.tx.map(t=>[t.id,t])),accounts:new Map(d.accounts.map(a=>[a.id,a]))});
   const b=index(base),l=index(local),r=index(remote),checks=new Map(),result=[];
   const touch=(key,side)=>{
     if(!checks.has(key))checks.set(key,new Set());
     checks.get(key).add(side)
   };
   // Include edits, moved and undone corrections. Shared historical adjustments
   // must never prompt just because a later transaction appeared on one device.
   for(const [side,mine,other] of [['local',l,r],['remote',r,l]]){
     for(const [id,t] of mine.tx){
       if(!t.reconciled)continue;
       if(effect(t,t.account)!==effect(b.tx.get(id),t.account)&&
          effect(t,t.account)!==effect(other.tx.get(id),t.account))touch(t.account,side)
     }
     for(const [id,t] of b.tx)if(t.reconciled){
       const row=mine.tx.get(id);
       if((!row?.reconciled||row.account!==t.account)&&effect(row,t.account)!==effect(other.tx.get(id),t.account))
         touch(t.account,side)
     }
   }
   if(!checks.size)return result;
   const keys=new Set([...b.tx.keys(),...l.tx.keys(),...r.tx.keys()]);
   const involvesZ=id=>[b,l,r].some(i=>zWallet(i.accounts.get(id)));
   const linksZ=t=>t?.type==='transfer'&&(involvesZ(t.account)||involvesZ(t.to));
   for(const [id,sides] of checks){
     const w=b.accounts.get(id),x=l.accounts.get(id),y=r.accounts.get(id);
     // A whole wallet only known to one side on re-link already requires
     // manual review of the proposed union. There is no opposite balance.
     if(!w&&(!x||!y))continue;
     let connected=involvesZ(id);
     let needs=!!policy.unknown;
     const opening=x?.opening!==y?.opening;
     if(opening&&(sides.has('local')&&y?.opening!==w?.opening||sides.has('remote')&&x?.opening!==w?.opening))needs=true;
     const changes=[];
     for(const key of keys){
       const prev=b.tx.get(key),left=l.tx.get(key),right=r.tx.get(key);
       const a=effect(left,id),c=effect(right,id);
       if(a===c)continue;
       const old=effect(prev,id);
       if(sides.has('local')&&c!==old||sides.has('remote')&&a!==old)needs=true;
       if(!connected&&(linksZ(prev)||linksZ(left)||linksZ(right)))connected=true;
       changes.push({left:a?left:null,right:c?right:null})
     }
     if(needs){
       if(!policy.reviewBalances||!connected||!x||!y||x.kind==='cash'||y.kind==='cash')throw Error('FL_REVIEW');
       result.push({id,opening,changes})
     }
   }
   return result
 }
 function merge(base,local,remote,choices=[],policy={}){
   // A one-sided omission at upgrade is not proof of intentional deletion.
   const drops=(was,now)=>was?.some(([k])=>!now?.some(([j])=>j===k));
   const a=groups(base),l=groups(local),r=groups(remote),out=new Map(),conflicts=[];
   function decide(id,left,right,both=false){
     const i=conflicts.length;
     conflicts.push({id,left,right,both});
     return choices[i]==='local'?left:choices[i]==='both'&&both?[...left,...right]:right
   }
   const yieldIDs=yieldChoices(l,r,decide,out);
   for(const id of new Set([...a.keys(),...l.keys(),...r.keys()])){
     if(yieldIDs.has(id))continue;
     const old=a.get(id),left=l.get(id),right=r.get(id);
     let chosen,advanced;
     if(id==='meta/trash52')continue;
     if(id==='meta/savedAt'||id==='meta/undoTx')chosen=left;
     else if(id==='meta/clients43')chosen=right;
     else if(same(left,right))chosen=left;
     else if(id.startsWith('accounts/')&&(advanced=cursorMerge(old,left,right)))chosen=advanced;
     else if(old?.length===1&&!id.startsWith('meta/')&&(!left||!right)&&same(old,left||right)&&proves(left?remote:local,old[0][0].split('/')[0],old[0][1]))chosen=undefined;
     else if(!old&&(!left||!right)&&!id.startsWith('meta/')&&(left||right).some(([k,x])=>((left?remote:local).trash52||[]).some(r=>r.kind===k.split('/')[0]&&r.item.id===x.id&&!(base.trash52||[]).some(prev=>same(prev,r)))))chosen=decide(id,left,right);
     else if(policy.protect&&!id.startsWith('meta/')&&(drops(old,left)||drops(old,right)))chosen=decide(id,left,right);
     else if(same(old,right))chosen=left;
     else if(same(old,left))chosen=right;
     else chosen=decide(id,left,right);
     if(chosen)out.set(id,chosen)
   }
   // Independent devices may create distinct IDs for the same expense.
   const other=new Map();
   for(const [id,list] of r)if(id.startsWith('tx/')&&!a.has(id)&&!l.has(id)&&!auto(list[0][1])&&!yieldIDs.has(id)){
     const sig=signature(list[0][1]);
     if(!other.has(sig))other.set(sig,[]);
     other.get(sig).push(id)
   }
   for(const [id,list] of l)if(id.startsWith('tx/')&&!a.has(id)&&!r.has(id)&&!auto(list[0][1])&&!yieldIDs.has(id)){
     const peer=other.get(signature(list[0][1]))?.shift();
     if(peer){
       const check=list[0][1].reconciled&&r.get(peer)[0][1].reconciled;
       const use=decide(check?'duplicateCheck':'duplicate',list,r.get(peer),!check);
       out.delete(peer);out.set(id,use)
     }
   }
   const rows=new Map();
   for(const g of out.values())for(const [k,v] of g){
     if(rows.has(k))throw Error('FL_REVIEW');
     rows.set(k,v)
   }
   const data=materialize(rows);
   // A user-confirmed deletion during review also resolves an older, unmarked omission.
   const confirmed=[];
   conflicts.forEach(({left,right,id},i)=>{
     if(id.startsWith('meta/')||id==='duplicate')return;
     if(['duplicateCheck','yieldPair'].includes(id)&&['local','remote'].includes(choices[i])){
       for(const [k,item] of (choices[i]==='local'?right:left))
         if(!rows.has(k))confirmed.push({kind:'tx',item:copy(item),at:Date.now()});
       return
     }
     const discarded=choices[i]==='local'&&!left?right:choices[i]==='remote'&&!right?left:null;
     if(discarded?.length!==1)return;
     const [k,item]=discarded[0],kind=k.split('/')[0];
     if(names.includes(kind)&&!rows.has(k))confirmed.push({kind,item:copy(item),at:Date.now()})
   });
   if(local.trash52||remote.trash52||confirmed.length){
     const trash=new Map();
     for(const r of [...(remote.trash52||[]),...(local.trash52||[])]){
       const k=key(r.kind,r.item.id);
       if(!rows.has(k)&&r.at>Date.now()-2592000000&&(!trash.has(k)||trash.get(k).at<r.at))trash.set(k,r)
     }
     for(const d of confirmed)trash.set(key(d.kind,d.item.id),d);
     data.trash52=[...trash.values()].sort((a,b)=>a.at-b.at||a.item.id.localeCompare(b.item.id))
   }
   const reviews=balanceReviews(base,local,remote,policy);
   return {data,conflicts,reviews}
 }
 function missing(from,to){
   const result=[];
   for(const n of names){
     const have=new Set(to[n].map(x=>x.id));
     for(const x of from[n])if(!have.has(x.id))result.push([n,x])
   }
   return result
 }
 function sharedWallet(a,b){
   const ids=new Set(a.accounts.filter(x=>x.kind!=='cash').map(x=>x.id));
   return b.accounts.some(x=>ids.has(x.id))
 }
 function emptyBook(d){
   return !names.some(n=>n!=='accounts'&&d[n].length)&&!d.accounts.some(a=>a.opening!==0)&&!d.undoTx
 }
 function validDate(s){
   return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s
 }
 function inspect(d){
   const issues=new Set(),add=t=>issues.add(t),wallet=new Set(d.accounts.map(a=>a.id)),period=new Set(),budget=new Set(),index=new Map(d.tx.map(t=>[t.id,t]));
   const moneyOK=x=>Number.isSafeInteger(x)&&x>=0;
   for(const n of names)for(const item of d[n])if(!item||typeof item.id!=='string'||!item.id.trim()||item.id.length>240)add('Mã bản ghi không hợp lệ');
   const balances=new Map(d.accounts.map(a=>[a.id,BigInt(a.opening)]));
   for(const t of d.tx){
     const amount=BigInt(t.amount);
     balances.set(t.account,balances.get(t.account)+(['adjustIn','in'].includes(t.type)?amount:-amount));
     if(t.type==='transfer')balances.set(t.to,balances.get(t.to)+amount);
     if(t.recurringId){const k=t.recurringId+'/'+t.date.slice(0,7);if(period.has(k))add('Lặp giao dịch định kỳ');period.add(k)}
     if(t.yieldAuto&&(t.type!=='in'||t.id!=='yield:'+t.account+':'+t.date))add('Sai mã lãi hằng ngày')
   }
   for(const a of d.accounts)if(!Number.isSafeInteger(balanceFor(d,a))||BigInt(balanceFor(d,a))!==balances.get(a.id))add('Sai số dư hoặc quá giới hạn tính toán');
   if(Object.values(financials(d)).some(x=>!Number.isSafeInteger(x)))add('Tổng tài sản vượt giới hạn chính xác');
   for(const x of d.budgets){
     const k=JSON.stringify([x.category,x.month]);if(budget.has(k))add('Trùng ngân sách tháng');budget.add(k)
   }
   for(const r of d.recurring)if(!wallet.has(r.account)||!moneyOK(r.amount)||!r.amount||!Number.isInteger(r.day)||r.day<1||r.day>31||!['in','out'].includes(r.type)||r.auto&&!validDate(r.next))add('Kiểm tra lịch giao dịch định kỳ');
   for(const x of d.debts)if(!moneyOK(x.amount)||x.due&&!validDate(x.due))add('Công nợ không hợp lệ');
   for(const x of d.bills){
     const ts=d.tx.filter(t=>t.billId===x.id),t=ts[0];
     if(!validDate(x.due)||!wallet.has(x.account)||!moneyOK(x.amount)||ts.length!==(x.paid?1:0)||t&&(t.amount!==x.amount||t.type!=='out'||t.account!==x.account))add('Hóa đơn và giao dịch không khớp')
   }
   for(const x of d.loans){
     const p=x.payments.reduce((s,t)=>s+t.principal,0),t=index.get(x.fundTx);
     if(p+x.amount>x.original||x.fundTx&&(!t||t.loanId!==x.id||t.type!=='adjustIn'||t.amount!==x.amount+p||t.account!==x.account))add('Dư nợ và tiền giải ngân không khớp');
     const ids=new Set();
     for(const q of x.payments)for(const id of q.txIds||[]){
       const t=index.get(id);
       if(ids.has(id)||!t||t.loanId!==x.id||t.account!==q.account||t.date!==q.date)add('Giao dịch trả nợ sai ví hoặc sai ngày');
       ids.add(id)
     }
   }
   for(const x of d.deposits){
     const t=index.get(x.fundTx),ids=new Set();
     if(x.fundTx&&(!t||t.type!=='adjustOut'||t.amount!==x.principal||t.account!==x.account||t.depositId!==x.id||t.date!==x.start))add('Gốc tiền gửi không khớp với ví nguồn');
     for(const p of x.interestPayments||[]){
       const t=index.get(p.txId);
       if(!t||ids.has(p.txId)||t.depositId!==x.id||t.type!=='in'||t.amount!==p.amount||t.date!==p.date||t.account!==p.account||p.date<x.start||x.closed&&p.date>x.closedDate)add('Sai liên kết lãi định kỳ');
       ids.add(p.txId)
     }
     if(x.closed&&x.settleAccount){
       const ts=d.tx.filter(t=>t.depositId===x.id&&t.id!==x.fundTx&&!ids.has(t.id));
       if(ts.some(t=>t.account!==x.settleAccount||t.date!==x.closedDate)||sum(ts,'adjustIn')!==Math.min(x.actual,x.principal)||sum(ts,'in')!==Math.max(0,x.actual-x.principal))add('Sai tiền tất toán')
     }
   }
   return [...issues]
 }
 return {build541:true,overlapsYield,proves,unexplained,names,missing,sharedWallet,emptyBook,diff,apply,merge,inspect,signature,validDate}
})();
