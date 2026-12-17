/* Fin Lâm 4.0 · optional Firebase channel. No financial data in configuration or Auth. */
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
const viewTime=iso=>new Date(iso).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'});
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
const fingerprint=raw=>{const o=JSON.parse(raw);return o.iv+'.'+o.ct.slice(-26)};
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
function checkHeader(h){
  if(h==null)return null;
  if(h.schema!==1||!safeID(h.space)||!safeID(h.rev)||!Array.isArray(h.ring)||
     h.ring.length<1||h.ring.length>KEEP||h.ring[0]?.rev!==h.rev||
     new Set(h.ring.map(o=>o.slot)).size!==h.ring.length)fail('FL_INVALID');
  for(const x of h.ring){
    if(!safeID(x.rev)||!Number.isInteger(x.slot)||x.slot<0||x.slot>=KEEP||!Number.isInteger(x.n)||
       x.n<1||x.n>MAX_PARTS||typeof x.iv!=='string'||x.iv.length!==16||
       typeof x.at!=='string'||!Number.isFinite(Date.parse(x.at)))fail('FL_INVALID')
  }
  for(const prop of ['password','recovery']){
    const box=h.keys?.[prop];
    if(!box||box.iv?.length!==16||box.salt?.length!==24||box.ct?.length!==64)fail('FL_INVALID')
  }
  return h
}
function capture(){
  if(!db||!key||!vaultRaw||busy||unlocking||saveState==='saving')fail('FL_BUSY');
  if(!who())fail('FL_USER');
  if(localStorage.getItem(STORE)!==vaultRaw)fail('FL_LOCAL');
  return {uid:who(),k:key,g:generation,epoch,raw:vaultRaw,link:localStorage.getItem(LINK)}
}
function guard(s,unchanged=true){
  if(!db||s.epoch!==epoch||generation!==s.g||s.k!==key||s.uid!==who())fail('FL_STOP');
  if(localStorage.getItem(LINK)!==s.link||localStorage.getItem(STORE)!==vaultRaw)fail('FL_LOCAL');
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
  const raw=JSON.parse(s.raw);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb(raw.iv)},s.k,unb(raw.ct));
  const data=JSON.parse(asText(plain));
  if(auditData(data).length)fail('FL_AUDIT');
  // loginMode belongs to this device. Neither the local envelope nor its key is uploaded.
  delete data.loginMode;
  return data
}
function boxLabel(uid,space,row){
  return aad(uid,space,['data',row.rev,row.slot,row.at].join('/'))
}
async function push(s,link,h,newKeys){
  const data=await readLocal(s);
  if(data.demo)fail('FL_DEMO');
  const row={slot:h?(h.ring[0].slot+1)%KEEP:0,rev:uuid(),at:stamp()};
  const box=await encrypt(await keyFor(unb(link.secret)),textBytes(JSON.stringify(data)),boxLabel(s.uid,link.space,row));
  const parts=[];
  for(let i=0;i<box.ct.length;i+=PART)parts.push(box.ct.slice(i,i+PART));
  if(parts.length>MAX_PARTS)fail('FL_LARGE');
  row.n=parts.length;row.iv=box.iv;
  const head={space:link.space,rev:row.rev,schema:1,keys:h?.keys||newKeys,ring:[row,...(h?.ring||[])].slice(0,KEEP)};
  checkHeader(head);
  const next={...link,tag:fingerprint(s.raw),base:row.rev,at:row.at};
  const packed=await prepareLink(s,next);
  guard(s);
  await api.publish(s.uid,h?.rev||null,head,parts,()=>guard(s));
  guard(s,false);
  storeLink(s,packed);
  if(vaultRaw!==s.raw||busy){pending();return}
  synced(next)
}
async function readRemote(s,link,h,row){
  if(link.space!==h.space)fail('FL_SECRET');
  const blocks=await api.parts(s.uid,row);
  guard(s);
  const plain=await decrypt(await keyFor(unb(link.secret)),{iv:row.iv,ct:blocks.join('')},boxLabel(s.uid,h.space,row));
  const data=JSON.parse(asText(plain));
  if(data.schema!==3||data.demo)fail('FL_INVALID');
  migrate(data);validate(data);
  if(auditData(data).length)fail('FL_AUDIT');
  return data
}
async function pull(s,link,h,row,ask){
  const data=await readRemote(s,link,h,row);
  const historical=row.rev!==h.rev;
  guard(s);
  if(!ask&&($('#modal').open||document.hidden))fail('FL_BUSY');
  if(ask&&(!$('#modal').open||!$('.cloud-form')))fail('FL_CANCEL');
  if(ask&&!confirm('Dùng bản Cloud ngày '+viewTime(row.at)+' với '+data.accounts.length+' tài khoản và '+data.deposits.length+' sổ tiết kiệm? Sổ trên máy sẽ được thay sau khi tạo dự phòng mã hóa.'+(historical?' Bản cũ sẽ được đồng bộ thành phiên bản mới nhất.':'')))fail('FL_CANCEL');
  set('sync','Đang mở bản đã chọn.');
  data.loginMode=db.loginMode|| (JSON.parse(s.raw).pin?'pin':'password');
  data.savedAt=stamp();
  const raw=await seal(data,s.k,salt);
  const next={...link,base:h.rev,tag:historical?'restore':fingerprint(raw),at:h.ring[0].at};
  const packed=await prepareLink(s,next);
  const latest=checkHeader(await api.head(s.uid));
  if(latest?.rev!==h.rev)fail('FL_MOVED');
  guard(s);
  if(!ask&&($('#modal').open||document.hidden))fail('FL_BUSY');
  if(ask&&(!$('#modal').open||!$('.cloud-form')))fail('FL_CANCEL');
  if(ask)closeCloud();
  writeVault(raw,s.raw,'Trước khi tải từ Firebase');
  db=data;saveState='saved';saveError='';txFilter={q:'',category:'',account:'',type:''};
  try{storeLink(s,packed)}finally{render();touch()}
  if(historical)pending();else synced(next);
  showToast(historical?'Đã khôi phục. Đang chờ đồng bộ.':'Đã tải sổ từ Firebase');
  setTimeout(()=>{if(db&&!busy)refreshYield()},250)
}

const messages={
  FL_CONFIG:'Cần đúng cấu hình Web trong Firebase. Chỉ dán firebaseConfig, không dán khóa quản trị.',
  FL_OFFLINE:'Đang ngoại tuyến. Ứng dụng sẽ kiểm tra lại khi có mạng.',
  FL_USER:'Vui lòng đăng nhập lại đúng tài khoản Google.',
  FL_BUSY:'Đang có thao tác trên máy. Thử lại sau khi lưu xong.',
  FL_LOCAL:'Dữ liệu đã thay đổi ở cửa sổ khác. Khóa rồi mở lại để tiếp tục.',
  FL_SECRET:'Không mở được bản Cloud. Hãy kiểm tra mật khẩu Cloud hoặc mã khôi phục.',
  FL_INVALID:'Cấu trúc bản Cloud không hợp lệ. Dữ liệu trên máy vẫn được giữ.',
  FL_SPACE:'Thiết bị không đủ chỗ để ghi liên kết Cloud. Xuất bản sao trước khi dọn dung lượng.',
  FL_MOVED:'Phiên bản Cloud vừa thay đổi. Hãy kiểm tra lại.',
  FL_LARGE:'Kho vượt giới hạn 8 phần của bản này. Hãy xuất dự phòng cục bộ.',
  FL_DEMO:'Đang dùng dữ liệu mẫu. Ứng dụng không tự tải dữ liệu mẫu lên Cloud.',
  FL_AUDIT:'Bản ghi có liên kết chưa khớp. Hãy kiểm tra toàn vẹn trước khi đồng bộ.',
  FL_CONFLICT:'Cả hai nơi đều thay đổi. Xuất bản sao trên máy trước khi chọn bản giữ lại.',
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
const label={sync:'Đang đồng bộ',ready:'Đã đồng bộ',pending:'Chờ đồng bộ',offline:'Cloud ngoại tuyến',error:'Cần kiểm tra Cloud',conflict:'Cần chọn bản lưu',connect:'Chưa liên kết',idle:'Chưa bật Cloud',paused:'Tạm dừng'};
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
    if(mode==='linked')actions+=button('check','Thử mã khôi phục');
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
  lastOK=b.at;set('ready','Máy và Cloud đang dùng cùng một phiên bản.','linked')
}
function handle(e){
  const c=e?.message?.startsWith('FL_')?e.message:e?.code||'';
  if(c==='FL_STOP'||!db)return;
  if(c==='FL_CANCEL'){schedule(1600);return}
  if(c==='FL_BUSY'){set('pending',messages[c]);schedule(3500);return}
  if(c==='FL_CONFLICT'){set('conflict',messages[c],'conflict');return}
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
    if(working||busy||unlocking||$('#modal').open){schedule(3000);return}
    task(()=>sync(false))
  },ms)
}
function pending(){
  if(!db||!config||!linked())return;
  if(mode!=='conflict')set(online()?'pending':'offline',online()?'Đã lưu trên máy. Đang chờ gửi bản mã hóa.':'Đã lưu trên máy. Chờ mạng để đồng bộ.');
  schedule(1300)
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
      if(!window.createFinFirebase)fail('FL_SDK');
      api=await window.createFinFirebase(config,()=>{
        epoch++;mode='unknown';lastOK='';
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
  if(!link||h.space!==link.space){
    set('connect','Đã có sổ trên Cloud. Nhập mật khẩu Cloud hoặc mã khôi phục để mở. Sổ trên máy chưa thay đổi.','join');return
  }
  if(db.demo)fail('FL_DEMO');
  mode='linked';
  const dirty=fingerprint(s.raw)!==link.tag,newer=link.base!==h.rev;
  if(newer&&dirty)fail('FL_CONFLICT');
  if(!dirty&&!newer){synced(link);return}
  set('sync',newer?'Đang nhận và kiểm tra bản mới.':'Đang gửi bản mã hóa.');
  if(newer)await pull(s,link,h,h.ring[0],false);
  else await push(s,link,h)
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
    ${verify?'':'<label>Sổ cần giữ<select name="direction"><option value="remote">Lấy bản Cloud về máy</option><option value="local">Giữ sổ trên máy và gửi lên Cloud</option></select></label><p>Chọn bản đầy đủ nhất. Hai sổ sẽ không được gộp.</p>'}`,verify?'Kiểm tra, không ghi dữ liệu':'Giải mã và xem xác nhận',async v=>{
    onlineOnly();guard(s);
    const h=checkHeader(await api.head(s.uid));
    if(!h)fail('FL_MOVED');
    const link={space:h.space,secret:await unlockSecret(s.uid,h,v.secret,v.method==='recovery')};
    guard(s);if(!$('.cloud-form'))fail('FL_CANCEL');
    if(verify){
      await readRemote(s,link,h,h.ring[0]);guard(s);
      closeCloud();showToast('Đã giải mã và kiểm tra thành công. Sổ vẫn giữ nguyên.');schedule(2000)
    }else if(v.direction==='local'){
      await readRemote(s,link,h,h.ring[0]);guard(s);
      if(!$('.cloud-form')||!confirm('Gửi toàn bộ sổ trên máy lên Cloud? Bản Cloud hiện tại sẽ được chuyển vào lịch sử.'))return;
      set('sync','Đang gửi bản trên máy.');
      await push(s,link,h);closeCloud()
    }else{
      await pull(s,link,h,h.ring[0],true);closeCloud()
    }
  })
}
async function versions(resolve=false){
  onlineOnly();
  const s=capture(),b=await readLink(s);
  if(!b)fail('FL_SECRET');
  const h=checkHeader(await api.head(s.uid));guard(s);
  if(!h||h.space!==b.space)fail('FL_MOVED');
  const rows=h.ring.map((row,i)=>`<button type="button" data-pick="${i}"><span>${i?'Bản trước '+i:'Bản mới nhất'}</span><small>${esc(viewTime(row.at))}</small></button>`).join('');
  sheet(resolve?'Chọn bản giữ lại':'Lịch sử Cloud',`<p>Máy này lưu lúc ${esc(viewTime(db.savedAt||stamp()))}. Cloud cập nhật lúc ${esc(viewTime(h.ring[0].at))}.</p>
    <p>Các bản lưu thay thế toàn bộ sổ, không gộp giao dịch. Hãy xuất bản trên máy trước khi chọn.</p>
    ${button('export','Xuất bản máy ra Tệp')}
    ${resolve?'<button type="button" data-pick="local" class="primary">Giữ máy và gửi lên Cloud</button>':''}
    <h3>Dùng bản từ Cloud</h3><div class="cloud-versions">${rows}</div>`);
  $('.cloud-form').addEventListener('click',e=>{
    const pick=e.target.closest('[data-pick]')?.dataset.pick;
    if(pick===undefined||working)return;
    task(async()=>{
      guard(s);onlineOnly();
      if(pick==='local'){
        await readRemote(s,b,h,h.ring[0]);guard(s);
        if(!$('.cloud-form')||!confirm('Đặt sổ trên máy làm bản mới nhất trên Cloud? Hai bản không được gộp.'))return;
        set('sync','Đang gửi bản trên máy.');
        await push(s,b,h)
      }else await pull(s,b,h,h.ring[+pick],true);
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
      await api.login();
      if(db){set('connect','Đang xác nhận UID.','unknown');await sync(true)}
    },create:createVault,join:()=>secretForm(false),check:()=>secretForm(true),history:()=>versions(false),resolve:()=>versions(true)};
  if(Object.hasOwn(jobs,cmd))task(jobs[cmd])
});
window.FinCloud={
  panel,prepareRekey,
  warning:()=>config&&linked()?'Máy đang liên kết Firebase. Thay đổi có thể đồng bộ và thay cả bản Cloud. Hãy xuất bản sao trước.':'',
  opened(){
    epoch++;mode='unknown';lastOK='';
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
