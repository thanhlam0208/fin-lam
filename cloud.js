/* Fin Lâm 5.4.1 · optional Firebase channel. No financial data in configuration or Auth. */
(()=>{
'use strict';
const CFG='finlam.cloud.40.config',LINK='finlam.cloud.40.link',PART=720000,MAX_PARTS=8,KEEP=5;
const random=n=>crypto.getRandomValues(new Uint8Array(n)),uuid=()=>crypto.randomUUID();
const stamp=()=>new Date().toISOString();
const textBytes=s=>new TextEncoder().encode(s),asText=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const safeID=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x);
const fail=msg=>{throw Error(msg)};
const online=()=>navigator.onLine!==false;
const onlineOnly=()=>{if(!online())fail('FL_OFFLINE')};
const viewTime=iso=>new Date(iso).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'medium'});
const keyFor=bytes=>crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
const parseConfig=raw=>{
  if(raw.length>12000||/private_key|BEGIN PRIVATE|service_account|client_secret/i.test(raw))fail('FL_CONFIG');
  function read(name){
    const m=raw.match(new RegExp('(?:^|[\\s,{])["\\x27]?'+name+'["\\x27]?\\s*:\\s*["\\x27]([^"\\x27\\s]+)["\\x27]'));
    if(!m)fail('FL_CONFIG');
    return m[1]
  }
  const projectId=read('projectId'),apiKey=read('apiKey'),appId=read('appId'),authDomain=read('authDomain');
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||authDomain!==projectId+'.firebaseapp.com'||
    !/^[\w-]{25,80}$/.test(apiKey)||!/^1:\d+:web:[a-z0-9]+$/i.test(appId))fail('FL_CONFIG');
  return {projectId,apiKey,appId,authDomain}
};
let config=null,api=null,init=null,epoch=0,working=false,timeout=0;
let status='',detail='',kind='idle',operation=0;
const cfgText=localStorage.getItem(CFG);
if(cfgText)try{config=parseConfig(cfgText)}catch{status='Cấu hình không hợp lệ';kind='error'}
const who=()=>api?.user()?.uid||'';
const atSettings=()=>db&&page==='settings'&&$('#cloudPanel');
const fingerprint=raw=>{const o=JSON.parse(raw);return o.from43||FinCodec.tag(o)};
const identity=uid=>'finlam-cloud-1/'+config.projectId+'/'+uid;
const bindingKey=uid=>identity(uid)+'/device';
const aad=(uid,space,role)=>identity(uid)+'/'+space+'/'+role;
async function encrypt(k,data,info){
  const iv=random(12);
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:textBytes(info)},k,data);
  return {iv:b64(iv),ct:b64(ct)}
}
async function decrypt(k,box,info){
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb(box.iv),additionalData:textBytes(info)},k,unb(box.ct)))
}
function normalizedSecret(s){return s.normalize('NFC').trim()}
function recoveryText(){
  return Array.from(random(32),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase().match(/.{8}/g).join('-')
}
async function wrapSecret(uid,space,bytes,phrase,role){
  const s=random(16),k=await derive(phrase,s);
  return {salt:b64(s),...await encrypt(k,bytes,aad(uid,space,role))}
}
async function unlockSecret(uid,h,phrase,recovery){
  const role=recovery?'recovery':'password',box=h.keys[role];
  const pin=recovery?phrase.toUpperCase().replace(/[\s-]+/g,''):normalizedSecret(phrase);
  try{
    const k=await derive(pin,unb(box.salt));
    const bytes=await decrypt(k,box,aad(uid,h.space,role));
    if(bytes.length!==32)fail('FL_INVALID');
    return b64(bytes)
  }catch{fail('FL_SECRET')}
}
// Preserve the 4.3 UID rules and 40 physical IDs. Up to 12 per commit
// (8.64 MB before Firestore overhead), including a first segment of at most 8.
const cells=r=>r.v===44?r.cells:Array.from({length:r.n},(_,i)=>r.slot*8+i);
const journal=r=>r?.v===43||r?.v===44;
function allocate(row,count,h){
  const used=new Set((h?.ring||[]).slice(0,count>5?KEEP:KEEP-1).flatMap(cells));
  const candidates=Array.from({length:40},(_,i)=>(row.slot*8+i)%40).filter(i=>!used.has(i));
  if(count>12||count>candidates.length)fail('FL_LARGE');
  row.cells=candidates.slice(0,count);
  row.n=Math.min(8,count)
}
function checkHeader(h){
  if(h==null)return null;
  if(h.schema!==1||!safeID(h.space)||!safeID(h.rev)||!Array.isArray(h.ring)||
     h.ring.length<1||h.ring.length>KEEP||h.ring[0]?.rev!==h.rev||
     new Set(h.ring.map(o=>o.slot)).size!==h.ring.length)fail('FL_INVALID');
  const used=new Set();
  for(const x of h.ring){
    if(!safeID(x.rev)||!Number.isInteger(x.slot)||x.slot<0||x.slot>=KEEP||!Number.isInteger(x.n)||
       x.n<1||x.n>MAX_PARTS||typeof x.iv!=='string'||x.iv.length!==16||
       typeof x.at!=='string'||!Number.isFinite(Date.parse(x.at)))fail('FL_INVALID')
    if(x.v!==undefined&&!journal(x))fail('FL_INVALID');
    if(x.v===44&&(!Array.isArray(x.cells)||x.cells.length>12||Math.min(8,x.cells.length)!==x.n||typeof x.full!=='boolean'))fail('FL_INVALID');
    if(x.v===44&&x.cells.length>5&&!safeID(x.stagedAt))fail('FL_INVALID');
    if(x.preparing&&(x.v!==44||h.ring.length!==1||x.n!==1))fail('FL_INVALID');
    for(const id of cells(x)){
      if(!Number.isInteger(id)||id<0||id>=40||used.has(id))fail('FL_INVALID');
      used.add(id)
    }
  }
  for(const prop of ['password','recovery']){
    const box=h.keys?.[prop];
    if(!box||box.iv?.length!==16||box.salt?.length!==24||box.ct?.length!==64)fail('FL_INVALID')
  }
  return h
}
function capture(){
  if(!db||!key||!vaultRaw||window.Fin43?.running()||busy||unlocking||saveState==='saving')fail('FL_BUSY');
  if(!who())fail('FL_USER');
  if(!FinStore.matches(vaultRaw))fail('FL_LOCAL');
  return {uid:who(),k:key,g:generation,epoch,raw:vaultRaw,link:localStorage.getItem(LINK)}
}
function guard(s,unchanged=true){
  if(!db||s.epoch!==epoch||generation!==s.g||s.k!==key||s.uid!==who())fail('FL_STOP');
  if(localStorage.getItem(LINK)!==s.link||!FinStore.matches(vaultRaw))fail('FL_LOCAL');
  if(unchanged&&(busy||saveState==='saving'||s.raw!==vaultRaw))fail('FL_BUSY')
}
async function readLink(s){
  if(!s.link)return null;
  try{
    const b=JSON.parse(asText(await decrypt(s.k,JSON.parse(s.link),bindingKey(s.uid))));
    if(!safeID(b.space)||!safeID(b.base)||unb(b.secret).length!==32)return null;
    return b
  }catch{return null}
}
const prepareLink=(s,link)=>encrypt(s.k,textBytes(JSON.stringify(link)),bindingKey(s.uid)).then(JSON.stringify);
// A local PIN change rewraps only this device's link. Never put the PIN in Firestore.
async function prepareRekey(oldKey,newKey){
  const uid=who(),old=localStorage.getItem(LINK);
  if(!config||!uid||!old)return;
  const name=bindingKey(uid);
  let packed;
  try{
    const plain=await decrypt(oldKey,JSON.parse(old),name);
    packed=JSON.stringify(await encrypt(newKey,plain,name));
    plain.fill(0)
  }catch{return}
  return ()=>{
    try{if(localStorage.getItem(LINK)===old)localStorage.setItem(LINK,packed)}
    catch{set('error',messages.FL_SPACE)}
  }
}
function storeLink(s,encoded){
  try{localStorage.setItem(LINK,encoded);s.link=encoded}catch{fail('FL_SPACE')}
}
async function readLocal(s){
  if(await FinStore.read()!==s.raw)fail('FL_LOCAL');
  const data=await FinCodec.decrypt(s.raw,s.k);
  if(auditData(data).length)fail('FL_AUDIT');
  // loginMode belongs to this device. Neither the local envelope nor its key is uploaded.
  delete data.loginMode;
  return data
}
function boxLabel(uid,space,row){
  return aad(uid,space,['data',row.rev,row.slot,row.at].join('/'))
}
// Each slot is an authenticated checkpoint or an encrypted list of record edits.
// Inverse edits let the oldest version survive rotation of the former checkpoint.
const baseKey='last-cloud';
function cacheAAD(s,b,rev){return aad(s.uid,b.space,'base/'+rev)}
async function cacheBase(s,b,data){
  try{
    const box=await encrypt(await keyFor(unb(b.secret)),await FinCodec.zip(data),cacheAAD(s,b,b.base)+'/gzip');box.z=1;
    await FinSafe.put(baseKey,box)
  }catch(e){FinSafe.log('cache',e)}
}
async function cached(s,b,rev){
  try{
    if(!rev)return null;
    const box=await FinSafe.get(baseKey);
    if(!box)return null;
    const plain=await decrypt(await keyFor(unb(b.secret)),box,cacheAAD(s,b,rev)+(box.z?'/gzip':''));
    return box.z?await FinCodec.unzip(plain):JSON.parse(asText(plain))
  }catch{return null}
}
function checked(data){
  if(!data||data.schema!==3||data.demo)fail('FL_INVALID');
  migrate(data);validate(data);
  if(auditData(data).length)fail('FL_AUDIT');
  if(data.clients43&&(!Array.isArray(data.clients43)||data.clients43.some(d=>!safeID(d.id)||typeof d.name!=='string'||!Number.isFinite(Date.parse(d.at)))))fail('FL_INVALID');
  return data
}
async function readRemote(s,link,h,row){
  if(link.space!==h.space)fail('FL_SECRET');
  const ring=h.ring,target=ring.findIndex(x=>x.rev===row.rev);
  if(target<0)fail('FL_MOVED');
  const k=await keyFor(unb(link.secret)),memo=new Map();
  async function load(i){
    if(memo.has(i))return memo.get(i);
    const r=ring[i],blocks=await api.parts(s.uid,r);
    guard(s);
    const plain=await decrypt(k,{iv:r.iv,ct:blocks.join('')},boxLabel(s.uid,h.space,r));
    const decoded=r.v===44?await FinCodec.expand(plain):JSON.parse(asText(plain));
    if(journal(r)){
      if(decoded.format!==r.v||!!decoded.snapshot!==r.full||!Array.isArray(decoded.edits))fail('FL_INVALID')
    }else if(decoded.schema!==3)fail('FL_INVALID');
    memo.set(i,decoded);
    return decoded
  }
  if(row.preparing)fail('FL_SETUP');
  if(!row.v)return checked(await load(target));
  let start=ring.findIndex((r,i)=>i>=target&&r.full&&journal(r));
  if(start===-1)start=ring.findIndex(r=>r.full&&journal(r));
  if(start<0)fail('FL_INVALID');
  let data;
  if(!s.noCache&&link.base&&start>target){
    const i=ring.findIndex(r=>r.rev===link.base);
    if(i>target&&i<=start){
      data=await cached(s,link,link.base);
      if(data)start=i
    }
  }
  data=data||(await load(start)).snapshot;
  for(let i=start;i!==target;){
    const backwards=i<target,j=backwards?i:i-1;
    const part=await load(j);
    if(!part.prev||part.prev!==ring[j+1].rev)fail('FL_INVALID');
    data=FinLedger.apply(data,part.edits,backwards);
    i+=backwards?1:-1
  }
  return checked(data)
}
function assertDevice(b,data){
  if(b.device&&data.clients43?.some(d=>d.id===b.device&&d.disabled))fail('FL_PAUSED')
}
function clientName(){
  return (/iPhone/.test(navigator.userAgent)?'iPhone':/iPad/.test(navigator.userAgent)?'iPad':/Android/.test(navigator.userAgent)?'Android':/Windows/.test(navigator.userAgent)?'Windows':'Trình duyệt')
}
function trusted(b){return b.verified===VERSION}
function clean(d){
  const x={...d,preferences:{...d.preferences}};
  for(const k of ['clients43','savedAt','undoTx','loginMode'])delete x[k];
  for(const k of ['hide','backgroundSeconds','lockSeconds'])delete x.preferences[k];
  return x
}
const equivalent=(a,b)=>!FinLedger.diff(clean(a),clean(b)).length;
async function push(s,link,h,newKeys,changeClients){
  const data=await readLocal(s);
  if(data.demo)fail('FL_DEMO');
  const preparing=!!h?.ring?.[0]?.preparing;
  const old=h&&!preparing&&((s.checkedRev===h.rev?s.master:await cached(s,link,h.rev))||await readRemote(s,link,h,h.ring[0]));
  guard(s);
  const device=link.device||uuid(),at=stamp();
  if(old)assertDevice(link,old);
  if(old){
    if(link.base!==h.rev||(!trusted(link)&&s.checkedRev!==h.rev))fail('FL_MOVED');
    const removed=FinLedger.missing(old,data);
    const accepted=link.accepted===fingerprint(s.raw);
    const oneUndo=trusted(link)&&removed.length===1&&removed[0][0]==='tx'&&
      data.undoTx?.tx?.id===removed[0][1].id&&JSON.stringify(data.undoTx.tx)===JSON.stringify(removed[0][1]);
    if(removed.length&&!accepted&&!oneUndo&&removed.some(([n,x])=>!FinLedger.proves(data,n,x)))fail('FL_REVIEW')
  }
  data.clients43=structuredClone(old?.clients43||[]);
  let self=data.clients43.find(x=>x.id===device);
  if(!self)data.clients43.push({id:device,name:clientName()+' · '+device.slice(0,4),at});
  else self.at=at;
  if(changeClients)changeClients(data.clients43);
  const full=!h||preparing||h.ring[0].v!==44||!h.ring.slice(0,KEEP-1).some(x=>x.v===44&&x.full);
  const row={slot:h?(h.ring[0].slot+1)%KEEP:0,rev:uuid(),at,v:44,full};
  const payload={format:44,prev:h?.rev||null,edits:!preparing&&journal(h?.ring[0])?FinLedger.diff(old,data):[]};
  if(full)payload.snapshot=data;
  const box=await encrypt(await keyFor(unb(link.secret)),await FinCodec.annual(payload),boxLabel(s.uid,link.space,row));
  const parts=[];
  for(let i=0;i<box.ct.length;i+=PART)parts.push(box.ct.slice(i,i+PART));
  allocate(row,parts.length,h);row.iv=box.iv;
  if(parts.length>5)row.stagedAt=h?.rev||row.rev;
  const head={space:link.space,rev:row.rev,schema:1,keys:h?.keys||newKeys,ring:[row,...(preparing?[]:h?.ring||[])].slice(0,KEEP)};
  checkHeader(head);
  const next={...link,device,verified:VERSION,tag:fingerprint(s.raw),base:row.rev,at:row.at};
  delete next.accepted;
  const packed=await prepareLink(s,next);
  guard(s);
  // A concurrent writer winning the Firestore transaction is not a record conflict.
  // Re-read both versions on the next sync. Never retry publishing a stale payload.
  try{await api.publish(s.uid,h?.rev||null,head,parts,()=>guard(s))}
  catch(e){
    if(e?.message==='FL_CONFLICT'&&h&&!preparing&&!changeClients&&linked())fail('FL_MOVED');
    throw e
  }
  guard(s,false);
  storeLink(s,packed);
  await cacheBase(s,next,data);guard(s,false);
  if(vaultRaw!==s.raw||busy){pending();return}
  synced(next)
}
async function installRemote(s,link,h,data,reason,ask,base){
  guard(s);
  if(!ask&&($('#modal').open||$('#ask50').open||window.FinUI?.swiping?.()||document.hidden))fail('FL_BUSY');
  if(ask&&(!$('#modal').open||!$('.cloud-form')))fail('FL_CANCEL');
  data=structuredClone(checked(data));
  delete data.clients43;
  data.loginMode=db.loginMode||(JSON.parse(s.raw).pin?'pin':'password');
  for(const f of ['hide','backgroundSeconds','lockSeconds'])data.preferences[f]=db.preferences[f];
  data.savedAt=stamp();
  const raw=await seal(data,s.k,salt);
  const register=!link.device||!base.clients43?.some(d=>d.id===link.device);
  const next={...link,device:link.device||uuid(),verified:VERSION,base:h.rev,
    tag:reason||register?'pending':fingerprint(raw),at:h.ring[0].at};
  delete next.accepted;
  // Approval binds the exact local ciphertext to the reviewed remote revision.
  if(ask&&reason)next.accepted=fingerprint(raw);
  const packed=await prepareLink(s,next);
  const latest=checkHeader(await api.head(s.uid));
  if(latest?.rev!==h.rev)fail('FL_MOVED');
  guard(s);
  if(!ask&&($('#modal').open||$('#ask50').open||window.FinUI?.swiping?.()||document.hidden))fail('FL_BUSY');
  if(ask&&(!$('#modal').open||!$('.cloud-form')))fail('FL_CANCEL');
  if(ask)closeCloud();
  busy=true;
  try{await writeVault(raw,s.raw,'Trước khi tải từ Firebase')}finally{busy=false}
  if(!db||epoch!==s.epoch||generation!==s.g||key!==s.k)fail('FL_STOP');
  db=data;saveState='saved';saveError='';txFilter={q:'',category:'',account:'',type:''};
  try{storeLink(s,packed)}finally{render()}
  if(reason||register)pending();else synced(next);
  showToast(reason||'Đã nhận sổ từ Firebase');
  await cacheBase(s,next,base);
  setTimeout(()=>{if(db&&generation===s.g&&!busy)window.Fin43.runDaily()},350)
}
async function pull(s,link,h,row,ask){
  const data=await readRemote(s,link,h,row);
  const historical=row.rev!==h.rev,base=historical?await readRemote(s,link,h,h.ring[0]):data;
  assertDevice(link,base);guard(s);
  if(ask&&(!$('#modal').open||!$('.cloud-form')))fail('FL_CANCEL');
  const drops=FinLedger.missing(db,data).length;
  if(ask&&!confirm((drops?'Có '+drops+' mục hiện tại không có trong bản được chọn. ':'')+'Dùng bản Cloud lúc '+viewTime(row.at)+' với '+data.tx.length+' bút toán và '+data.deposits.length+' sổ tiết kiệm? Sổ trên máy sẽ được thay sau khi tạo dự phòng mã hóa.'+(historical?' Bản cũ sẽ trở thành phiên bản mới nhất.':'')))fail('FL_CANCEL');
  set('sync','Đang mở bản đã chọn.');
  await installRemote(s,link,h,data,historical?'Đã khôi phục. Đang chờ đồng bộ.':'',ask,base)
}
async function compare(s,b,h,review=false){
  if(!trusted(b))s.noCache=true;
  const master=await readRemote(s,b,h,h.ring[0]);
  assertDevice(b,master);
  const actual=await readLocal(s);guard(s);
  if(actual.demo)fail('FL_DEMO');
  if(!FinLedger.sharedWallet(actual,master))fail('FL_SEPARATE');
  let prior=b.base===h.rev?master:await cached(s,b,b.base);
  const row=h.ring.find(r=>r.rev===b.base);
  if(!prior&&row)prior=await readRemote(s,b,h,row);
  guard(s);
  // A missing common ancestor (eviction or relink) makes the union a proposal
  // only. Do not infer deletion or choose a winner by timestamp.
  const unknown=!prior;
  const policy={unknown,protect:true,reviewBalances:true};
  const local=clean(actual),remote=clean(master);
  const base=prior?clean(checked(prior)):Object.fromEntries(FinLedger.names.map(n=>[n,[]]));
  return {local,remote,base,master,policy,...FinLedger.merge(base,local,remote,[],policy)}
}
async function markCurrent(s,b,h,master){
  const next={...b,base:h.rev,verified:VERSION,tag:fingerprint(s.raw),at:h.ring[0].at};
  delete next.accepted;
  const packed=await prepareLink(s,next);
  if((await api.head(s.uid))?.rev!==h.rev)fail('FL_MOVED');
  guard(s);storeLink(s,packed);await cacheBase(s,next,master);guard(s,false);
  if(s.raw===vaultRaw&&!busy)synced(next);else pending()
}
async function combine(s,b,h,model,manual=false){
  const {data,local,remote,master,policy}=model;
  if(model.reviews?.length&&!(manual&&model.reviewed541))fail('FL_BALANCE');
  if(!manual&&(policy.unknown||model.conflicts.length))fail('FL_CONFLICT');
  try{checked(data)}catch{fail('FL_REVIEW')}
  const before=financials(local),after=financials(data);
  if(!manual&&after.overdraft>Math.max(before.overdraft,financials(remote).overdraft))fail('FL_REVIEW');
  if(!manual&&policy.protect&&(FinLedger.unexplained(local,data)||FinLedger.unexplained(remote,data)))fail('FL_REVIEW');
  const unchanged=equivalent(data,remote);
  if(!manual&&unchanged&&equivalent(local,remote)&&b.device&&master.clients43?.some(c=>c.id===b.device)&&h.ring[0].v===44)
    return markCurrent(s,b,h,master);
  if(!manual&&b.base===h.rev&&equivalent(local,data)){
    s.checkedRev=h.rev;s.master=master;return push(s,b,h)
  }
  if(db.undoTx&&!data.tx.some(x=>x.id===db.undoTx.tx?.id))data.undoTx=db.undoTx;
  else delete data.undoTx;
  await installRemote(s,b,h,data,unchanged?'':'Đã hợp nhất thay đổi. Đang đồng bộ.',manual,master)
}
function describe(list){
  if(!list?.length)return 'Đã xóa';
  const x=list[0][1];
  if(typeof x!=='object'||x===null)return esc(String(x));
  const num=x.amount??x.principal??x.opening??x.limit??x.saved;
  const type=kinds52[list[0][0].split('/')[0]]||'';
  const amt=n=>db.preferences.hide?'•••• ₫':money(n);
  if(x.yieldAuto||x.category==='Lãi ZaloPay'){
    const sums=list.map(([,t])=>t).sort((a,b)=>a.date.localeCompare(b.date));
    const first=sums[0],last=sums[sums.length-1];
    const day=t=>dateVN(t.yieldDay||t.date);
    return esc([account(x.account),x.yieldAuto?'Lãi ước tính':'Lãi nhập tay',
      sums.length>1?sums.length+' khoản, '+day(first)+' – '+day(last):'Ngày '+day(x),
      amt(sums.reduce((n,t)=>n+t.amount,0))].join(' · '))
  }
  if(x.yieldConfig){
    const c=x.yieldConfig;
    return esc([type,x.name,'Ban đầu '+amt(x.opening),c.enabled?c.rate+'%/năm':'Đã tắt lãi','Mốc '+dateVN(c.nextDate),...(c.exceptions||[]).map(e=>dateVN(e.day)+(e.work?' làm việc':' nghỉ'))].join(' · '))
  }
  if(type==='Mục tiêu')return esc([type,x.name,'Đã góp '+amt(x.saved),'Mục tiêu '+amt(x.target)].join(' · '));
  const label=({out:'Chi',in:'Thu',transfer:'Chuyển',adjustIn:'Điều chỉnh tăng',adjustOut:'Điều chỉnh giảm'})[x.type]||x.type;
  return esc([type,x.name||x.note||x.category||'Tùy chọn',x.date||x.due||x.end||x.month,label,x.account?account(x.account):'',num!=null?amt(num):''].filter(Boolean).join(' · '))
}
function reviewSummary(m){
  const a=FinLedger.missing(m.local,m.remote),b=FinLedger.missing(m.remote,m.local);
  const summary=(title,rows)=>rows.length?'<details><summary>'+title+' · '+rows.length+' mục</summary>'+
    rows.slice(0,50).map(([n,x])=>'<p>'+describe([[n,x]])+'</p>').join('')+(rows.length>50?'<small>Hiện 50 mục đầu. Xuất cả hai bản để kiểm tra thêm.</small>':'')+'</details>':'';
  const count=d=>FinLedger.names.reduce((n,k)=>n+d[k].length,0);
  return '<p>Toàn bộ sổ · Máy có '+count(m.local)+' mục, Cloud có '+count(m.remote)+' mục.</p>'+
    summary('Chỉ trên máy',a)+summary('Chỉ trên Cloud',b)
}
// Resolve only the affected wallet after other record choices have been applied.
// Retain the original transactions and add just the difference the user verifies.
// The encrypted local book and the remote head are both rechecked before install.
function walletReview(s,b,h,m,exports,bind){
  const proposed=structuredClone(m.data);
  try{checked(proposed)}catch{fail('FL_LINKED')}
  const day=Zalo54.now();
  const list=m.reviews.map(({id,opening,changes})=>{
    const find=d=>d.accounts.find(a=>a.id===id);
    const a=find(proposed);
    if(!a||isCash(a))fail('FL_LINKED');
    const p=Zalo54.preview(proposed,a,day);
    return {a,p,opening,changes,local:balanceFor(m.local,find(m.local)),remote:balanceFor(m.remote,find(m.remote))}
  });
  const fmt=n=>db.preferences.hide?'•••• ₫':money(n);
  const difference=(t,id)=>{
    if(!t)return 'Không có';
    const value=(t.to===id&&t.type==='transfer'||['in','adjustIn'].includes(t.type)?1:-1)*t.amount;
    const label=t.reconciled?'Đối soát':t.yieldAuto?'Lãi ước tính':t.note||t.category||'Giao dịch';
    return esc(dateVN(t.date)+' '+(t.time||'')+' · '+label+' · '+(value>0&&!db.preferences.hide?'+':'')+fmt(value))
  };
  const block=({a,p,opening,changes,local,remote},i)=>`<section class="verify541">
    <h3>${esc(a.name)}</h3>
    <div class="amounts541"><div><small>Trên máy</small><b>${fmt(local)}</b></div><div><small>Trên Cloud</small><b>${fmt(remote)}</b></div></div>
    <details><summary>Thay đổi cần xem · ${changes.length+Number(opening)}</summary>
     ${opening?'<p>Số dư ban đầu của ví đã thay đổi.</p>':''}
     ${changes.slice(0,40).map(({left,right})=>'<p>Máy · '+difference(left,a.id)+'<br>Cloud · '+difference(right,a.id)+'</p>').join('')}
     ${changes.length>40?'<small>Chỉ hiện 40 dòng đầu. Xuất cả hai bản để xem thêm.</small>':''}
    </details>
    <div class="line541"><span>Sau khi gộp</span><b>${fmt(p.total)}</b></div>
    ${p.due?'<small>Gồm '+fmt(p.due)+' lãi ước tính đến hạn.</small>':''}
    ${moneyField('Tổng số dư thực tế trong '+a.name,'actual541_'+i,'',-9000000000000)}
    <div role="status" id="delta541_${i}" class="detail541"></div></section>`;
  const onlyZalo=list.every(item=>isZalo(item.a));
  const intro=!onlyZalo?'<p>Chuyển tiền liên quan đến ZaloPay ảnh hưởng đến khoản đối soát. Hãy kiểm tra từng tài khoản và nhập số dư hiện tại của tài khoản đó.</p>':'<p>Đối soát và biến động khác cùng ảnh hưởng đến ví. Hãy kiểm tra giao dịch rồi nhập tổng số dư hiện tại trong ZaloPay, gồm cả tiền đang chờ.</p>';
  const drops=FinLedger.missing(m.local,proposed).length+FinLedger.missing(m.remote,proposed).length;
  sheet(onlyZalo?'Đối chiếu ZaloPay':'Đối chiếu số dư',intro+list.map(block).join('')+
    '<small>Fin Lâm giữ các bút toán đã chọn. Chỉ phần chênh lệch được ghi thành điều chỉnh riêng, không tính vào thu chi. Đóng để giữ nguyên cả hai bản.</small>'+
    '<div class="export541">'+exports+'</div>',
    'Xác nhận số dư và hợp nhất',async()=>{
      guard(s);onlineOnly();
      if(day!==Zalo54.now())fail('FL_DAY');
      let values;
      try{values=formValues(form)}catch{fail('FL_AMOUNT')}
      const data=structuredClone(proposed),lines=[];
      for(const [i,{a,p}] of list.entries()){
        const actual=Number(values['actual541_'+i]);
        if(!Number.isSafeInteger(actual)||Math.abs(actual)>9000000000000)fail('FL_AMOUNT');
        const delta=Zalo54.reconcile(data,p,actual,'sync');
        lines.push(a.name+' · '+fmt(p.total)+' → '+fmt(actual)+(delta?' (điều chỉnh '+fmt(delta)+')':' (đã khớp)'))
      }
      try{checked(data)}catch{fail('FL_LINKED')}
      if(!confirm(lines.join('\n')+'\n'+(drops?'Theo lựa chọn của bạn, có '+drops+' mục bị loại. ':'')+'Tạo dự phòng trên máy, lưu và đồng bộ?'))return;
      guard(s);if(day!==Zalo54.now())fail('FL_DAY');
      await combine(s,b,h,{...m,data,reviewed541:true},true)
    });
  const form=$('#modal .cloud-form');
  setupInputs(form);bind();
  function paint(){
    const values=formValues(form,false);
    list.forEach(({p},i)=>{
      const el=$('#delta541_'+i),value=values['actual541_'+i];
      if(!el)return;
      if(value===''||Math.abs(+value)>9000000000000){el.textContent='Nhập số tiền để xem phần cần chỉnh.';return}
      const delta=+value-p.total;
      const {active,waiting}=Zalo54.breakdown(p,+value);
      el.textContent=(delta?'Điều chỉnh '+(delta>0?'tăng ':'giảm ')+fmt(Math.abs(delta)):'Đã khớp, không thêm điều chỉnh.')+
        (p.enabled?' · Sinh lời '+fmt(active)+' · Chờ '+fmt(waiting):'')+(+value<0?' · Số dư âm':'')
    })
  }
  form.addEventListener('input',paint);paint()
}
async function review(s,b,h){
  let m;
  const exports=button('export','Xuất bản trên máy')+' <button type="button" id="safeRemote">Xuất bản Cloud</button>';
  const bind=()=>$('#safeRemote').onclick=()=>task(()=>exportRow(s,b,h,h.ring[0]));
  try{m=await compare(s,b,h,true)}catch(e){
    if(!['FL_REVIEW','FL_SEPARATE'].includes(e.message))throw e;
    guard(s);
    sheet('Đã giữ cả hai bản', '<p>'+esc(messages[e.message==='FL_SEPARATE'?e.message:'FL_LINKED'])+'</p>'+exports);
    bind();return
  }
  guard(s);
  if(m.reviews.length&&!m.conflicts.length&&!m.policy.unknown)return walletReview(s,b,h,m,exports,bind);
  const prefix=m.policy.unknown?'<p class="warn">Thiếu mốc chung. Bản gộp giữ các mục riêng của cả hai bên, có thể gồm cả mục từng xóa. Kiểm tra trước khi lưu.</p>':'<p>Giữ các thay đổi độc lập. Chỉ những mục khác nhau dưới đây cần bạn chọn.</p>';
  sheet('Đối chiếu thay đổi',prefix+(m.reviews.length?'<p>Bước tiếp theo sẽ kiểm tra số dư của từng ví liên quan.</p>':'')+reviewSummary(m)+exports+
    m.conflicts.map((x,i)=>`<div class="item"><b>${x.id==='duplicateCheck'?'Hai lần đối soát giống nhau, chọn một':x.id==='yieldPair'?'Lãi trùng kỳ, chỉ chọn một bản':x.id.startsWith('tx/yield:')?'Lãi cùng ngày khác nhau':x.both?'Có thể ghi trùng':!x.left||!x.right?'Có mục bị xóa':'Hai bản khác nhau'} · ${i+1}</b>
      <p>Máy · ${describe(x.left)}<br>Cloud · ${describe(x.right)}</p>
      <small>${!x.left||!x.right?'Chỉ chọn xóa nếu bạn đã chủ động bỏ mục này.':'Hãy kiểm tra cả hai bản trước khi chọn.'}</small>
      <select name="v${i}" required aria-label="Chọn bản ${i+1}"><option value="">Chọn cách xử lý</option><option value="local">${x.left?'Dùng mục trên máy':'Xóa theo máy'}</option><option value="remote">${x.right?'Dùng mục trên Cloud':'Xóa theo Cloud'}</option>${x.both?'<option value="both">Hai giao dịch khác nhau, giữ cả hai</option>':''}</select></div>`).join(''),
    m.reviews.length?'Tiếp tục kiểm tra số dư':'Xem lại và hợp nhất',async v=>{
      guard(s);
      const chosen=m.conflicts.map((x,i)=>v['v'+i]);
      if(chosen.some((k,i)=>!['local','remote'].includes(k)&&!(k==='both'&&m.conflicts[i].both)))fail('FL_CANCEL');
      const merged=FinLedger.merge(m.base,m.local,m.remote,chosen,m.policy);
      try{checked(merged.data)}catch{fail('FL_LINKED')}
      if(merged.reviews.length)return walletReview(s,b,h,{...m,...merged},exports,bind);
      const drops=FinLedger.missing(m.local,merged.data).length+FinLedger.missing(m.remote,merged.data).length;
      if(confirm('Sau hợp nhất có '+merged.data.tx.length+' bút toán. '+(drops?'Có '+drops+' mục bị loại. ':'')+(db.preferences.hide?'':'Tài sản ròng '+money(financials(merged.data).net)+'. ')+'Lưu và đồng bộ?'))
        await combine(s,b,h,{...m,...merged},true)
    });
  bind()
}
async function resolveRecords(){
  const s=capture(),b=await readLink(s);
  if(!b)fail('FL_SECRET');
  const h=checkHeader(await api.head(s.uid));guard(s);
  if(!h||h.space!==b.space)fail('FL_MOVED');
  return review(s,b,h)
}
async function exportRow(s,b,h,row){
  const master=await readRemote(s,b,h,h.ring[0]);assertDevice(b,master);
  const data=row.rev===h.rev?master:await readRemote(s,b,h,row);
  delete data.clients43;data.loginMode=db.loginMode;
  const raw=await seal(data,s.k,salt);guard(s);
  download('FinLam-Cloud-'+row.at.slice(0,10)+'.json',raw,'application/json');
  const area=$('#cloudError');if(area)area.textContent='Bản xuất dùng mã mở khóa của máy này.'
}
async function devices(){
  const s=capture(),b=await readLink(s);
  if(!b)fail('FL_SECRET');
  const h=checkHeader(await api.head(s.uid));guard(s);
  if(!h||!trusted(b)||b.base!==h.rev||b.tag!==fingerprint(s.raw))fail('FL_MOVED');
  const data=await readRemote(s,b,h,h.ring[0]);guard(s);assertDevice(b,data);
  const clients=data.clients43||[];
  sheet('Thiết bị đồng bộ',`<p>Mỗi liên kết là một trình duyệt hoặc bản cài. Thời gian bên dưới là lần gửi gần nhất. Dừng đồng bộ có hiệu lực khi app kết nối lại. Dữ liệu đã lưu và phiên Google vẫn còn trên máy kia.</p>
    ${clients.map((c,i)=>`<div class="item"><b>${esc(c.name)}${c.id===b.device?' · Máy này':''}</b><br><small>${esc(viewTime(c.at))}${c.disabled?' · Đã dừng':''}</small>
     <div class="row wrap"><button data-device="${i}">Đổi tên</button>${c.id===b.device?'':`<button data-toggle="${i}">${c.disabled?'Cho phép lại':'Dừng đồng bộ'}</button>`}</div></div>`).join('')}`);
  $('.cloud-form').onclick=e=>{
    const el=e.target.closest('[data-device],[data-toggle]');
    if(!el||working)return;
    const i=+(el.dataset.device??el.dataset.toggle),item=clients[i];
    const name=el.dataset.device!=null?prompt('Tên thiết bị',item.name)?.trim().slice(0,40):null;
    if(el.dataset.device!=null?!name:!confirm('Thay đổi đồng bộ cho '+item.name+'?'))return;
    task(async()=>{
      guard(s);
      await push(s,b,h,null,arr=>{
        const val=arr.find(x=>x.id===item.id);
        if(name)val.name=name;else val.disabled=!val.disabled
      });closeCloud();showToast('Đã cập nhật thiết bị')
    })
  }
}
const messages={
  FL_BALANCE:'Có thay đổi liên quan đến ZaloPay và số dư đã đối soát. Chọn So sánh hai bản để xác nhận số dư.',
  FL_AMOUNT:'Nhập số tiền nguyên hợp lệ, tối đa 9.000.000.000.000 ₫.',
  FL_DAY:'Đã sang ngày mới. Đóng rồi mở lại So sánh hai bản để cập nhật lãi.',
  FL_REVIEW:'Đã tạm dừng để bảo vệ các mục khác nhau. Chọn So sánh hai bản trước khi đồng bộ.',
  FL_LINKED:'Có thay đổi liên quan đến số dư hoặc bản ghi liên kết. Xuất cả hai bản, đối chiếu và sửa dữ liệu trước khi thử lại.',
  FL_SEPARATE:'Không tìm thấy ví chung giữa hai sổ. Đã chặn ghi đè. Hãy xuất hai bản riêng để đối chiếu và kiểm tra lại tài khoản.',
  FL_PAUSED:'Liên kết này đã tạm dừng. Hãy mở Thiết bị trên máy còn lại để cho phép đồng bộ.',
  FL_WAIT:'Kết nối chậm. Bản trên máy vẫn còn, hãy thử lại khi mạng ổn định.',
  FL_CONFIG:'Cần đúng cấu hình Web trong Firebase. Chỉ dán firebaseConfig, không dán khóa quản trị.',
  FL_OFFLINE:'Đang ngoại tuyến. Ứng dụng sẽ kiểm tra lại khi có mạng.',
  FL_USER:'Vui lòng đăng nhập lại đúng tài khoản Google.',
  FL_BUSY:'Đang có thao tác trên máy. Thử lại sau khi lưu xong.',
  FL_LOCAL:'Dữ liệu đã thay đổi ở cửa sổ khác. Khóa rồi mở lại để tiếp tục.',
  FL_SECRET:'Không mở được bản Cloud. Hãy kiểm tra mật khẩu Cloud hoặc mã khôi phục.',
  FL_INVALID:'Cấu trúc bản Cloud không hợp lệ. Dữ liệu trên máy vẫn được giữ.',
  FL_SPACE:'Thiết bị không đủ chỗ để ghi liên kết Cloud. Xuất bản sao trước khi dọn dung lượng.',
  FL_MOVED:'Phiên bản Cloud vừa thay đổi. Hãy kiểm tra lại.',
  FL_SETUP:'Chưa có bản Cloud hoàn chỉnh để tải. Hãy tiếp tục gửi từ máy đã tạo sổ.',
  FL_LARGE:'Gói đồng bộ quá lớn cho một lần ghi an toàn. Hãy xuất bản sao JSON trên máy. Chưa thay bản Cloud.',
  FL_DEMO:'Đang dùng dữ liệu mẫu. Ứng dụng không tự tải dữ liệu mẫu lên Cloud.',
  FL_AUDIT:'Bản ghi có liên kết chưa khớp. Hãy kiểm tra toàn vẹn trước khi đồng bộ.',
  FL_CONFLICT:'Có thay đổi cần xác nhận. Chọn So sánh hai bản để xem từng mục. Sổ trên máy vẫn được giữ.',
  FL_PASS:'Mật khẩu Cloud cần ít nhất 14 ký tự, có chữ và khớp xác nhận.',
  FL_CODE:'Vui lòng lưu mã khôi phục và nhập đúng 8 ký tự cuối.',
  FL_SDK:'Chưa nạp được thư viện Firebase. Kiểm tra kết nối và các tệp trên GitHub.',
  'permission-denied':'Firestore từ chối. Kiểm tra UID, quy tắc đã Publish và đúng dự án.',
  'auth/unauthorized-domain':'Thêm tên miền đang dùng vào Firebase Authentication → Settings → Authorized domains.',
  'auth/popup-blocked':'Safari đã chặn cửa sổ đăng nhập. Mở trang trong Safari, cho phép cửa sổ bật lên rồi thử lại.',
  'auth/operation-not-allowed':'Bật Google trong Firebase Authentication → Sign-in method.',
  'auth/popup-closed-by-user':'Đã đóng cửa sổ Google. Bạn có thể đăng nhập lại.',
  'auth/invalid-api-key':'Không nhận được API key Web hợp lệ. Kiểm tra lại cấu hình.',
  'auth/network-request-failed':'Không kết nối được Google. Kiểm tra mạng rồi thử lại.',
  'auth/web-storage-unsupported':'Cần cho phép trình duyệt lưu dữ liệu trang web.',
  'auth/cancelled-popup-request':'Đăng nhập đã hủy. Hãy thử lại một lần.',
  'resource-exhausted':'Đã chạm giới hạn Firestore. Giữ bản trên máy và kiểm tra hạn mức.',
  'unavailable':'Chưa kết nối được Firestore. Ứng dụng sẽ kiểm tra lại.',
  'unauthenticated':'Phiên đã hết hạn. Đăng xuất rồi đăng nhập lại.',
  'failed-precondition':'Kiểm tra cơ sở dữ liệu Firestore (default) và cấu hình dự án.'
};
const label={sync:'Đang đồng bộ',ready:'Đã đồng bộ',pending:'Chờ đồng bộ',offline:'Cloud ngoại tuyến',error:'Cần kiểm tra Cloud',conflict:'Cần đối chiếu',connect:'Chưa liên kết',idle:'Chưa bật Cloud',paused:'Tạm dừng'};
const button=(act,name,primary=false)=>`<button type="button" data-cloud="${act}" class="${primary?'primary':''}">${name}</button>`;
const linked=()=>!!localStorage.getItem(LINK);
let mode='unknown',lastOK='';
function panel(){
  const user=api?.user(),uid=user?.uid;
  let actions='',hint='';
  if(!config){
    actions=button('config','Thiết lập Firebase',true);
    hint='Tùy chọn. Sổ hiện chỉ lưu trên thiết bị. Đăng nhập Google và mã hóa riêng trước khi đồng bộ.'
  }else if(!api){
    actions=button('start','Kết nối lại',true)+button('clear','Gỡ cấu hình');
  }else if(!uid){
    actions=button('signin','Đăng nhập Google',true)+button('clear','Gỡ cấu hình');
    hint='Đăng nhập bằng tài khoản cá nhân đã chọn. Chỉ dùng trên thiết bị tin cậy.'
  }else{
    if(mode==='create')actions+=button('create','Bật sao lưu mã hóa',true);
    if(mode==='join')actions+=button('join','Mở bản Cloud',true);
    if(mode==='conflict')actions+=button('resolve','So sánh hai bản',true);
    if(mode==='linked'||mode==='conflict')actions+=button('history','Lịch sử Cloud');
    actions+=button('sync',mode==='linked'?'Đồng bộ ngay':'Kiểm tra kết nối',mode==='unknown');
    if(mode==='linked')actions+=button('devices','Thiết bị')+button('check','Thử mã khôi phục');
    if(mode==='unknown'||mode==='create')actions+=button('rules','Tạo Firestore Rules');
    actions+=button('logout','Đăng xuất');
    hint='UID dùng trong Firestore Rules';
  }
  return `<section id="cloudPanel" class="card cloud-card">
   <div class="row"><h3>Đồng bộ Firebase</h3><span class="cloud-state" data-kind="${kind}">${esc(label[kind])}</span></div>
   ${config?`<small>${esc(config.projectId)}${user?.email?' · '+esc(user.email):''}</small>`:''}
   ${hint?`<p>${esc(hint)}</p>`:''}
   ${uid?`<div class="cloud-uid"><input aria-label="UID Firebase" readonly value="${esc(uid)}"><button type="button" data-cloud="copy">Sao chép</button></div>`:''}
   <div class="cloud-info" role="status">${esc(detail||status)}</div>
   ${lastOK&&uid?`<small>Phiên bản đồng bộ gần nhất · ${esc(viewTime(lastOK))}</small>`:''}
   <div class="cloud-buttons">${actions}</div>
   ${config?'<small>Cloud giữ tối đa 5 phiên bản. Vẫn nên xuất một bản sao riêng ra Tệp.</small>':''}
  </section>`
}
function paint(){
  const n=$('#cloudBadge');
  if(n){
    n.hidden=!db||!config||(!linked()&&kind!=='conflict');
    n.dataset.kind=kind;n.textContent=label[kind];n.title=detail||status
  }
  const area=atSettings();
  if(area)area.outerHTML=panel()
}
function set(k,msg='',newMode=mode){
  kind=k;detail=msg;mode=newMode;paint()
}
function synced(b){
  retry52=0;lastOK=b.at;set('ready','Máy và Cloud đang dùng cùng một phiên bản.','linked')
}
let retry52=0;
function handle(e){
  const c=e?.message?.startsWith('FL_')?e.message:e?.code||'';
  if(c==='FL_STOP'||!db)return;
  if(c==='FL_CANCEL'){schedule(1600);return}
  if(c==='FL_BUSY'){set('pending',messages[c]);schedule(3500);return}
  if(!['FL_SECRET','FL_PASS','FL_CODE','FL_CONFIG','FL_OFFLINE'].includes(c))FinSafe.log('cloud',c||e);
  if(c==='FL_PAUSED'){set('paused',messages[c],'paused');return}
  if(['FL_DAY','FL_AMOUNT'].includes(c)||c==='FL_MOVED'&&$('#modal .verify541')){
    const el=$('#cloudError');if(el){el.textContent=messages[c];el.scrollIntoView({block:'nearest'})}
    if(linked())set('conflict',messages[c],'conflict');
    return
  }
  if((c==='FL_REVIEW'||c==='FL_BALANCE'||c==='FL_SEPARATE')&&linked()){set('conflict',messages[c],'conflict');const err=$('#cloudError');if(err)err.textContent=messages[c];return}
  if(c==='FL_CONFLICT'&&!linked()){set('connect','Cloud vừa thay đổi. Kiểm tra kết nối để đối chiếu lại.','unknown');return}
  if(c==='FL_CONFLICT'){set('conflict',messages[c],'conflict');return}
  if(['unavailable','deadline-exceeded','aborted','auth/network-request-failed','FL_MOVED'].includes(c)&&linked()&&mode!=='conflict'&&retry52<5){
    const delay=2**(++retry52);schedule(delay*1000);
    set('pending','Đã giữ bản trên máy. Thử lại sau '+delay+' giây.');
    const el=$('#cloudError');if(el)el.textContent='Cloud vừa thay đổi hoặc kết nối gián đoạn. Đóng để kiểm tra lại.';
    return
  }
  const msg=messages[c]||(e?.name==='OperationError'?'Không xác thực được dữ liệu mã hóa. Chưa thay sổ trên máy.':e?.name==='QuotaExceededError'?messages.FL_SPACE:'Chưa thể hoàn tất. Kiểm tra mạng, dự án Firebase và thử lại.'+(typeof c==='string'&&/^[a-z/-]{1,48}$/.test(c)?' ('+c+')':''));
  set(c==='FL_OFFLINE'||!online()?'offline':c==='FL_DEMO'?'paused':'error',msg);
  const err=$('#cloudError');if(err)err.textContent=msg
}
async function task(fn){
  if(working||!db)return;
  const ticket=++operation,g=generation;
  working=true;
  try{await fn()}catch(e){if(ticket===operation&&g===generation)handle(e)}
  finally{if(ticket===operation){working=false;if(db)paint()}}
}
function schedule(ms){
  clearTimeout(timeout);
  if(!db||!config)return;
  timeout=setTimeout(()=>{
    if(!db||document.hidden)return;
    if(working||busy||unlocking||$('#modal').open||$('#ask50').open||window.FinUI?.swiping?.()||window.Fin43?.running()){schedule(3000);return}
    task(()=>sync(false))
  },ms)
}
function pending(){
  if(!db||!config||!linked())return;
  if(mode!=='conflict')set(online()?'pending':'offline',online()?'Đã lưu trên máy. Đang chờ gửi bản mã hóa.':'Đã lưu trên máy. Chờ mạng để đồng bộ.');
  schedule(1750)
}
async function start(){
  if(!config||api)return;
  if(!init){
    init=(async()=>{
      if(!window.createFinFirebase){
        await new Promise((ok,no)=>{
          const el=document.createElement('script');
          el.src='./firebase-sdk.js';el.onload=ok;el.onerror=()=>no(Error('FL_SDK'));
          document.head.append(el)
        })
      }
      if(window.createFinFirebase?.storage44!==true)fail('FL_SDK');
      api=await window.createFinFirebase(config,()=>{
        epoch++;mode='unknown';lastOK='';retry52=0;
        if(db){set('connect',who()?'Đang kiểm tra quyền truy cập.':'Đăng nhập để đồng bộ.');schedule(600)}
      })
    })()
  }
  try{await init}finally{init=null}
}
async function sync(force){
  if(!config||!db)return;
  if(force)set('sync','Đang kiểm tra phiên bản trên Firestore.');
  const g=generation;
  await start();
  if(g!==generation||!db)return;
  if(!who()){set('connect','Đăng nhập để kiểm tra quyền truy cập.','unknown');return}
  onlineOnly();
  const s=capture(),link=await readLink(s);
  const h=checkHeader(await api.head(s.uid));guard(s);
  if(!h){
    if(s.link){set('error','Không tìm thấy sổ Cloud từng liên kết. Đã dừng gửi để tránh tạo nhầm. Kiểm tra tài khoản và dự án.','unknown');return}
    set('connect','Đã xác nhận quyền truy cập. Chưa có sổ trên Cloud.','create');return
  }
  if(h.ring[0].preparing){
    set('connect','Lần gửi sổ đầu tiên bị gián đoạn. Chỉ tiếp tục trên đúng máy đã gửi bằng cách chọn Mở bản Cloud.','join');return
  }
  if(!link||h.space!==link.space){
    set('connect','Đã có sổ trên Cloud. Nhập mật khẩu Cloud hoặc mã khôi phục để mở. Sổ trên máy chưa thay đổi.','join');return
  }
  if(db.demo)fail('FL_DEMO');
  mode='linked';
  const dirty=fingerprint(s.raw)!==link.tag,newer=link.base!==h.rev;
  if(!trusted(link)||newer||!link.device||h.ring[0].v!==44){
    set('sync',trusted(link)?'Đang so sánh từng thay đổi.':'Đang đối chiếu lần đầu sau cập nhật.','linked');
    return combine(s,link,h,await compare(s,link,h))
  }
  if(!dirty){synced(link);return}
  set('sync','Đang gửi bản mã hóa.');
  return push(s,link,h)
}

function closeCloud(){
  const m=$('#modal');
  if(m.querySelector('.cloud-form')){m.close();m.replaceChildren()}
}
function sheet(title,html,submit,fn){
  const m=$('#modal');
  m.innerHTML=`<form class="cloud-form" autocomplete="off"><div class="row"><h2>${esc(title)}</h2><button type="button" data-cloud="dismiss" aria-label="Đóng">×</button></div>
   ${html}<small role="alert" id="cloudError"></small>${submit?`<button type="submit" class="primary">${esc(submit)}</button>`:''}</form>`;
  const form=m.querySelector('form');
  m.addEventListener('close',()=>{if(!m.open&&form.isConnected)form.remove()},{once:true});
  form.onsubmit=e=>{
    e.preventDefault();
    if(!fn||working)return;
    task(async()=>{
      const submitter=form.querySelector('[type=submit]');submitter.disabled=true;
      form.querySelector('#cloudError').textContent='';
      try{await fn(Object.fromEntries(new FormData(form)))}finally{submitter.disabled=false}
    })
  };
  if(!m.open)m.showModal();
  m.scrollTop=0
}
const OWNER_RULES=`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Dùng cho một dự án Firebase riêng. Thay đúng một chuỗi bên dưới bằng UID của bạn.
    function owner(uid) {
      return request.auth != null
        && request.auth.uid == 'THAY_UID_CUA_BAN'
        && request.auth.uid == uid
        && request.auth.token.email_verified == true
        && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
    function uuid(value) {
      return value is string && value.matches('[a-f0-9-]{36}');
    }
    function wrapper(box) {
      return box is map && box.keys().hasOnly(['iv','ct','salt'])
        && box.salt is string && box.salt.size() == 24
        && box.iv is string && box.iv.size() == 16
        && box.ct is string && box.ct.size() == 64;
    }
    function header(data) {
      return data.keys().hasOnly(['schema','rev','space','keys','ring','touched'])
        && data.schema == 1 && uuid(data.rev) && uuid(data.space)
        && data.touched == request.time
        && data.keys is map && data.keys.keys().hasOnly(['password','recovery'])
        && wrapper(data.keys.password) && wrapper(data.keys.recovery)
        && data.ring is list && data.ring.size() > 0 && data.ring.size() <= 5
        && data.ring[0].rev == data.rev && data.ring[0].n is int
        && data.ring[0].n > 0 && data.ring[0].n <= 8;
    }
    match /finlam/{uid}/vault/head {
      allow get: if owner(uid);
      allow create: if owner(uid) && header(request.resource.data);
      allow update: if owner(uid) && header(request.resource.data)
        && request.resource.data.space == resource.data.space
        && request.resource.data.keys == resource.data.keys
        && request.resource.data.rev != resource.data.rev;
    }
    match /finlam/{uid}/vault/{part} {
      allow get: if owner(uid) && part.matches('s[0-4]p[0-7]');
      allow create, update: if owner(uid) && part.matches('s[0-4]p[0-7]')
        && request.resource.data.keys().hasOnly(['rev','ct'])
        && uuid(request.resource.data.rev)
        && request.resource.data.ct is string && request.resource.data.ct.size() <= 720000
        && getAfter(/databases/$(database)/documents/finlam/$(uid)/vault/head).data.rev == request.resource.data.rev;
    }
    // Không có quyền liệt kê, xóa hoặc truy cập các đường dẫn khác từ ứng dụng.
  }
}
`;
function rulesDialog(){
  const uid=who();
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(uid))fail('FL_USER');
  const rules=OWNER_RULES.replace('THAY_UID_CUA_BAN',uid);
  sheet('Quyền truy cập Firestore',`<p>Chỉ dùng cho dự án riêng của Fin Lâm. Đối chiếu email và UID trong Firebase Authentication trước khi xuất bản.</p>
    <p><b>${esc(api.user().email||'')}</b><br>${esc(uid)}</p>
    <label>Quy tắc đã điền UID<textarea id="cloudRules" readonly rows="7" spellcheck="false">${esc(rules)}</textarea></label>
    ${button('copyRules','Sao chép toàn bộ Rules',true)}
    <p>Mở Firebase Console → Firestore Database → Rules. Thay toàn bộ nội dung và bấm Publish. Quay lại đây, đóng cửa sổ rồi chọn Kiểm tra kết nối.</p>`)
}
function setup(){
  sheet('Thiết lập Firebase',`<p>Dán cấu hình ứng dụng Web của chính bạn từ Firebase Console. Chỉ bốn giá trị công khai được lưu trên máy.</p>
   <label>Cấu hình firebaseConfig<textarea name="config" rows="7" maxlength="12000" required autocapitalize="none" spellcheck="false" placeholder="const firebaseConfig = { … }"></textarea></label>
   <p>Không nhập khóa quản trị, mật khẩu Google hoặc dữ liệu tài chính. Chưa có dữ liệu sổ nào được gửi đi.</p>`,'Lưu cấu hình',async v=>{
    const parsed=parseConfig(v.config);
    localStorage.setItem(CFG,JSON.stringify(parsed));
    config=parsed;closeCloud();set('connect','Đang nạp Firebase…','unknown');
    await sync(true)
  })
}
const input=(name,label,extra='')=>`<label>${label}<input type="password" name="${name}" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="256" ${extra}></label>`;
async function createVault(){
  if(db.demo)fail('FL_DEMO');
  onlineOnly();
  const s=capture();
  if(s.link)fail('FL_LOCAL');
  const h=checkHeader(await api.head(s.uid));guard(s);
  if(h)fail('FL_MOVED');
  const recovery=recoveryText();
  sheet('Bật sao lưu mã hóa',`<p>Đặt mật khẩu Cloud riêng, khác PIN mở máy và mật khẩu Google. Hãy chọn một cụm từ dài, khó đoán.</p>${input('pass','Mật khẩu Cloud (ít nhất 14 ký tự)','minlength="14"')}${input('repeat','Nhập lại mật khẩu Cloud')}
    <div class="recovery-box"><strong>Mã khôi phục dùng cho máy mới</strong><code id="cloudRecovery">${recovery}</code>${button('recoveryCopy','Sao chép mã')}</div>
    <p>Lưu trọn mã ở nơi riêng tư. Mã chỉ hiển thị lần này. Nếu mất cả hai cách mở, tài khoản Google không giải mã được sổ.</p>
    ${input('tail','Xác nhận 8 ký tự cuối của mã','minlength="8"')}
    <p>Khi bật, sổ đang mở được mã hóa rồi tải lên. Hãy xuất bản sao ra Tệp trước.</p>`,'Bật đồng bộ',async v=>{
    const p=normalizedSecret(v.pass);
    if(p.length<14||!/\p{L}/u.test(p)||p!==normalizedSecret(v.repeat))fail('FL_PASS');
    if(v.tail.trim().toUpperCase()!==recovery.slice(-8))fail('FL_CODE');
    guard(s);onlineOnly();
    const bytes=random(32),space=uuid();
    const keys={password:await wrapSecret(s.uid,space,bytes,p,'password'),recovery:await wrapSecret(s.uid,space,bytes,recovery.replaceAll('-',''),'recovery')};
    const link={space,secret:b64(bytes)};
    bytes.fill(0);guard(s);
    if(!$('#cloudRecovery'))fail('FL_CANCEL');
    set('sync','Đang tạo bản mã hóa đầu tiên…');
    await push(s,link,null,keys);closeCloud()
  })
}
function secretForm(verify=false){
  const s=capture();
  sheet(verify?'Thử mở bản Cloud':'Liên kết sổ Cloud',`<p>${verify?'Giải mã thử để kiểm tra. Sổ trên máy và trên Cloud đều được giữ nguyên.':'Hãy xuất bản sao trên máy trước khi tiếp tục. Bạn chỉ thay sổ sau khi xác nhận.'}</p>
    <label>Cách mở<select name="method"><option value="recovery" ${verify?'selected':''}>Mã khôi phục</option><option value="password" ${verify?'':'selected'}>Mật khẩu Cloud</option></select></label>
    ${input('secret','Nhập mã hoặc mật khẩu Cloud')}
    ${verify?'':'<p>Nếu máy đã có dữ liệu, bạn sẽ xem các mục khác nhau trước khi gộp. Với sổ trống, bạn có thể nhận bản Cloud.</p>'}`,verify?'Kiểm tra, không ghi dữ liệu':'Giải mã và xem xác nhận',async v=>{
    onlineOnly();guard(s);
    const h=checkHeader(await api.head(s.uid));
    if(!h)fail('FL_MOVED');
    const link={space:h.space,secret:await unlockSecret(s.uid,h,v.secret,v.method==='recovery')};
    guard(s);if(!$('.cloud-form'))fail('FL_CANCEL');
    if(h.ring[0].preparing){
      if(verify||s.link||FinLedger.emptyBook(db))throw Error('FL_SETUP');
      if(!confirm('Tiếp tục gửi sổ trên máy gồm '+db.tx.length+' bút toán? Bản Cloud đầu tiên chưa hoàn tất.'))return;
      set('sync','Đang gửi lại sổ đã mã hóa.');await push(s,link,h);closeCloud();return
    }
    if(verify){
      s.noCache=true;await readRemote(s,link,h,h.ring[0]);guard(s);
      closeCloud();showToast('Đã giải mã và kiểm tra thành công. Sổ vẫn giữ nguyên.');schedule(2000)
    }else if(FinLedger.emptyBook(db)||db.demo){
      await pull(s,link,h,h.ring[0],true);closeCloud()
    }else{
      await review(s,link,h)
    }
  })
}
async function versions(){
  onlineOnly();
  const s=capture(),b=await readLink(s);
  if(!b)fail('FL_SECRET');
  const h=checkHeader(await api.head(s.uid));guard(s);
  if(!h||h.space!==b.space)fail('FL_MOVED');
  const canRestore=trusted(b)&&b.base===h.rev&&b.tag===fingerprint(s.raw)&&kind==='ready';
  const rows=h.ring.map((row,i)=>`<div class="item"><b>${i?'Bản trước '+i:'Bản mới nhất'}</b> · ${esc(viewTime(row.at))}
    <div class="row wrap"><button type="button" data-export-row="${i}">Xuất JSON mã hóa</button>${i&&canRestore?'<button type="button" data-pick="'+i+'">Khôi phục</button>':''}</div></div>`).join('');
  sheet('Lịch sử Cloud',`<p>Bản xuất dùng mã mở khóa của máy này. ${canRestore?'Khôi phục sẽ thay cả sổ và đồng bộ. Hãy xuất bản sao trước.':'Chỉ được khôi phục sau khi máy và Cloud đã đồng bộ.'}</p>
    ${button('export','Xuất bản máy ra Tệp')}${rows}`);
  $('.cloud-form').addEventListener('click',e=>{
    const button=e.target.closest('[data-pick],[data-export-row]');
    if(!button||working)return;
    task(async()=>{
      guard(s);onlineOnly();
      if(button.dataset.exportRow!==undefined)return exportRow(s,b,h,h.ring[+button.dataset.exportRow]);
      if(!canRestore)fail('FL_MOVED');
      await pull(s,b,h,h.ring[+button.dataset.pick],true);
      closeCloud()
    })
  })
}
async function copyValue(el){
  const val=el.value||el.textContent;
  try{await navigator.clipboard.writeText(val);return true}
  catch{if(el.select)el.select();else{const r=document.createRange();r.selectNodeContents(el);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(r)}return false}
}
async function disconnect(reset){
  if(!confirm(reset?'Gỡ cấu hình Firebase trên thiết bị này? Sổ trên máy và dữ liệu Cloud được giữ nguyên.':'Đăng xuất và gỡ liên kết trên máy này? Hãy chắc chắn bạn còn mật khẩu Cloud hoặc mã khôi phục. Các thay đổi chưa gửi vẫn ở trên máy.'))return;
  if(api)await api.logout();
  epoch++;lastOK='';clearTimeout(timeout);localStorage.removeItem(LINK);
  if(reset){localStorage.removeItem(CFG);config=null;api=null;location.reload();return}
  set('connect','Đã đăng xuất. Đăng nhập lại và mở bản Cloud để liên kết.','unknown')
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-cloud]');
  if(!btn||!db)return;
  const cmd=btn.dataset.cloud;
  if(cmd==='dismiss'){closeCloud();schedule(1200);return}
  if(cmd==='copy'||cmd==='recoveryCopy'||cmd==='copyRules'){
    const el=cmd==='copy'?$('.cloud-uid input'):cmd==='copyRules'?$('#cloudRules'):$('#cloudRecovery');
    if(el)copyValue(el).then(ok=>btn.textContent=ok?'Đã sao chép':'Chạm giữ để sao chép');
    return
  }
  if(cmd==='export'){actions.backup().catch(handle);return}
  const jobs={config:setup,rules:rulesDialog,start:()=>sync(true),sync:()=>sync(true),clear:()=>disconnect(true),logout:()=>disconnect(false),
    signin:async()=>{
      onlineOnly();
      set('connect','Đang mở Google… Nếu chưa thấy cửa sổ, hãy kiểm tra quyền bật lên của trình duyệt.');
      let limit;
      try{await Promise.race([api.login(),new Promise((_,reject)=>limit=setTimeout(()=>reject(Error('FL_WAIT')),75000))])}finally{clearTimeout(limit)}
      if(db){set('connect','Đang xác nhận UID.','unknown');await sync(true)}
    },create:createVault,join:()=>secretForm(false),check:()=>secretForm(true),history:()=>versions(false),resolve:resolveRecords,devices};
  if(Object.hasOwn(jobs,cmd))task(jobs[cmd])
});
window.FinCloud={
  build541:true,build531:true,build53:true,build52:true,storage44:true,build50:true,
  refresh(){if(config&&linked())schedule(50);else showToast("Đã làm mới sổ trên máy")},panel,prepareRekey,active:()=>working,
  warning:()=>config&&linked()?'Máy đang liên kết Firebase. Thay đổi có thể đồng bộ và thay cả bản Cloud. Hãy xuất bản sao trước.':'',
  opened(){
    epoch++;mode='unknown';lastOK='';retry52=0;
    if(config){set(online()?'pending':'offline','Đang kiểm tra liên kết.');schedule(350)}
  },
  locked(){epoch++;operation++;working=false;clearTimeout(timeout);lastOK='';mode='unknown';detail='';kind='idle'},
  saved(reason){
    if(config&&linked()&&reason!=='Trước khi tải từ Firebase')pending()
  }
};
window.addEventListener('online',()=>{if(config&&db)schedule(350)});
window.addEventListener('offline',()=>{if(config&&db)set('offline','Đã lưu trên máy. Kiểm tra lại khi có mạng.')});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&config&&db)schedule(800)});
window.addEventListener('storage',e=>{
  if((e.key===CFG||e.key===LINK)&&config&&db){
    if(e.key===CFG||!e.newValue){epoch++;clearTimeout(timeout);set('error','Cấu hình thay đổi ở tab khác. Hãy tải lại trang.','unknown')}
    else schedule(1000)
  }
});
setInterval(()=>{if(db&&config&&linked()&&online()&&!document.hidden&&!working&&mode!=='conflict')schedule(50)},120000)
})();
