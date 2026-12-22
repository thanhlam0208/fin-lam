/* Fin Lâm 4.3. Schedules use device-local calendar dates. */
'use strict';
window.Fin43=(()=>{
 const fmt=x=>db.preferences.hide?'•••• ₫':money(x);
 const pad=x=>String(x).padStart(2,'0');
 const due=(ym,day)=>ym+'-'+pad(Math.min(day,new Date(+ym.slice(0,4),+ym.slice(5,7),0).getDate()));
 const first=(start,day)=>{const d=due(start.slice(0,7),day);return d>=start?d:nextDue(d,day)};
 const recorded=(d,id,date)=>d.tx.some(t=>t.recurringId===id&&t.date.startsWith(date.slice(0,7)));
 const entry=(r,date)=>({id:'period:'+r.id+':'+date.slice(0,7),date,type:r.type,account:r.account,category:r.category,amount:r.amount,note:r.name,recurringId:r.id});
 const near=(d,r,date)=>d.tx.some(t=>!t.recurringId&&t.account===r.account&&t.type===r.type&&t.date===date&&t.amount===r.amount);
 function occurrences(d,r){
   if(r.auto)return r.next;
   let date=due(today().slice(0,7),r.day);
   if(r.start&&date<r.start)date=first(r.start,r.day);
   if(recorded(d,r.id,date))date=nextDue(date,r.day);
   return date
 }
 function notifications(){
   const now=today(),events=upcoming();
   for(const x of db.debts)if(x.amount>0&&x.due)events.push({name:x.name,date:x.due,kind:x.kind,id:x.id,act:'debt'});
   for(const x of db.recurring){
     const date=occurrences(db,x);
     if(date&&(!x.stop||date<=x.stop)&&!recorded(db,x.id,date))events.push({name:x.name,date,kind:x.auto&&date<=now?'Cần kiểm tra':x.type==='in'?'Thu định kỳ':'Chi định kỳ',id:x.id,act:'recurring'})
   }
   const soon=events.filter(e=>e.date&&dayDiff(now,e.date)<=7).sort((a,b)=>a.date.localeCompare(b.date));
   if(!soon.length)return '';
   const rows=soon.map(e=>{
     const n=dayDiff(now,e.date);
     return `<button class="event43" data-act="${esc(e.act)}" data-id="${esc(e.id)}"><span><b>${esc(e.name)}</b><small>${esc(e.kind)} · ${esc(dateVN(e.date))}</small></span><strong class="${n<=0?'neg':'warn'}">${n<0?'Quá '+(-n)+' ngày':n===0?'Hôm nay':n===1?'Ngày mai':'Còn '+n+' ngày'}</strong></button>`
   });
   return `<section class="card notices43" aria-label="Nhắc việc đến hạn"><div class="row"><h3>${glyph('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12a2 2 0 0 0 4 0"/>')} Nhắc việc</h3><small>${rows.length} khoản · 7 ngày tới và quá hạn</small></div>${rows.slice(0,3).join('')}${rows.length>3?'<details><summary>Xem thêm '+(rows.length-3)+' khoản</summary>'+rows.slice(3).join('')+'</details>':''}</section>`
 }
 actions.recurring=id=>{
   const x=db.recurring.find(r=>r.id===id)||{},day=x.day||+today().slice(8);
   dialog('Giao dịch định kỳ',
     field('Tên','name',x.name)+select('Loại','type',opt([['out','Chi'],['in','Thu']],x.type))+
     select('Tài khoản','account',accounts(x.account,true))+select('Danh mục','category',categories(x.category))+
     num('Số tiền','amount',x.amount||'',1)+field('Ngày mỗi tháng','day',day,'number','min="1" max="31"')+
     select('Cách ghi','mode',opt([['ask','Tôi xác nhận'],['auto','Tự ghi khi mở ứng dụng']],x.auto?'auto':'ask'))+
     field('Tính từ ngày','start',x.start||x.next||today(),'date')+field('Ngày kết thúc (tùy chọn)','stop',x.stop||'','date').replace(' required','')+
     '<p class="muted">Nếu thiếu ngày, lấy ngày cuối tháng. Tự ghi bù tối đa 12 kỳ mỗi lượt. Nếu thiếu tiền hoặc có khoản tương tự, hãy kiểm tra trước khi ghi. App chỉ ghi sổ nội bộ.</p>',
     async v=>{
       const day=+v.day,auto=v.mode==='auto',start=v.start;
       if(!v.name.trim()||v.stop&&v.stop<start||!Number.isInteger(day)||day<1||day>31||!v.account)throw Error('Kiểm tra tên, ví và thời gian');
       if(v.type==='in'&&isCash(db.accounts.find(a=>a.id===v.account)))throw Error('Tiền mặt chỉ dùng để ghi chi');
       const next=first(x.auto&&start===x.start&&day===x.day?x.next:start,day);
       if(auto&&next<today()&&!confirm('Tự ghi bù từ '+dateVN(next)+'?'))throw Error('Đã hủy thao tác');
       await upsert('recurring',{id:id||uid(),name:v.name.trim(),day,auto,next,start,stop:v.stop,account:v.account,category:v.category,type:v.type,amount:+v.amount});
       setTimeout(runDaily,300)
     },id?()=>remove('recurring',id):null);
   if(x.auto&&x.next<=today()&&(!x.stop||x.next<=x.stop)){
     const p=document.createElement('p');
     p.innerHTML=`<strong>Kiểm tra kỳ ${dateVN(x.next)}</strong><br>${btn('skip43','Bỏ qua kỳ này',id)} ${btn('due43','Ghi kỳ này',id)}`;
     p.querySelectorAll('button').forEach(b=>b.type='button');
     $('#editor').prepend(p)
   }
 };
 actions.skip43=id=>{
   const r=db.recurring.find(x=>x.id===id);
   if(!r||!confirm('Bỏ qua kỳ '+dateVN(r.next)+'? Không thay đổi số dư.'))return;
   $('#modal').close();return commit(()=>r.next=nextDue(r.next,r.day))
 };
 function post(id,catchup){
   const r=db.recurring.find(x=>x.id===id);
   if(!r)return;
   const date=catchup?r.next:due(month,r.day);
   if(recorded(db,id,date))return alert('Đã ghi nhận kỳ này.');
   if(date>today()||r.start&&date<r.start||r.stop&&date>r.stop||r.auto&&date<r.next)return alert('Kỳ nằm ngoài lịch hoặc đã bỏ qua.');
   if(!confirm((near(db,r,date)?'Có khoản cùng số tiền, tài khoản và ngày. ':'')+'Ghi '+r.name+' · '+fmt(r.amount)+' ngày '+dateVN(date)+'?'))return;
   if(catchup)$('#modal').close();
   return commit(()=>{db.tx.push(entry(r,date));if(r.auto&&r.next===date)r.next=nextDue(date,r.day)})
 }
 actions.postRecurring=id=>post(id,false);
 actions.due43=id=>post(id,true);
 function accrue(d,now){
   let n=0;
   for(const r of d.recurring.filter(x=>x.auto)){
     const a=d.accounts.find(x=>x.id===r.account);
     if(!a)continue;
     for(let i=0;i<12&&r.next<=now&&(!r.stop||r.next<=r.stop);i++){
       const date=r.next;
       if(!recorded(d,r.id,date)){
         if(near(d,r,date)||r.type==='out'&&!isCash(a)&&Math.min(balanceFor(d,a,date),balanceFor(d,a))<r.amount)break;
         d.tx.push(entry(r,date));n++
       }
       r.next=nextDue(date,r.day)
     }
   }
   return n
 }
 let running=false,seenDay=today(),retry;
 async function runDaily(){
   if(!db||running||document.hidden)return;
   clearTimeout(retry);retry=null;
   if(busy||$('#modal').open||$('#ask50').open||window.FinUI?.swiping?.()||window.FinCloud?.active()){
     retry=setTimeout(runDaily,4000);return
   }
   const day=today();
   if(vaultRaw)FinSafe.rotate(vaultRaw);
   if(day!==seenDay){
     if(month===seenDay.slice(0,7))month=day.slice(0,7);
     seenDay=day;render()
   }
   running=true;
   try{
     if(db.recurring.some(x=>x.auto&&x.next<=day&&(!x.stop||x.next<=x.stop))){
       const test=structuredClone(db),n=accrue(test,day);
       if(n||JSON.stringify(db.recurring)!==JSON.stringify(test.recurring)){
         await commit(()=>{db.tx=test.tx;db.recurring=test.recurring});
         if(n&&db)showToast('Đã ghi '+n+' giao dịch định kỳ')
       }
     }
     if(db)await refreshYield()
   }catch(e){FinSafe.log('auto',e);if(db)showToast('Tạm ngừng tự ghi. Hãy kiểm tra lịch và số dư.')}
   finally{running=false}
 }
 function clock(){
   if(document.hidden||!db)return;
   const el=$('#clock43'),d=new Date();
   if(el){el.textContent=[d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join(':');el.title='Giờ thiết bị · '+dateVN(today())}
   if(today()!==seenDay&&!retry)runDaily()
 }
 setInterval(clock,1000);setInterval(runDaily,60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){clock();runDaily()}});
 window.addEventListener('pageshow',clock);
 actions.reconcile=()=>{
   const wallets=db.accounts.filter(tracked);
   let current,history,p,opened;
   dialog('Đối soát số dư',select('Tài khoản','account',opt(wallets.map(x=>[x.id,x.name])))+
     moneyField('Số dư bạn nhìn thấy tại ngân hàng hoặc ví','actual','',-9000000000000)+
     '<div id="reconcile43" aria-live="polite"></div><small>Điều chỉnh số dư không tính vào thu chi.</small>',
     async v=>{
       const a=db.accounts.find(x=>x.id===v.account),actual=Number(v.actual);
       if(!a||a.id!==current||!Number.isSafeInteger(actual))throw Error('Chọn ví và kiểm tra số dư.');
       if(opened!==vaultRaw||p&&p.day!==Zalo54.now()){
         current=null;paint();throw Error('Sổ hoặc ngày vừa thay đổi. Kiểm tra lại số dư mới rồi lưu.')
       }
       const before=p?p.total:balance(a),delta=actual-before;
       if(!delta&&(!p||!p.credits.length)){showToast('Đã khớp số dư.');return}
       const prompt=delta?'Điều chỉnh '+a.name+' từ '+fmt(before)+' thành '+fmt(actual)+'?':'Số dư đã khớp sau khi cộng lãi. Lưu lãi đến hạn?';
       if(!confirm(prompt))throw Error('Đã hủy thao tác');
       const notice=p?await commit(()=>Zalo54.reconcile(db,p,actual)):
         await upsert('tx',{id:uid(),type:delta>0?'adjustIn':'adjustOut',account:a.id,amount:Math.abs(delta),date:today(),time:new Date().toTimeString().slice(0,5),category:'Khác',note:'Đối soát số dư',reconciled:true});
       if(db&&!notice)showToast(delta?'Đã đối soát và cập nhật số dư.':'Đã ghi lãi, số dư đã khớp.');
       return notice
     });
   const form=$('#editor');
   function paint(){
     const a=wallets.find(x=>x.id===form.elements.account.value);
     if(!a)return;
     if(current!==a.id){
       if(current)form.elements.actual.value='';
       current=a.id;opened=vaultRaw;
       p=isZalo(a)?Zalo54.preview(db,a):null;
       history=sorted(db.tx.filter(t=>t.account===a.id||t.type==='transfer'&&t.to===a.id))
     }
     const amt=formValues(form,false).actual,b=p?p.total:balance(a),delta=+amt-b;
     const row=t=>{const pos=t.account===a.id?['in','adjustIn'].includes(t.type):true;return `<div class="row item wrap"><small>${dateVN(t.date)} · ${esc(t.note||t.category)}</small><b>${pos?'+':'−'}${fmt(t.amount)}</b></div>`};
     const similar=amt!==''&&delta?history.filter(t=>t.amount===Math.abs(delta)).slice(0,3):[];
     let extra='';
     if(p){
       const {active,waiting}=Zalo54.breakdown(p,amt===''?b:+amt);
       if(p.enabled)extra='<div class="amounts541"><div><small>Đang sinh lời</small><b>'+fmt(active)+'</b></div><div><small>Đang chờ</small><b>'+fmt(waiting)+'</b></div></div>';
       extra+='<small class="hint541">Nhập tổng số dư ZaloPay, gồm cả phần chờ. Nếu vừa nạp hoặc rút, hãy ghi giao dịch đó trước. Đối soát chỉ sửa phần chênh lệch.</small>'
     }
     $('#reconcile43').innerHTML=`<div class="readout43"><small>${p?.due?'Sổ sau khi tính lãi đến hạn':'Số dư trong sổ'}</small><strong>${fmt(b)}</strong>${p?.due?'<small>Đã tính thêm '+fmt(p.due)+' lãi ước tính trong bản xem trước.</small>':''}${amt!==''?'<p>'+(delta?'Chênh lệch '+(delta>0?'+':'')+fmt(delta):'Đã khớp số dư')+'</p>':''}${extra}</div>${similar.length?'<h3>Khoản trùng mức chênh</h3>'+similar.map(row).join(''):''}<details><summary>Gần đây · ${esc(a.name)}</summary>${history.slice(0,7).map(row).join('')||'<small>Chưa có giao dịch</small>'}</details>`
   }
   form.addEventListener('input',paint);form.addEventListener('change',paint);paint()
 };
 function forecast(days,now=today(),d=db){
   const end=dateShift(days,now),wallets=new Set(d.accounts.filter(a=>['bank','wallet'].includes(a.kind)).map(a=>a.id));
   const rows=[],add=(date,name,amount)=>{if(date>=now&&date<=end&&amount)rows.push({date,name,amount})};
   const start=dateShift(-29,now);
   const past=d.tx.filter(t=>t.type==='out'&&t.date>=start&&t.date<=now&&wallets.has(t.account)&&!t.recurringId&&!t.billId&&!t.loanId);
   const daily=sum(past,'out')/30;
   for(const x of d.bills)if(!x.paid&&wallets.has(x.account))add(x.due,x.name,-x.amount);
   for(const x of d.deposits)if(!x.closed)add(x.end,x.name+' · dự kiến tất toán',depositCalc(x).total);
   for(const x of d.recurring){
     if(!wallets.has(x.account))continue;
     let date=first([now,x.start||now,x.auto?x.next:now].sort().at(-1),x.day);
     for(let i=0;i<5&&date<=end&&(!x.stop||date<=x.stop);i++,date=nextDue(date,x.day))
       if(!recorded(d,x.id,date)&&!near(d,x,date))add(date,x.name,x.type==='out'?-x.amount:x.amount)
   }
   let missing=0;
   for(const x of d.loans){
     if(!x.amount||x.due>end||x.due<now)continue;
     let principal=x.amount,date=x.due;
     for(let i=0;i<5&&date<=end&&principal;i++){
       const last=x.frequency==='once'||x.end&&date>=x.end;
       if(!last&&!x.installment){missing++;break}
       const part=last?principal:Math.min(principal,x.installment);
       add(date,x.name+' · gốc và lãi ước tính',-part-Math.round(principal*(x.rate||0)/1200));
       principal-=part;
       if(last)break;
       const next=nextDue(date,x.payDay);date=x.end&&x.end<next?x.end:next
     }
   }
   rows.sort((a,b)=>a.date.localeCompare(b.date));
   const inc=totalBy(rows.filter(t=>t.amount>0),t=>t.amount),out=-totalBy(rows.filter(t=>t.amount<0),t=>t.amount),flex=Math.round(daily*days);
   const initial=financials(d).liquid;
   let low='',total=initial;
   for(let i=0;i<=days;i++){
     const date=dateShift(i,now);
     total+=totalBy(rows.filter(t=>t.date===date),t=>t.amount);
     if(!low&&total-Math.round(daily*i)<0)low=date
   }
   return {end,rows,inc,out,flex,initial,balance:initial+inc-out-flex,missing,low}
 }
 let horizon=30;
 function prediction(){
   const v=forecast(horizon);
   return `<section class="card insight43"><div class="row wrap"><h3>Dự báo dòng tiền</h3><div class="period43">${[30,60,90].map(n=>`<button data-act="horizon43" data-id="${n}" aria-pressed="${n===horizon}">${n} ngày</button>`).join('')}</div></div>
     <div class="readout43"><small>Khả dụng dự kiến · ${dateVN(v.end)}</small><strong class="${v.balance<0?'neg':'pos'}">${fmt(v.balance)}</strong>${v.low?'<p class="neg">Có thể thiếu tiền từ '+dateVN(v.low)+'</p>':''}</div>
     ${[['Hiện có',v.initial],['Dự kiến nhận',v.inc],['Chi theo lịch',-v.out],['Chi thường ngày',-v.flex]].map(([t,n])=>`<div class="row wrap"><small>${t}</small><b>${fmt(n)}</b></div>`).join('')}
     ${v.missing?'<p class="warn">'+v.missing+' khoản vay chưa rõ gốc mỗi kỳ. Cập nhật trong Tài sản để đưa vào dự báo.</p>':''}
     <details><summary>Lịch và cách ước tính</summary>${v.rows.map(t=>`<div class="row item wrap"><small>${dateVN(t.date)} · ${esc(t.name)}</small><b>${fmt(t.amount)}</b></div>`).join('')}
     <p>Tính từ hôm nay, giả định nhận toàn bộ khoản đáo hạn về ví, lãi vay tạm tính theo tháng. Lấy chi lẻ từ ngân hàng và ví trong 30 ngày chia 30. Loại trừ hóa đơn và khoản định kỳ đã liên kết khỏi chi lẻ. Không tính tiền mặt, khoản quá hạn và công nợ tự theo dõi. Sổ ít dữ liệu có thể dự báo thiếu.</p></details></section>`
 }
 actions.horizon43=id=>{if([30,60,90].includes(+id)){horizon=+id;$('.insight43').outerHTML=prediction()}};
 function period(m){
   const rows=db.tx.filter(t=>t.date.startsWith(m)),inc=sum(rows,'in'),out=sum(rows,'out'),profit=totalBy(rows.filter(earningSource),t=>t.amount);
   return {m,inc,out,profit,net:inc-out,count:rows.filter(t=>t.type==='out').length}
 }
 function history(){
   let months=[month];
   for(let i=1;i<12;i++)months.push(prevMonth(months[i-1]));
   return months.map(period)
 }
 actions.csv43=()=>{
   if(!confirm('Xuất báo cáo 12 tháng dạng CSV có số tiền hiển thị rõ?'))return;
   const lines=history().map(x=>[x.m,x.inc,x.out,x.net,x.profit,x.count].join(','));
   download('Bao-cao-'+month+'.csv','\uFEFFTháng,Thu,Chi,Thu trừ chi,Lãi trong thu,Số lần chi\r\n'+lines.join('\r\n'),'text/csv;charset=utf-8')
 };
 function insights(){
   const list=history(),x=list[0],rows=monthTx().filter(t=>t.type==='out');
   const categories=new Map();
   for(const t of rows){const k=t.category||'Khác',r=categories.get(k)||{n:0,total:0};r.n++;r.total+=t.amount;categories.set(k,r)}
   const frequent=[...categories].sort((a,b)=>b[1].n-a[1].n)[0];
   const hi=[...rows].sort((a,b)=>b.amount-a.amount)[0],wk=sum(rows.filter(t=>[6,0].includes(new Date(t.date+'T12:00:00').getDay())),'out');
   const avg=rows.length?Math.round(x.out/rows.length):0;
   const prev=list.slice(1,4).filter(t=>t.count);
   const baseline=prev.length?Math.round(totalBy(prev,t=>t.out)/prev.length):0;
   return `<section class="card habits43"><h3>Thói quen chi tiêu · ${month.slice(5)}/${month.slice(0,4)}</h3>
   ${rows.length?`<p>${x.count} khoản chi · trung bình <b>${fmt(avg)}</b> mỗi lần.</p><p>Thường chi cho <b>${esc(frequent[0])}</b> nhất, ${frequent[1].n} lần. Cuối tuần chiếm ${Math.round(wk/x.out*100)}% tổng chi.</p>
   <p>Khoản lớn nhất · ${esc(hi.note||hi.category)} · ${fmt(hi.amount)} · ${dateVN(hi.date)}</p>
   ${baseline?'<small>Bình quân '+prev.length+' tháng có chi gần nhất trong 3 tháng trước · '+fmt(baseline)+'</small>':''}`:'<p>Chưa có khoản chi trong tháng này.</p>'}
   <div class="row wrap"><h3>Báo cáo 12 tháng</h3>${btn('csv43','Xuất CSV')}</div>
   <p>Thu trừ chi tháng này · <b class="${x.net<0?'neg':'pos'}">${fmt(x.net)}</b></p>
   <small>Thu đã bao gồm ${fmt(x.profit)} tiền lãi, kể cả lãi tạm tính. Chuyển nội bộ và điều chỉnh số dư được tách riêng.</small>
   <details><summary>Chi tiết theo tháng</summary>${list.map(t=>`<div class="item"><div class="row wrap"><b>${t.m}</b><strong>${fmt(t.net)}</strong></div><small>Thu ${fmt(t.inc)} · Chi ${fmt(t.out)}</small></div>`).join('')}</details></section>`
 }
 const stats4=stats,settings4=settings;
 stats=()=>stats4()+prediction()+insights();
 settings=()=>settings4()+FinSafe.panel();
 function validateChange(old,d){
   const issues=auditData(d);
   if(issues.length){
     const prior=new Set(auditData(old)),novel=issues.find(x=>!prior.has(x));
     if(novel){FinSafe.log('audit','FL_AUDIT');throw Error(novel+'. Chưa lưu thay đổi.')}
   }
 }
 let measureTimer;
 return {build541:true,build53:true,storage44:true,accrue,forecast,notifications,validateChange,inspect:FinLedger.inspect,running:()=>running,log:FinSafe.log,
   runDaily,opened(){clock();runDaily();FinSafe.measure()},stored(raw){FinSafe.rotate(raw);clearTimeout(measureTimer);measureTimer=setTimeout(()=>{if(db)FinSafe.measure()},2500)}}
})();
