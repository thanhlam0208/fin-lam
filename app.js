'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), money=n=>Number(n).toLocaleString('vi-VN')+' ₫', today=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}, uid=()=>crypto.randomUUID(), enc=new TextEncoder(), dec=new TextDecoder(), STORE='finlam-v1';
let db,key,salt,page='home',month=today().slice(0,7),timer,hiddenAt=0,queue=Promise.resolve(),generation=0;const cats=['Ăn uống','Di chuyển','Mua sắm','Nhà ở','Hóa đơn','Sức khỏe','Du lịch','Giải trí','Gia đình','Giáo dục','Lương','Thưởng','Khác'];const defaults=()=>({accounts:['Vietcombank','MB Bank','TPBank','ZaloPay','MoMo','Tiền mặt'].map(name=>({id:uid(),name,opening:0})),tx:[],budgets:[],goals:[],debts:[],recurring:[],theme:'dark'});
const b64=b=>{let a=new Uint8Array(b),s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}, unb=s=>{const r=atob(s),bytes=new Uint8Array(r.length);for(let i=0;i<r.length;i++)bytes[i]=r.charCodeAt(i);return bytes};async function derive(p,s){let k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}async function seal(data,k,s){return FinCodec.seal(data,k,s)}
async function openVault(raw,p){
 const x=JSON.parse(raw);
 if(![1,2].includes(x.v))throw Error('Phiên bản không hỗ trợ');
 const s=unb(x.salt),k=await derive(p,s),data=await FinCodec.decrypt(raw,k);
 const initYield=data.accounts?.some(a=>isZalo(a)&&!a.yieldConfig);migrate(data);validate(data);return {data,k,s,initYield}}function validate(d){if(d.trash52!==undefined&&(!Array.isArray(d.trash52)||d.trash52.some(r=>!r||!Number.isSafeInteger(r.at)||!r.item||typeof r.item.id!=="string"||!["accounts","tx","loans","deposits","bills","debts","recurring","budgets","goals","assets"].includes(r.kind))))throw Error("Thùng rác không hợp lệ");for(let f of ['accounts','tx','budgets','goals','debts','recurring'])if(!Array.isArray(d[f]))throw Error('Dữ liệu không hợp lệ');if(!d.accounts.every(a=>typeof a.id==='string'&&typeof a.name==='string'&&Number.isSafeInteger(a.opening)))throw Error('Ví không hợp lệ');if(!d.tx.every(t=>Number.isSafeInteger(t.amount)&&t.amount>0&&['in','out','transfer','adjustIn','adjustOut'].includes(t.type)&&d.accounts.some(a=>a.id===t.account)&&(! (t.type==='transfer')||d.accounts.some(a=>a.id===t.to))))throw Error('Giao dịch không hợp lệ')}
// 3.2: all writes use the same authenticated envelope and original key.
let busy=false,vaultRaw=null,saveState='idle',saveError='',lastActivity=0;
const BACKUPS=STORE+'-backups32', MAX_BACKUPS=3;
function readBackups(){return FinStore.backups()}
async function writeVault(raw,expected,reason='Trước khi lưu'){
 try{
   await FinStore.write(raw,expected,reason);
   vaultRaw=raw;
   try{window.Fin43?.stored(raw)}catch(e){window.Fin43?.log('backup',e)}
   try{window.FinCloud?.saved(reason)}catch{}
 }catch(e){
   saveState='error';saveError=e.name==='QuotaExceededError'?'Thiếu dung lượng. Hãy xuất bản sao và giải phóng bộ nhớ thiết bị.':e.message;
   window.Fin43?.log('save',e);updateStatus();throw e
 }
}
function save(protect=true,isolated=false){let snap=isolated&&busy?{...db}:structuredClone(db),k=key,s=salt,expected=vaultRaw,g=generation;snap.savedAt=new Date().toISOString();saveState='saving';saveError='';updateStatus();queue=queue.catch(()=>{}).then(async()=>{try{const raw=await seal(snap,k,s);await writeVault(raw,expected,protect?'Trước khi lưu dữ liệu':null);if(db&&g===generation)db.savedAt=snap.savedAt;saveState='saved'}catch(e){saveState='error';saveError=e.message||'Không thể ghi kho';throw e}finally{updateStatus()}});return queue}
// The single-list path is only for replacing a row, never an in-place edit.
// A write lock protects the immutable snapshot through encryption and IndexedDB commit.
async function commit(fn,list=null){
 if(!db||busy)throw Error('Đang lưu hoặc đã khóa');
 const isolated=typeof list==='string'&&Array.isArray(db[list]);
 const old=isolated?db:structuredClone(db),g=generation;
 busy=true;
 try{
   if(isolated)db={...old,[list]:old[list].slice()};
   fn();
   if(db.trash52)db.trash52=db.trash52.filter(r=>r.at>Date.now()-2592000000);
   // validateChange runs auditData, which calls validate on the complete draft.
   if(window.Fin43?.validateChange)window.Fin43.validateChange(old,db);else validate(db);
   if(!isolated||list==='accounts'||list==='tx')warnNegative(old,db);
   const changed=['accounts','tx','budgets','goals','debts','recurring','deposits','assets','bills','loans','demo','undoTx']
     .some(k=>old[k]!==db[k]&&JSON.stringify(old[k])!==JSON.stringify(db[k]));
   const notice=changed&&(!isolated||list==='tx'||list==='budgets')?budgetNotice(old,db):'';
   await save(changed,isolated);
   if(g===generation&&db){
    if(window.FinUI&&db.undoTx&&db.undoTx.at!==old.undoTx?.at)await FinUI.collapse(db.undoTx.tx.id);
    if(g!==generation||!db)return;
    render();
    if(list==='tx'&&db.tx.length===old.tx.length+1)window.FinUI?.inserted?.(db.tx[db.tx.length-1].id);
    if(notice)showToast(notice);
    else if(window.FinUI&&old.goals.some(a=>a.saved<a.target&&db.goals.some(b=>b.id===a.id&&b.saved>=b.target&&b.saved>a.saved)))FinUI.toast('Chạm đích rồi, Lâm! Bạn đã góp đủ cho một mục tiêu.','goal');
    return notice}}catch(e){if(g===generation&&db){db=old;render()}throw e}finally{busy=false;updateStatus()}}
function gate(){ configureGate();refreshGate();$('#gateTitle').textContent=FinStore.peek()?'Chào Lâm':'Thiết lập lần đầu';$('#demoChoice').classList.toggle('hidden',!!FinStore.peek());$('#gate').classList.remove('hidden');$('#app').classList.add('hidden');$('#nav').classList.add('hidden');window.FinUI?.gate() }async function lock(){window.FinUI?.reset();window.FinCloud?.locked();lastScreen='';generation++;clearTimeout(timer);$('#toast32').hidden=true;$('#toast32').textContent='';if($('#modal').open)$('#modal').close();db=key=salt=null;$('#view').replaceChildren();document.body.classList.remove('private');$('#modal').replaceChildren();$('#password').value='';$('#passwordConfirm').value='';$('#notice').textContent='';gate()}function touch(){if(!db||document.hidden)return;lastActivity=Date.now();clearTimeout(timer);timer=setTimeout(()=>lock(),lockSeconds()*1000)}document.addEventListener('pointerdown',touch);document.addEventListener('keydown',touch);document.addEventListener('input',touch);$('#lockBtn').onclick=lock;
$('#unlockForm').onsubmit=async e=>{e.preventDefault();if(unlocking||busy||db||!FinStore.ready())return;if(window.FinUI?.advance())return;if(FinStore.missing()&&!confirm('Chưa tìm thấy sổ. Chỉ tiếp tục để tạo sổ trống trên máy và lấy dữ liệu từ Cloud. Để khôi phục JSON, chọn Hủy.'))return;
let p=$('#password').value;
if(!p)return;
unlocking=true;document.body.classList.add('unlock50');refreshGate();$('#notice').textContent='';try{await queue.catch(()=>{});if(!crypto.subtle)throw Error('Cần HTTPS hoặc localhost');let raw=await FinStore.read();vaultRaw=raw;saveState=raw?'idle':'saving';saveError='';if(raw){
if(attempts().until>BigInt(Date.now()))throw Error('Vui lòng chờ hết thời gian khóa.');
let r;
try{r=await openVault(raw,p)}
catch(err){
  if(err.name!=='OperationError')throw err;
  let count=failedAttempt();
  throw Error(count&&count<3?'Thử lại nhé, Lâm. Bạn còn '+(3-count)+' lần trước khi tạm khóa 5 phút.':'')
}
if(await FinStore.read()!==raw)throw Error('Kho vừa thay đổi. Mở lại ứng dụng.');
raw=await FinStore.transfer(raw,r);vaultRaw=raw;
clearAttempts();
db=r.data;key=r.k;salt=r.s;saveState=db.savedAt?'saved':'idle';if(r.initYield){try{await save(true)}catch{showToast('Chưa lưu mốc tính lãi. Hãy kiểm tra bộ nhớ trước khi tiếp tục.')}}}else{let mode=$('#loginMode').value;if(mode==='pin'){checkPin(p,$('#passwordConfirm').value)}else if(p.length<10||p!==$('#passwordConfirm').value)throw Error('Mật khẩu cần ít nhất 10 ký tự và khớp xác nhận');salt=crypto.getRandomValues(new Uint8Array(16));key=await derive(p,salt);db=defaults();migrate(db);db.loginMode=mode;if($('#demoStart')?.checked){seedDemo();db.theme=document.body.classList.contains('light')?'light':'dark'}else window.FinUI?.choose(db);validate(db);await save();clearAttempts()}$('#password').value='';$('#passwordConfirm').value='';$('#gate').classList.add('hidden');window.FinUI?.entered();$('#app').classList.remove('hidden');$('#nav').classList.remove('hidden');render();touch();resumePrivacy();consumeShortcut();if(db){window.FinCloud?.opened();if(window.Fin43)window.Fin43.opened();else refreshYield()}}catch(e){db=key=salt=null;gate();let i=$('#password');i.value='';drawPin(i);$('#notice').textContent=e.name==='OperationError'?'Mã mở khóa chưa đúng hoặc bản lưu bị lỗi. Thử lại.':e.message||'Không mở được kho';if(attempts().until>BigInt(Date.now()))$('#notice').textContent='';
}finally{unlocking=false;document.body.classList.remove('unlock50');refreshGate();if(!db&&!$('#password').disabled)$('#password').focus?.()}};
const account=id=>db.accounts.find(a=>a.id===id)?.name||'Ví đã xóa', balance=a=>a.opening+db.tx.reduce((s,t)=>s+(t.account===a.id?(['in','adjustIn'].includes(t.type)?t.amount:-t.amount):0)+(t.type==='transfer'&&t.to===a.id?t.amount:0),0), monthTx=()=>db.tx.filter(t=>t.date.startsWith(month)), sum=(ts,type)=>ts.filter(t=>t.type===type).reduce((s,t)=>s+t.amount,0), sorted=ts=>[...ts].sort((a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||'')||b.id.localeCompare(a.id));const glyph=p=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;const tabs=[['home',glyph('<path d="m3 10 9-7 9 7v10H3z M9 20v-7h6v7"/>'),'Tổng quan'],['tx',glyph('<path d="M4 6h16M4 12h16M4 18h16"/>'),'Giao dịch'],['stats',glyph('<path d="M4 20V10m5 10V5m6 15v-8m5 8V3"/>'),'Thống kê'],['plan',glyph('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),'Ngân sách'],['wealth',glyph('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18m-7 5h4"/>'),'Ví & tài sản'],['settings',glyph('<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>'),'Cài đặt']];function render(){if(!db)return;document.body.classList.toggle('light',db.theme==='light');if(!$('#nav [data-page="'+page+'"].active'))$('#nav').innerHTML=tabs.filter(t=>t[0]!=='settings').map(([id,i,n])=>`<button data-page="${id}" class="${page===id?'active':''}"><span>${i}</span><span class="caption531">${n}</span></button>`).join('');
 const rail=$('#view .rail51'),offset=rail?.scrollLeft||0;
 $('#view').innerHTML=({home,tx:transactions,stats,plan,settings,wealth}[page])();
 if(page==='home'&&offset&&$('#view .rail51'))$('#view .rail51').scrollLeft=offset;
 decorate();document.querySelectorAll('#view .bank-logo').forEach(img=>{const show=()=>{if(img.naturalWidth){img.hidden=false;img.previousElementSibling.hidden=true}};img.addEventListener('load',show);if(img.complete)show()});if(page==='stats'||page==='home'){drawChart();chartTouch()} if(page==='tx')filterTx()}
function txRows(ts){if(window.FinUI)return window.FinUI.rows(ts);return ts.length?sorted(ts).map(t=>`<div class="row item"><div><strong>${esc(t.note||t.category||'Chuyển nội bộ')}</strong><br><small>${esc(t.date)} ${esc(t.time||'')} · ${esc(account(t.account))}${t.type==='transfer'?' → '+esc(account(t.to)):''}</small>${t.tags?`<br><small class="tag">${esc(t.tags)}</small>`:''}</div><div style="text-align:right"><strong class="${t.type==='in'?'pos':t.type==='out'?'neg':''}">${t.type==='in'||t.type==='adjustIn'?'+':t.type==='out'||t.type==='adjustOut'?'-':'↔ '}${money(t.amount)}</strong><br><button data-act="editTx" data-id="${esc(t.id)}" style="padding:4px 8px;font-size:12px">Sửa</button></div></div>`).join(''):'<div class="empty">Chưa có giao dịch</div>'}
function home(){let ts=monthTx();return `<div class="card hero"><small>TỔNG SỐ DƯ THEO SỔ</small><div class="big">${money(db.accounts.reduce((s,a)=>s+balance(a),0))}</div><div class="cols"><div><small>Thu tháng ${month.slice(5)}</small><h3>+${money(sum(ts,'in'))}</h3></div><div><small>Chi tháng ${month.slice(5)}</small><h3>−${money(sum(ts,'out'))}</h3></div></div><small>Không phải số dư trực tiếp từ ngân hàng</small></div><div class="cols"><button class="primary" data-act="addTx">＋ Giao dịch</button><button data-act="reconcile">Đối soát số dư</button></div><div class="card"><div class="row"><h3>Tài khoản & ví</h3><button data-act="addAccount">＋</button></div>${db.accounts.map(a=>`<div class="row item"><div><strong>${esc(a.name)}</strong><br><small>Số dư theo sổ</small></div><div style="text-align:right"><strong>${money(balance(a))}</strong><br><button data-act="editAccount" data-id="${esc(a.id)}" style="padding:4px 8px;font-size:12px">Sửa</button></div></div>`).join('')}</div><div class="card"><h3>Gần đây</h3>${txRows(recentTransactions())}</div>`}
function transactions(){return `<div class="row"><h2>Giao dịch</h2><button class="primary" data-act="addTx">＋ Thêm</button></div><label>Tháng</label><input type="month" id="month" value="${month}"><input id="search" placeholder="Tìm nội dung, ví, danh mục"><div class="card" id="txlist">${txRows(transactionEntries(monthTx()))}</div>`}
function stats(){let ts=monthTx(),inc=sum(ts,'in'),out=sum(ts,'out'),groups=cats.map(c=>[c,sum(ts.filter(t=>t.category===c),'out')]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]);return `<div class="row budget-top"><h2 class="page-title">Thống kê</h2>${monthControl()}</div>${flowTiles(inc,out)}${interestStrip(month)}<div class="card"><small>Thu − chi</small><h2>${money(inc-out)}</h2><small>Tỷ lệ tiết kiệm: ${inc?((inc-out)/inc*100).toFixed(1)+'%':'—'}</small></div><div class="card"><h3>Dòng tiền ròng theo ngày</h3><canvas id="chart" width="600" height="180"></canvas></div><div class="card"><h3>Chi theo danh mục</h3>${groups.map(([c,v])=>`<div class="row"><span>${esc(c)}</span><strong>${money(v)}</strong></div><div class="bar"><i style="width:${v/out*100}%"></i></div>`).join('')||'<small>Chưa có chi tiêu</small>'}</div>`}
function drawChart(){const cv=$('#chart');if(!cv)return;const panel=document.createElement('div');panel.className='flow-chart';cv.replaceWith(panel);const days=new Date(+month.slice(0,4),+month.slice(5),0).getDate(),ts=monthTx();let daily=false,selected=-1;const fmt=n=>new Intl.NumberFormat('vi-VN',{notation:'compact',maximumFractionDigits:1}).format(n);function paint(){if(db.preferences.hide){panel.textContent='Biểu đồ đã ẩn trong chế độ riêng tư.';return}const step=daily?1:7,groups=[];for(let a=1;a<=days;a+=step){let b=Math.min(days,a+step-1),items=ts.filter(t=>+t.date.slice(8)>=a&&+t.date.slice(8)<=b);groups.push({a,b,inc:sum(items,'in'),out:sum(items,'out')})}const peak=Math.max(1,...groups.flatMap(g=>[g.inc,g.out])),unit=10**Math.floor(Math.log10(peak)),top=Math.ceil(peak/unit*2)/2*unit;panel.innerHTML=`<div class="flow-head"><div class="flow-legend"><span class="income-key">Thu</span><span class="expense-key">Chi</span></div><div class="flow-toggle"><button type="button" data-mode="week" aria-pressed="${!daily}">Tuần</button><button type="button" data-mode="day" aria-pressed="${daily}">Ngày</button></div></div><div class="flow-body"><div class="flow-axis">${[top,top/2,0].map(n=>`<span>${fmt(n)}</span>`).join('')}</div><div class="flow-scroll"><div class="flow-plot ${daily?'daily':''}" style="--groups:${groups.length}">${groups.map((g,i)=>`<button type="button" class="flow-group ${selected===i?'chosen':''}" data-group="${i}" aria-label="Ngày ${g.a} đến ${g.b}, thu ${money(g.inc)}, chi ${money(g.out)}"><span class="flow-bars"><i class="flow-in" style="--h:${g.inc/top*100}%"></i><i class="flow-out" style="--h:${g.out/top*100}%"></i></span><span class="flow-label">${g.a===g.b?g.a:g.a+'–'+g.b}</span></button>`).join('')}</div></div></div><div class="flow-detail" aria-live="polite"></div>`;function detail(){let g=groups[selected]||{a:1,b:days,inc:sum(ts,'in'),out:sum(ts,'out')};panel.querySelector('.flow-detail').innerHTML=`<small>${selected<0?'Cả tháng':'Ngày '+g.a+(g.a===g.b?'':'–'+g.b)}</small><div class="flow-values"><span>Thu <b class="pos">${money(g.inc)}</b></span><span>Chi <b class="neg">${money(g.out)}</b></span><span>Ròng <b>${money(g.inc-g.out)}</b></span></div>`}detail();panel.querySelectorAll('[data-mode]').forEach(x=>x.onclick=()=>{daily=x.dataset.mode==='day';selected=-1;paint()});panel.querySelectorAll('[data-group]').forEach(x=>x.onclick=()=>{selected=+x.dataset.group;panel.querySelectorAll('[data-group]').forEach(b=>b.classList.toggle('chosen',b===x));detail()})}paint() }
function plan(){return `${[['goals','Mục tiêu tiết kiệm','goal'],['debts','Công nợ','debt'],['recurring','Giao dịch định kỳ','recurring']].map(([f,n,a])=>`<div class="card"><div class="row"><h3>${n}</h3><button data-act="${a}">＋</button></div>${db[f].map(x=>`<div class="item"><div class="row"><strong>${esc(x.name)}</strong><button data-act="${a}" data-id="${esc(x.id)}">Sửa</button></div><small>${f==='goals'?money(x.saved)+' / '+money(x.target):f==='debts'?esc(x.kind)+' · '+money(x.amount)+(x.due?' · '+esc(dateVN(x.due)):''):money(x.amount)+' · ngày '+esc(x.day)+' mỗi tháng'+(x.auto?(x.stop&&x.next>x.stop?' · Đã kết thúc':' · Tự ghi từ '+esc(dateVN(x.next))): ' · Xác nhận')}</small>${f==='goals'?`<div class="bar"><i style="width:${Math.min(100,x.saved/x.target*100)}%"></i></div>`:''}${f==='recurring'?`<button data-act="postRecurring" data-id="${esc(x.id)}">Ghi nhận tháng ${esc(month.slice(5))}/${esc(month.slice(0,4))}</button>`:''}</div>`).join('')||'<small>Chưa có dữ liệu</small>'}</div>`).join('')}<small>Mục tiêu và công nợ là sổ theo dõi riêng; không tự thay đổi số dư ví. Giao dịch định kỳ cần xác nhận.</small>`}
function settings(){return `<h2>Cài đặt</h2><div class="card"><h3>Giao diện & bảo mật</h3><button data-act="theme">Đổi giao diện sáng / tối</button> <button data-act="changePassword">Đổi PIN / mật khẩu</button><p class="muted">AES-256-GCM · PBKDF2 600.000 vòng · tự khóa theo thời gian bạn chọn.</p></div><div class="card"><h3>Sao lưu & dữ liệu</h3><div class="row wrap"><button data-act="backup">Xuất bản sao mã hóa</button><button data-act="restore">Khôi phục</button><button data-act="csv">Xuất CSV</button><button data-act="import">Nhập CSV</button></div><p class="muted">CSV không mã hóa. Bản sao mã hóa cần mật khẩu lúc xuất. Dữ liệu trình duyệt có thể bị xóa; nên sao lưu định kỳ.</p></div><div class="card"><h3>Nhập giao dịch từ văn bản</h3><p class="muted">Gõ câu tiếng Việt hoặc dán nội dung thông báo. Kiểm tra số tiền, loại và ví trước khi lưu.</p><button data-act="paste">Nhập nhanh</button></div><div class="card"><h3>Quyền riêng tư</h3><small>Không kết nối ngân hàng, không gửi dữ liệu ra máy chủ, không có quảng cáo. Không tự đọc thông báo ngân hàng.</small></div>`}
const opt=(arr,v)=>arr.map(([a,b])=>`<option value="${esc(a)}" ${a===v?'selected':''}>${esc(b)}</option>`).join(''), accounts=(v,cash=false)=>opt(db.accounts.filter(a=>cash||tracked(a)||a.id===v).map(a=>[a.id,a.name]),v), categories=v=>opt(cats.map(c=>[c,c]),v), field=(label,name,value='',type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra} required></label>`, num=(l,n,v=0,min=0)=>moneyField(l,n,v,min), select=(l,n,o)=>`<label>${l}<select name="${n}">${o}</select></label>`;function dialog(title,html,fn,del){let m=$('#modal');m.innerHTML=`<div class="row"><h2>${title}</h2><button type="button" id="close">×</button></div><form id="editor">${html}<div class="row"><button class="primary" type="submit">Lưu</button>${del?'<button type="button" class="danger" id="delete">Xóa</button>':''}</div></form>`;if(!m.open)m.showModal();m.scrollTop=0;setupInputs($('#editor'));window.FinUI?.prepareForm(title);$('#close').onclick=()=>m.close();$('#editor').onsubmit=async e=>{e.preventDefault();const form=e.target,b=e.submitter||form.querySelector('[type=submit]');
 if(form.dataset.saving)return;
 const initial=b.textContent,g=generation;
 form.dataset.saving='1';b.disabled=true;
 try{
 if(window.FinUI&&!window.FinUI.valid(e.target))return;
 const values=formValues(form);
 form.setAttribute('aria-busy','true');
 b.textContent='Đang lưu…';
 const result=await fn(values);
 if(form.isConnected&&m.open)m.close();
 if(!db||g!==generation)return;
 if(!result){
   const label=({'Giao dịch':del?'Đã cập nhật giao dịch.':'Đã ghi vào sổ của Lâm.',
     'Công nợ':del?'Đã cập nhật công nợ.':'Đã thêm công nợ.',
     'Tài khoản':del?'Đã cập nhật ví.':'Đã thêm ví vào sổ.',
     'Ngân sách tháng':del?'Đã cập nhật ngân sách.':'Đã đặt ngân sách tháng.'})[title];
   if(label)showToast(label)
 }
}catch(e){if(e.message!=='Đã hủy thao tác')window.FinUI.formError(e.message)}finally{b.disabled=false;b.textContent=initial;form.removeAttribute('aria-busy');delete form.dataset.saving}};if(del)$('#delete').onclick=async()=>{
  if(!await window.FinUI.askDelete(title,['Tài khoản','Công nợ','Mục tiêu'].includes(title)?$('#editor [name=name]')?.value:title==='Giao dịch'?$('#editor [name=note]')?.value:''))return;
  try{await del();m.close();if(db&&title!=='Giao dịch')showToast('Đã xóa mục đã chọn')}
  catch(e){window.FinUI.formError(e.message)}
}}function rememberRemoval(f,id){
 const item=db[f].find(x=>x.id===id);
 if(!item)throw Error('Mục này vừa thay đổi. Hãy mở lại sổ.');
 db.trash52=[...(db.trash52||[]).filter(r=>r.kind!==f||r.item.id!==id),{kind:f,item:structuredClone(item),at:Date.now()}];
}
function remove(f,id){return commit(()=>{rememberRemoval(f,id);db[f]=db[f].filter(x=>x.id!==id)},f)}
function upsert(f,x){return commit(()=>{let i=db[f].findIndex(y=>y.id===x.id);if(i<0)db[f].push(x);else db[f][i]=x},f)}
function txEdit(t={},preset={}){t={...preset,...t};dialog('Giao dịch',select('Loại','type',opt([['out','Chi tiêu'],['in','Thu nhập'],['transfer','Chuyển nội bộ'],['adjustIn','Điều chỉnh tăng'],['adjustOut','Điều chỉnh giảm']],t.type||'out'))+select('Tài khoản','account',accounts(t.account,true))+`<div id="destination">${select('Chuyển đến','to',accounts(t.to,true))}</div>`+num('Số tiền (VND)','amount',t.amount||'',1)+field('Ngày','date',t.date||today(),'date')+field('Giờ','time',t.time||new Date().toTimeString().slice(0,5),'time')+`<label>Thẻ (cách nhau bằng dấu phẩy)<input name="tags" value="${esc(t.tags||'')}"></label>`+select('Danh mục','category',(t.category&&!cats.includes(t.category)?opt([[t.category,t.category]],t.category):'')+categories(t.category||'Khác'))+`<label>Ghi chú<input name="note" value="${esc(t.note||'')}"></label>`,v=>{if(!v.account||!v.type||v.type==='transfer'&&!v.to)throw Error('Chọn loại giao dịch và ví');if(v.date>today())throw Error('Giao dịch thực tế không được đặt trong tương lai');if(v.type==='transfer'&&v.account===v.to)throw Error('Chọn hai ví khác nhau');if(!t.id&&db.tx.some(x=>sameSmartEntry(x,{...v,amount:+v.amount}))&&!confirm('Có giao dịch giống trong ngày. Vẫn ghi thêm?'))throw Error('Đã hủy thao tác');return upsert('tx',{...v,to:v.type==='transfer'?v.to:'',id:t.id||uid(),amount:+v.amount,recurringId:t.recurringId,...(t.reconciled&&v.type.startsWith('adjust')?{reconciled:true}:{}),...(t.match541&&v.account===t.account&&v.type===t.type&&v.date===t.date&&v.time===t.time&&+v.amount===t.amount?{match541:t.match541}:{})})},t.id?()=>remove('tx',t.id):null);let s=$('#editor select[name=type]');let toggle=()=>$('#destination').classList.toggle('hidden',s.value!=='transfer');s.onchange=toggle;toggle();wirePreview(t)}
function accountEdit(a={}){dialog('Tài khoản',field('Tên','name',a.name)+moneyField('Số dư ban đầu','opening',a.opening||0,-9000000000000),v=>upsert('accounts',{id:a.id||uid(),name:v.name,opening:+v.opening}),a.id?()=>{if(db.accounts.filter(tracked).length<2||db.tx.some(t=>t.account===a.id||t.to===a.id)||db.recurring.some(t=>t.account===a.id)||db.deposits?.some(t=>t.account===a.id)||db.bills?.some(t=>t.account===a.id))throw Error('Không thể xóa ví đang được sử dụng');return remove('accounts',a.id)}:null)}
function planEdit(type,id){let f={budget:'budgets',goal:'goals',debt:'debts',recurring:'recurring'}[type],x=db[f].find(a=>a.id===id)||{},html=type==='budget'?select('Phạm vi','category',opt([[WHOLE_MONTH,'Toàn bộ chi tiêu'],...cats.map(c=>[c,c])],x.category||WHOLE_MONTH))+field('Tháng','month',x.month||month,'month')+num('Hạn mức (VND)','limit',x.limit||'',1)+'<small>Hạn mức cả tháng gồm mọi khoản chi, kể cả tiền mặt. Hạn mức từng danh mục được theo dõi riêng.</small>':field('Tên','name',x.name)+(type==='goal'?num('Mục tiêu','target',x.target||'',1)+num('Đã tiết kiệm','saved',x.saved||0):type==='debt'?select('Loại','kind',opt([['Tôi nợ','Tôi nợ'],['Người khác nợ tôi','Người khác nợ tôi']],x.kind))+num('Còn lại','amount',x.amount||0)+field('Ngày đến hạn (tùy chọn)','due',x.due||'','date').replace(' required',''):select('Loại','type',opt([['out','Chi'],['in','Thu']],x.type))+select('Ví','account',accounts(x.account,true))+select('Danh mục','category',categories(x.category))+num('Số tiền','amount',x.amount||'',1)+field('Ngày trong tháng (1–28)','day',x.day||1,'number','min="1" max="28"'));dialog(({budget:'Ngân sách tháng',goal:'Mục tiêu',debt:'Công nợ'})[type]||'Kế hoạch',html,async v=>{for(let k of ['limit','target','saved','amount','day'])if(k in v)v[k]=+v[k];if(type==='budget'&&db.budgets.some(b=>b.id!==id&&b.month===v.month&&b.category===v.category))throw Error('Bạn đã đặt ngân sách này. Chọn Sửa để đổi hạn mức.');if(type==='budget'&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.month))throw Error('Chọn tháng hợp lệ');const result=await upsert(f,{...v,id:id||uid()});if(type==='budget'&&db&&month!==v.month){month=v.month;render()}return result},id?()=>remove(f,id):null)}
function download(name,data,type){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}function csvCell(v){let s=String(v??'');if(/^\s*[=+@\-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}function parseCSV(s){let rows=[],r=[],v='',q=false;for(let i=0;i<s.length;i++){let c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){v+='"';i++}else if(c==='"')q=false;else v+=c}else if(c==='"')q=true;else if(c===','){r.push(v);v=''}else if(c==='\n'){r.push(v.replace(/\r$/,''));rows.push(r);r=[];v=''}else v+=c}if(v||r.length){r.push(v);rows.push(r)}if(q)throw Error('CSV lỗi');return rows}function pick(accept,fn){let i=document.createElement('input');i.type='file';i.accept=accept;i.onchange=async()=>{try{if(i.files[0])await fn(await i.files[0].text())}catch(e){alert(e.message)}};i.click()}
const actions={addTx:()=>txEdit(),editTx:id=>txEdit(db.tx.find(t=>t.id===id)),addAccount:()=>accountEdit(),editAccount:id=>accountEdit(db.accounts.find(a=>a.id===id)),reconcile:()=>dialog('Đối soát',select('Ví','account',accounts())+moneyField('Số dư thực tế','actual','',-9000000000000),v=>{let a=db.accounts.find(a=>a.id===v.account),delta=+v.actual-balance(a);if(!delta)return;return upsert('tx',{id:uid(),type:delta>0?'adjustIn':'adjustOut',account:a.id,amount:Math.abs(delta),date:today(),category:'Khác',note:'Đối soát số dư'})}),budget:id=>planEdit('budget',id),goal:id=>planEdit('goal',id),debt:id=>planEdit('debt',id),recurring:id=>planEdit('recurring',id),postRecurring:id=>{let r=db.recurring.find(x=>x.id===id),date=month+'-'+String(r.day).padStart(2,'0');if(date>today())return alert('Chưa đến ngày ghi nhận giao dịch định kỳ');if(db.tx.some(t=>t.recurringId===id&&t.date.startsWith(month)))return alert('Đã ghi nhận tháng này');if(confirm('Ghi nhận '+r.name+'?'))return upsert('tx',{...r,id:uid(),recurringId:id,date,note:r.name})},theme:()=>commit(()=>db.theme=db.theme==='light'?'dark':'light'),csv:()=>{if(!confirm('CSV chứa thông tin tài chính không mã hóa. Tiếp tục?'))return;download('FinLam-'+today()+'.csv','\ufeff'+[['date','type','account','to','amount','category','note','id'],...db.tx.map(t=>[t.date,t.type,account(t.account),t.type==='transfer'?account(t.to):'',t.amount,t.category,t.note,t.id])].map(r=>r.map(csvCell).join(',')).join('\n'),'text/csv;charset=utf-8')},import:()=>pick('.csv',s=>{let rows=parseCSV(s.replace(/^\ufeff/,'')),head=rows.shift();if(head.join(',')!=='date,type,account,to,amount,category,note,id')throw Error('Chỉ hỗ trợ mẫu CSV xuất từ FinLâm');let pending=[];for(let [date,type,a,b,amount,category,note,id] of rows){if(id&&(db.tx.some(t=>t.id===id)||pending.some(t=>t.id===id)))continue;let ac=db.accounts.find(x=>x.name===a),to=db.accounts.find(x=>x.name===b);if(!ac||type==='transfer'&&!to||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Kiểm tra tên ví và ngày');pending.push({date,type,account:ac.id,to:to?.id||'',amount:+amount,category,note,id:id||uid()})}if(!pending.length)return alert('Không có giao dịch mới.');if(confirm('Nhập '+pending.length+' giao dịch?'))return commit(()=>db.tx.push(...pending))}),paste:()=>dialog('Nhập nhanh từ thông báo','<label>Dán nội dung<textarea name="raw" required rows="6"></textarea></label>',v=>{let m=v.raw.match(/([+-])\s*([\d.,]+)\s*(?:VND|VNĐ|đ|₫)/i),a=db.accounts.find(a=>v.raw.toLowerCase().includes(a.name.toLowerCase()));setTimeout(()=>{if(db)txEdit({}, {type:m?.[1]==='+'?'in':'out',amount:m?Number(m[2].replace(/[.,]/g,'')):'',account:a?.id,note:v.raw.slice(0,500)})},0)})};
document.addEventListener('click',async e=>{let b=e.target.closest('button[data-act],button[data-page]');if(!b||!db)return;if(b.dataset.page){page=b.dataset.page;render();window.scrollTo(0,0);return}try{await actions[b.dataset.act]?.(b.dataset.id)}catch(e){alert(e.message)}});document.addEventListener('change',e=>{if(e.target.id==='month'&&e.target.value){month=e.target.value;render()}});document.addEventListener('input',e=>{if(e.target.id==='search')filterTx()});
// Version 2: additive migration; encrypted envelope and storage key unchanged.
const VERSION='5.4.1';
function migrate(d){for(const k of ['deposits','assets','bills','loans'])if(!Array.isArray(d[k]))d[k]=[];d.preferences={accent:'mint',hide:false,widgets:true,...d.preferences};d.schema=2;return d}
const oldValidate=validate;validate=function(d){oldValidate(d);for(const k of ['deposits','assets','bills','loans']){if(!Array.isArray(d[k]))throw Error('Thiếu dữ liệu '+k);for(const x of d[k]){if(typeof x.id!=='string'||typeof x.name!=='string')throw Error('Mục không hợp lệ');for(const f of ['principal','amount','rate','actual'])if(x[f]!==undefined&&(!Number.isFinite(x[f])||x[f]<0))throw Error('Giá trị không hợp lệ');}}};
const dayDiff=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
function depositCalc(x){let days=Math.max(0,dayDiff(x.start,x.end)),interest=Math.round(x.principal*x.rate/100*days/365);return {days,interest,total:x.principal+interest}}
const btn=(act,label,id='')=>`<button data-act="${act}" data-id="${esc(id)}">${label}</button>`;
function groupCard(title,act,items,body){return `<section class="card"><div class="row"><h3>${title}</h3>${btn(act,'＋ Thêm')}</div>${items.map(x=>`<div class="item"><div class="row"><strong>${esc(x.name)}</strong>${btn(act,'Sửa',x.id)}</div>${body(x)}</div>`).join('')||'<p class="muted">Chưa có dữ liệu</p>'}</section>`}
function wealth(){let active=db.deposits.filter(x=>!x.closed),liquid=db.accounts.reduce((s,a)=>s+balance(a),0),principal=active.reduce((s,x)=>s+x.principal,0),assets=db.assets.reduce((s,x)=>s+x.amount,0),loans=db.loans.reduce((s,x)=>s+x.amount,0);return `<h2>Tài sản & tiết kiệm</h2><div class="card hero"><small>Tài sản ròng ước tính</small><div class="big">${money(liquid+principal+assets-loans)}</div><small>Ví + tiền gửi chưa tất toán + tài sản riêng − khoản vay. Công nợ cũ theo dõi riêng.</small></div>${groupCard('Tiền gửi tiết kiệm','deposit',db.deposits,x=>{let c=depositCalc(x);return `<div class="mini-grid"><div><small>Tiền gốc</small><strong>${money(x.principal)}</strong></div><div><small>Lãi suất / năm</small><strong>${Number(x.rate).toLocaleString('vi-VN')}%</strong></div><div><small>Lãi dự kiến</small><strong class="pos">${money(c.interest)}</strong></div><div><small>Dự kiến thực nhận</small><strong>${money(c.total)}</strong></div></div><p class="muted">${esc(x.bank)} · ${esc(x.start)} → ${esc(x.end)} · ${c.days} ngày</p><small>${x.closed?'Đã tất toán · thực nhận '+money(x.actual):dayDiff(today(),x.end)<=0?'Đã đến hạn':'Còn '+dayDiff(today(),x.end)+' ngày'}</small><p>${!x.closed?btn('settle','Tất toán',x.id):''}</p>`})}<p class="muted">Lãi đơn theo số ngày thực tế / 365, trả cuối kỳ; ngân hàng có thể tính khác. Tất toán trước hạn cần nhập số thực nhận.</p>${groupCard('Tài sản khác','asset',db.assets,x=>`<small>${money(x.amount)} · ${esc(x.note)}</small>`)}${groupCard('Khoản vay','loan',db.loans,x=>`<small>Dư nợ ${money(x.amount)} · ${x.rate}%/năm · hạn ${esc(x.due)}</small>`)}<small>Chỉ khai báo tài sản/khoản vay chưa được tính ở ví; các mục này không tự tạo giao dịch.</small>`}
function depositEdit(id){let x=db.deposits.find(t=>t.id===id)||{};if(x.closed)return alert('Sổ đã tất toán; giao dịch liên quan cần được giữ nguyên.');dialog('Tiền gửi tiết kiệm',field('Tên sổ','name',x.name||'')+bankFields(x.bank)+num('Tiền gốc (VND)','principal',x.principal||'',1)+field('Lãi suất năm (%)','rate',x.rate??5,'number','min="0" max="100" step="0.01"')+field('Ngày gửi','start',x.start||today(),'date')+field('Ngày tất toán dự kiến','end',x.end||today(),'date')+(!id?select('Nguồn tiền','fund',opt([['existing','Sổ đã có, không trừ ví'],['new','Gửi mới, trừ tiền khỏi ví']]))+select('Ví nguồn','account',accounts()):'')+'<p id="depositPreview" class="muted"></p>',v=>{let p=+v.principal,r=+v.rate;if(!Number.isFinite(dayDiff(v.start,v.end))||dayDiff(v.start,v.end)<=0||!Number.isSafeInteger(p)||p<=0||r<0||r>100)throw Error('Kiểm tra gốc, lãi và ngày');if(x.fundTx&&(p!==x.principal||v.start!==x.start))throw Error('Sổ có giao dịch nguồn: không sửa gốc hoặc ngày gửi.');return commit(()=>{let item={...x,...v,id:id||uid(),principal:p,rate:r};if(!id&&v.fund==='new'){let a=db.accounts.find(a=>a.id===v.account);if(balance(a)<p)throw Error('Ví không đủ số dư');item.fundTx=uid();db.tx.push({id:item.fundTx,type:'adjustOut',account:a.id,amount:p,date:v.start,category:'Khác',note:'Gửi tiết kiệm: '+v.name});}let i=db.deposits.findIndex(t=>t.id===id);if(i<0)db.deposits.push(item);else db.deposits[i]=item})},id&&!x.fundTx?()=>remove('deposits',id):null);let update=()=>{let v=formValues($('#editor'),false),c=depositCalc({...v,principal:+v.principal,rate:+v.rate});$('#depositPreview').textContent=Number.isFinite(c.total)?'Lãi dự kiến: '+money(c.interest)+' · Tổng nhận: '+money(c.total):'Chọn ngày hợp lệ'};setupBankFields();$('#editor').addEventListener('input',update);update()}
actions.deposit=depositEdit;actions.settle=id=>{let x=db.deposits.find(t=>t.id===id);if(!x||x.closed)return;dialog('Tất toán tiền gửi',select('Ví nhận','account',accounts())+num('Số tiền thực nhận','actual',depositCalc(x).total,0)+field('Ngày thực nhận','date',today(),'date'),v=>commit(()=>{if(x.closed)throw Error('Đã tất toán');if(v.date<x.start)throw Error('Ngày nhận trước ngày gửi');let a=+v.actual;if(a>0){let principal=Math.min(a,x.principal);if(principal)db.tx.push({id:uid(),type:'adjustIn',account:v.account,amount:principal,date:v.date,category:'Khác',note:'Hoàn gốc tiết kiệm: '+x.name,depositId:id});if(a>principal)db.tx.push({id:uid(),type:'in',account:v.account,amount:a-principal,date:v.date,category:'Khác',note:'Lãi tiết kiệm: '+x.name,depositId:id})}x.closed=true;x.actual=a;x.closedDate=v.date}))};
for(const [act,k] of [['asset','assets'],['loan','loans'],['bill','bills']])actions[act]=id=>{let x=db[k].find(y=>y.id===id)||{};if(act==='bill'&&x.paid)return alert('Hóa đơn đã thanh toán; giữ nguyên lịch sử.');dialog({asset:'Tài sản',loan:'Khoản vay',bill:'Hóa đơn'}[act],field('Tên','name',x.name||'')+num(act==='loan'?'Dư nợ':'Số tiền','amount',x.amount||'',1)+(act==='loan'?field('Lãi suất năm (%)','rate',x.rate||0,'number','min="0" max="100" step="0.01"'):'')+(act!=='asset'?field('Ngày đến hạn','due',x.due||today(),'date'):'')+(act==='bill'?select('Ví thanh toán','account',accounts(x.account,true)):field('Ghi chú','note',x.note||'','text').replace(' required','')),v=>upsert(k,{...x,...v,id:id||uid(),amount:+v.amount,...(act==='loan'?{rate:+v.rate}:{})}),id?()=>remove(k,id):null)};
actions.payBill=id=>{let x=db.bills.find(y=>y.id===id);if(!x||x.paid)return;if(confirm('Ghi chi tiêu '+money(x.amount)+'?'))return commit(()=>{db.tx.push({id:uid(),type:'out',account:x.account,amount:x.amount,date:today(),category:'Hóa đơn',note:x.name,billId:id});x.paid=true})};
const basePlan=plan;plan=function(){let events=[...db.bills.filter(x=>!x.paid).map(x=>({name:x.name,date:x.due})),...db.deposits.filter(x=>!x.closed).map(x=>({name:'Tất toán '+x.name,date:x.end})),...db.loans.filter(x=>x.amount>0).map(x=>({name:'Khoản vay '+x.name,date:x.due}))].sort((a,b)=>a.date.localeCompare(b.date));return `<div class="card"><h3>Lịch tài chính</h3>${events.filter(x=>x.date.startsWith(month)).map(x=>`<div class="row item"><small>${esc(x.date)}</small><strong>${esc(x.name)}</strong></div>`).join('')||'<p class="muted">Không có lịch tháng này</p>'}</div>${groupCard('Hóa đơn','bill',db.bills,x=>`<small>${money(x.amount)} · ${esc(x.due)} · ${x.paid?'Đã thanh toán':'Chưa thanh toán'}</small><p>${!x.paid?btn('payBill','Ghi thanh toán',x.id):''}</p>`)}${basePlan()}`};
const baseHome=home;home=function(){let ts=monthTx(),due=db.bills.filter(x=>!x.paid&&dayDiff(today(),x.due)<=7).length+db.deposits.filter(x=>!x.closed&&dayDiff(today(),x.end)<=7).length;return `<div class="row topbar"><small>PHIÊN BẢN 2.0</small>${btn('privacy',db.preferences.hide?'Hiện số dư':'Ẩn số dư')}</div>${db.preferences.widgets?`<div class="mini-grid widgets"><div class="card"><small>Chờ xử lý ≤ 7 ngày</small><h2>${due}</h2></div><div class="card"><small>Tiền gửi đang hoạt động</small><h2>${db.deposits.filter(x=>!x.closed).length}</h2></div></div>`:''}<div class="row wrap">${btn('paste','⚡ Nhập nhanh')}${btn('deposit','＋ Tiền gửi')}</div>${baseHome()}`};
function prevMonth(m){let d=new Date(+m.slice(0,4),+m.slice(5)-2,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`}
const baseStats=stats;stats=function(){let ts=monthTx(),last=db.tx.filter(x=>x.date.startsWith(prevMonth(month))),out=sum(ts,'out'),inc=sum(ts,'in'),old=sum(last,'out'),days=new Date(+month.slice(0,4),+month.slice(5),0).getDate(),elapsed=month===today().slice(0,7)?+today().slice(8):days,trackedTx=ts.filter(t=>db.accounts.some(a=>a.id===t.account&&['bank','wallet'].includes(a.kind))),forecast=month===today().slice(0,7)?financials().liquid-Math.round(sum(trackedTx,'out')/elapsed*(days-elapsed)):null;let top=cats.map(c=>[c,sum(ts.filter(t=>t.category===c),'out')]).sort((a,b)=>b[1]-a[1])[0];return baseStats()+`<div class="card"><h3>So sánh tháng trước</h3><div class="mini-grid"><div><small>Thu tháng trước</small><strong>${money(sum(last,'in'))}</strong></div><div><small>Chi tháng trước</small><strong>${money(old)}</strong></div></div><p>Chi tiêu ${old?((out-old)/old*100).toFixed(1)+'% so với tháng trước (thay đổi)':'chưa có mốc so sánh'}</p><p>${top[1]?'Chi nhiều nhất: '+esc(top[0])+' · '+money(top[1]):'Chưa đủ dữ liệu phân tích'}</p><small>So sánh tháng đang chọn với toàn bộ tháng trước.</small></div><div class="card"><h3>Dự báo số dư cuối tháng</h3><div class="big">${forecast===null?'—':money(forecast)}</div><small>Ước tính từ số dư ngân hàng và ví điện tử, trừ chi bình quân cho các ngày còn lại. Chưa tính các khoản thu tương lai hoặc tiền mặt.</small></div>`};
function chartTouch(){}
const baseSettings=settings;settings=function(){return `<div class="card"><h3>Cá nhân hóa</h3><div class="row wrap">${btn('accent','Màu chủ đề')}${btn('privacy','Ẩn / hiện số tiền')}${btn('widgets','Bật / tắt widget')}</div><p class="muted">Ẩn số tiền định dạng VND trên giao diện chính, không che mọi nội dung ghi chú hoặc biểu mẫu. Không thay thế khóa mã hóa.</p></div><div class="card"><h3>Apple Shortcuts</h3><p>Dùng phím tắt mở địa chỉ app với nội dung thông báo được mã hóa ký tự URL (không phải mã hóa bảo mật) trong fragment #import=. App yêu cầu mở khóa và xác nhận trước khi ghi.</p>${btn('shortcut','Hướng dẫn tích hợp')}</div><div class="card"><h3>Phiên bản ${VERSION}</h3>${btn('update','Kiểm tra cập nhật')} ${btn('authCheck','Kiểm tra Face ID / WebAuthn')}<p class="muted">Dùng PIN hoặc mật khẩu để mở khóa. Bản này chưa hỗ trợ mở khóa bằng Face ID.</p></div>${baseSettings()}`};
actions.accent=()=>dialog('Màu chủ đề',select('Màu','accent',opt([['mint','Xanh ngọc'],['blue','Xanh dương'],['purple','Tím'],['amber','Hổ phách']],db.preferences.accent)),v=>commit(()=>db.preferences.accent=v.accent));actions.privacy=()=>commit(()=>db.preferences.hide=!db.preferences.hide);actions.widgets=()=>commit(()=>db.preferences.widgets=!db.preferences.widgets);
function decorate(){document.body.dataset.accent=['mint','blue','purple','amber'].includes(db.preferences.accent)?db.preferences.accent:'mint';document.body.classList.toggle('private',db.preferences.hide);if(db.preferences.hide){let walker=document.createTreeWalker($('#view'),NodeFilter.SHOW_TEXT),n;while(n=walker.nextNode()){if(n.nodeValue.includes('₫'))n.nodeValue=n.nodeValue.replace(/[-+−]?\s*[\d.,]+\s*₫/g,' ••••• ₫')}}}
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[Đđ]/g,'d').toLowerCase();
function parseNotice(raw){let s=norm(raw),aliases=[['vietcombank','vcb'],['mb bank','mbbank','mb'],['tpbank','tp bank'],['zalopay','zalo pay'],['momo','mo mo']],names=['Vietcombank','MB Bank','TPBank','ZaloPay','MoMo'];let idx=aliases.findIndex(as=>as.some(a=>new RegExp('(^|[^a-z])'+a+'([^a-z]|$)').test(s))),a=db.accounts.find(x=>x.name===names[idx]);let m=s.match(/([+-])\s*([\d.,]+)\s*(?:vnd|d\b|₫)/i),fallback=s.match(/(?:so tien|giao dich|amount)\s*[:=]?\s*([\d.,]+)\s*(?:vnd|d\b|₫)/i);let amount=m?Number(m[2].replace(/[.,]/g,'')):fallback?Number(fallback[1].replace(/[.,]/g,'')):'';let rules=[['Ăn uống',/grabfood|shopeefood|an uong|ca phe|coffee|quan an/],['Di chuyển',/xang|grab|be bike|taxi|parking/],['Mua sắm',/shopee|lazada|mua sam|mua hang|tiki/],['Hóa đơn',/tien dien|tien nuoc|internet|hoa don/],['Lãi tiết kiệm',/lai tiet kiem|lai tien gui/],['Lương',/luong|salary/],['Du lịch',/hotel|khach san|booking/]];return {type:m?.[1]==='+'||(!m&&/tien vao|nhan tien|ghi co/.test(s))?'in':'out',amount,account:a?.id,category:rules.find(r=>r[1].test(s))?.[0]||'Khác',note:raw.slice(0,500)}}
function previewNotice(raw){if(!db)return;let p=parseNotice(raw);if(db.tx.some(t=>t.note===p.note)&&!confirm('Nội dung giống giao dịch đã có. Tiếp tục kiểm tra?'))return;txEdit({},p)}
actions.paste=()=>dialog('Nhập nhanh','<label>Dán nội dung thông báo<textarea name="raw" required rows="6"></textarea></label><p class="muted">Luôn kiểm tra loại giao dịch, số tiền, ví và ngày trước khi lưu.</p>',v=>setTimeout(()=>previewNotice(v.raw),0));
let pendingShortcut='';try{let h=location.hash;if(h.startsWith('#import=')){pendingShortcut=decodeURIComponent(h.slice(8)).slice(0,4000);history.replaceState(null,'',location.pathname+location.search)}}catch{}function consumeShortcut(){if(!pendingShortcut||!db)return;let raw=pendingShortcut;pendingShortcut='';previewNotice(raw)}window.addEventListener('hashchange',()=>{try{if(location.hash.startsWith('#import=')){pendingShortcut=decodeURIComponent(location.hash.slice(8)).slice(0,4000);history.replaceState(null,'',location.pathname+location.search);consumeShortcut()}}catch{}});
actions.shortcut=()=>alert('Trong Shortcuts: Nhận văn bản → URL Encode (văn bản) → Text: '+location.origin+location.pathname+'#import=[văn bản đã mã hóa URL] → Open URLs. Chỉ dùng thông báo giao dịch, không dùng OTP. Trình duyệt có thể mở kho riêng với PWA; nếu vậy dùng Sao chép và Nhập nhanh trong PWA.');
actions.authCheck=async()=>{let ok=false;try{ok=!!window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}catch{}alert(ok?'Thiết bị báo hỗ trợ xác thực nền tảng. Chưa liên kết với khóa mã hóa; tiếp tục dùng mật khẩu.':'Không xác minh được xác thực nền tảng. Tiếp tục dùng mật khẩu.')};
actions.update=async()=>{try{let r=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error();let v=await r.json();let reg=await navigator.serviceWorker?.getRegistration();await reg?.update();if(v.version!==VERSION||reg?.waiting){if(confirm('Có bản cập nhật '+v.version+'. Hãy sao lưu trước khi tải lại. Tải lại ngay?')){await queue;if(reg?.waiting){let worker=reg.waiting;await lock();worker.postMessage('ACTIVATE')}else location.reload()}}else alert('Bạn đang dùng phiên bản '+VERSION)}catch{alert('Không kiểm tra được. Hãy kết nối mạng và thử lại.')}};
// Protect linked deposit transactions from direct editing/deleting.
const baseTxEdit=txEdit;txEdit=function(t={},preset={}){if(t.id&&(t.yieldAuto||t.loanId||t.billId||t.depositId||db.deposits.some(x=>x.fundTx===t.id)))return alert('Giao dịch tự động hoặc có liên kết. Dùng Đối soát để điều chỉnh số dư.');return baseTxEdit(t,preset)};
// Version 3: financial ledgers, typed accounts, demo, dashboard. No remote dependencies.
const accountTypes=[['cash','Tiền mặt'],['bank','Ngân hàng'],['wallet','Ví điện tử'],['gold','Vàng'],['investment','Đầu tư / chứng khoán'],['other','Tài sản khác']];
const inferType=n=>/tiền mặt/i.test(n)?'cash':/momo|zalopay/i.test(n)||isShopee(n)?'wallet':/vàng/i.test(n)?'gold':/chứng khoán|đầu tư/i.test(n)?'investment':'bank';
const migrate2=migrate;
migrate=function(d){if(d.schema>3)throw Error('Kho dữ liệu từ phiên bản mới hơn');migrate2(d);for(const a of d.accounts)a.kind=a.kind||inferType(a.name);for(const l of d.loans){l.original=l.original??l.amount;l.payments=Array.isArray(l.payments)?l.payments:[];l.kind=l.kind||'Ngân hàng';l.frequency=l.frequency||'monthly';l.payDay=l.payDay||Number(l.due?.slice(8,10))||1;l.end=l.end||'';}for(const x of d.deposits){x.mode=x.mode||'end';x.paidInterest=x.paidInterest||0;x.interestPayments=Array.isArray(x.interestPayments)?x.interestPayments:[];}d.schema=3;return d};
const validate2=validate;
validate=function(d){validate2(d);const days53=new Set();const dateOK=x=>days53.has(x)||typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x&&!!days53.add(x);const int=x=>Number.isSafeInteger(x)&&x>=0;for(let a of d.accounts){let c=a.yieldConfig;if(c&&(!Zalo54.validCalendar(c.exceptions)||!dateOK(c.nextDate)||!Number.isFinite(c.rate)||c.rate<0||c.rate>100||typeof c.enabled!=='boolean'))throw Error('Thiết lập lãi suất không hợp lệ')}
for(const k of ['accounts','tx','deposits','loans','assets','bills','budgets','goals','debts','recurring']){if(new Set(d[k].map(x=>x.id)).size!==d[k].length)throw Error('Trùng mã '+k)}for(const t of d.tx)if(t.match541!==undefined){
 const m=t.match541;
 if(!t.reconciled||!m||!['adjustIn','adjustOut'].includes(t.type)||!Number.isSafeInteger(m.before)||!Number.isSafeInteger(m.actual)||
    !Number.isSafeInteger(m.instant)||!['wallet','sync'].includes(m.source)||m.actual-m.before!==(t.type==='adjustIn'?t.amount:-t.amount))
   throw Error('Bút toán đối soát không hợp lệ')
}
for(const t of d.tx)if(!dateOK(t.date)||t.type==='transfer'&&t.to===t.account)throw Error('Ngày hoặc ví giao dịch không hợp lệ');for(const a of d.accounts)if(!accountTypes.some(x=>x[0]===a.kind))throw Error('Loại tài khoản không hợp lệ');for(const l of d.loans){if(!int(l.amount)||!int(l.original)||l.amount>l.original||!dateOK(l.due)||!Array.isArray(l.payments)||!l.payments.every(p=>int(p.principal)&&int(p.interest)&&dateOK(p.date)))throw Error('Khoản vay không hợp lệ')}for(const x of d.deposits){if(!int(x.principal)||!int(x.paidInterest)||!dateOK(x.start)||!dateOK(x.end)||x.end<=x.start||!['end','periodic'].includes(x.mode))throw Error('Tiền gửi không hợp lệ')}for(const x of d.goals)if(!int(x.saved)||!int(x.target)||x.target===0)throw Error('Mục tiêu không hợp lệ');for(const x of d.budgets)if(!int(x.limit)||x.limit===0)throw Error('Ngân sách không hợp lệ');};
const totalBy=(a,f)=>a.reduce((s,x)=>s+f(x),0);
function financials(d=db){let liquid=0,accountAssets=0,overdraft=0;for(const a of d.accounts){if(isCash(a))continue;let b=balanceFor(d,a);if(b<0)overdraft-=b;else accountAssets+=b;if(['bank','wallet'].includes(a.kind))liquid+=b}let deposits=totalBy(d.deposits.filter(x=>!x.closed),x=>x.principal),other=totalBy(d.assets,x=>x.amount),receivable=totalBy(d.debts.filter(x=>x.kind==='Người khác nợ tôi'),x=>x.amount),payable=totalBy(d.debts.filter(x=>x.kind==='Tôi nợ'),x=>x.amount),loans=totalBy(d.loans,x=>x.amount),assets=accountAssets+deposits+other+receivable-overdraft,debt=payable+loans;return {liquid,accountAssets,overdraft,deposits,other,receivable,payable,loans,assets,debt,net:assets-debt}};
function dateShift(n,base=today()){let d=new Date(base+'T12:00:00');d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function nextDue(date,day){let y=+date.slice(0,4),m=+date.slice(5,7),d=new Date(y,m,1),max=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(Math.min(day,max)).padStart(2,'0')}`}
function seedDemo(){let a=db.accounts;[18500000,7200000,4500000,350000,650000,1200000].forEach((n,i)=>a[i].opening=n);let now=today(),mon=now.slice(0,7),prev=prevMonth(mon);let tx=(type,amount,category,note,i,date)=>({id:uid(),type,amount,category,note,account:a[i].id,date,time:'09:30',tags:'mẫu'});db.tx.push(tx('in',12500000,'Lương','Lương tháng',0,mon+'-01'),tx('out',850000,'Ăn uống','Đi siêu thị',0,now),tx('out',70000,'Di chuyển','Đổ xăng',1,now),tx('out',350000,'Mua sắm','Mua đồ dùng',4,now),tx('out',250000,'Ăn uống','Ăn tối',3,now),tx('in',12000000,'Lương','Lương tháng trước',0,prev+'-01'),tx('out',2600000,'Ăn uống','Chi ăn uống',0,prev+'-15'));db.deposits.push({id:uid(),name:'Tiết kiệm 6 tháng',bank:'Vietcombank',principal:30000000,rate:5.5,start:dateShift(-170),end:dateShift(12),mode:'end',paidInterest:0,interestPayments:[],closed:false});db.loans.push({id:uid(),name:'Trả góp xe',kind:'Trả góp',amount:8000000,original:12000000,rate:8,due:dateShift(5),payDay:+dateShift(5).slice(8),frequency:'monthly',end:dateShift(180),payments:[]});db.assets.push({id:uid(),name:'Vàng tích lũy',amount:12000000,note:'Giá trị ước tính'});db.bills.push({id:uid(),name:'Internet',amount:220000,due:dateShift(3),account:a[0].id,paid:false});db.budgets.push({id:uid(),month:mon,category:'Ăn uống',limit:2500000},{id:uid(),month:mon,category:'Di chuyển',limit:600000});db.goals.push({id:uid(),name:'Quỹ dự phòng',target:30000000,saved:12000000},{id:uid(),name:'Du lịch Đà Lạt',target:6000000,saved:2500000});db.recurring.push({id:uid(),name:'Điện thoại',type:'out',account:a[0].id,category:'Hóa đơn',amount:100000,day:20});const sampleId=uid();
db.deposits.push({id:sampleId,name:'Sổ nhận lãi tháng',bank:'MB Bank',principal:12000000,rate:5,start:dateShift(-100),end:dateShift(80),mode:'periodic',paidInterest:0,interestPayments:[],closed:false});
const sample=db.deposits[db.deposits.length-1];
for(const days of [70,40,10]){
  const date=dateShift(-days),t=tx('in',50000,'Lãi tiết kiệm','Lãi định kỳ · '+sample.name,1,date);
  t.depositId=sample.id;db.tx.push(t);sample.paidInterest+=t.amount;sample.interestPayments.push({amount:t.amount,date,account:t.account,txId:t.id})
}
a[3].yieldConfig.nextDate=dateShift(-14);accrueYield(db,now);db.demo=true;}
const resetForm=(demo)=>dialog(demo?'Tạo dữ liệu mẫu':'Xóa toàn bộ dữ liệu',`<p>Thao tác thay thế toàn bộ dữ liệu hiện tại. ${window.FinCloud?.warning()||''} Bản cũ được lưu dự phòng mã hóa; xuất bản sao ra Tệp trước nếu muốn giữ lâu dài.</p>${field('Nhập XOA để xác nhận','confirm')}`,v=>{if(v.confirm!=='XOA')throw Error('Nhập đúng XOA');return commit(()=>{let mode=db.loginMode;db=defaults();migrate(db);db.loginMode=mode;if(demo)seedDemo();month=today().slice(0,7);page='home'})});actions.reset=()=>resetForm(false);actions.demo=()=>resetForm(true);
const sectionTitle=(sub,title)=>`<div class="eyebrow">${sub}</div><h2 class="page-title">${title}</h2>`;
const mini=(label,v,cl='')=>`<div class="metric"><small>${label}</small><strong class="${cl}">${money(v)}</strong></div>`;
function upcoming(){return [...db.bills.filter(x=>!x.paid).map(x=>({name:x.name,date:x.due,act:'bill',id:x.id,amount:x.amount,kind:'Hóa đơn'})),...db.deposits.filter(x=>!x.closed).map(x=>({name:x.name,date:x.end,act:'deposit',id:x.id,amount:x.principal,kind:'Tiền gửi'})),...db.loans.filter(x=>x.amount>0).map(x=>({name:x.name,date:x.due,act:'loan',id:x.id,amount:x.amount,kind:'Khoản vay'}))].sort((a,b)=>a.date.localeCompare(b.date))}
function dueRows(es){return es.map(x=>{let n=dayDiff(today(),x.date);return `<div class="row item"><div><strong>${esc(x.name)}</strong><br><small>${esc(x.kind)} · ${esc(x.date)}</small></div><div class="end"><span class="${n<0?'neg':n<=7?'warn':'muted'}">${n<0?'Quá hạn '+(-n)+' ngày':n===0?'Hôm nay':'Còn '+n+' ngày'}</span><br>${btn(x.act,'Chi tiết',x.id)}</div></div>`}).join('')||'<p class="muted">Không có khoản cần xử lý.</p>'}
const palette=['#6ce1b1','#809cff','#e3b778','#b4a0f4'];
function allocation(f){f={...f,assets:f.assets+f.overdraft};let v=[['Tài khoản',f.accountAssets],['Tiền gửi',f.deposits],['Tài sản khác',f.other],['Phải thu',f.receivable]],at=0,segments=v.map(([n,x],i)=>{let start=at;at+=f.assets?x/f.assets*100:0;return `${palette[i]} ${start}% ${at}%`});return `<div class="allocation"><div class="donut" style="background:${f.assets?'conic-gradient('+segments.join(',')+')':'var(--line)'}"><div><small>Tài sản dương</small><strong>${money(f.assets)}</strong></div></div><div>${v.map(([n,x],i)=>`<div class="legend"><i style="background:${palette[i]}"></i><span>${n}</span><strong>${f.assets?Math.round(x/f.assets*100):0}%</strong></div>`).join('')}</div></div>`}
function monthControl(){
  const parts=month.split('-');
  return '<span class="month-pick"><span aria-hidden="true">'+glyph('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/>')+esc(parts[1]+'/'+parts[0])+'</span><input aria-label="Chọn tháng" id="month" value="'+esc(month)+'" type="month"></span>'
}
const dateVN=value=>String(value||'').split('-').reverse().join('/');
function savingDetails(x,c,n){
  const closed=x.closed, done=Math.max(0,Math.min(c.days,dayDiff(x.start,closed?x.closedDate:today())));
  const state=closed?'Đã tất toán':n<0?'Quá hạn '+(-n)+' ngày':n===0?'Đáo hạn hôm nay':'Còn '+n+' ngày';
  const progress=closed?100:Math.min(100,(100*done/Math.max(c.days,1)));
  return '<div class="saving-info"><div class="saving-head"><strong>'+esc(x.bank)+'</strong><span class="maturity '+(closed?'closed':n<=7?'soon':'')+'">'+state+'</span></div>'+
    '<div class="saving-dates"><div><small>Ngày gửi</small><time>'+esc(dateVN(x.start))+'</time></div><div><small>Đáo hạn</small><time>'+esc(dateVN(x.end))+'</time></div></div>'+
    '<div class="saving-line" aria-hidden="true"><i style="width:'+progress+'%"></i></div>'+
    '<div class="saving-terms"><span>Kỳ hạn '+c.days+' ngày</span><span>'+(closed?'Đã kết thúc':done+' / '+c.days+' ngày')+'</span></div>'+
    (closed?'<small class="settled-on">Đã nhận ngày '+esc(dateVN(x.closedDate))+'</small>':'')+'</div>'
}
const isCash=a=>a?.kind==='cash';
const tracked=a=>!isCash(a);
function cashInfo(a){
  return '<small class="cash-hint">'+esc(a.name)+' · Chỉ ghi chi tiêu. Không theo dõi số dư.</small>'
}

function accountList(){return db.accounts.filter(tracked).map(a=>{const amount=balance(a);let name=a.name.toLowerCase().replace(/[^a-z]/g,''),brand=isShopee(a.name)?'spp':({vietcombank:'vcb',vcb:'vcb',mbbank:'mb',mb:'mb',tpbank:'tpb',tpb:'tpb',zalopay:'zlp',momo:'momo'})[name],fallback=({vcb:'VCB',mb:'MB',tpb:'TP',zlp:'ZP',momo:'MM',spp:'S Pay'})[brand]||a.name.slice(0,2).toUpperCase();return `<div class="account-row item"><div class="account-icon" data-kind="${esc(a.kind)}" data-brand="${brand||''}"><span>${esc(fallback)}</span>${brand?`<img class="bank-logo" src="./logo-${brand}.png" alt="" hidden>`:''}</div><div class="account-name"><strong>${esc(a.name)}</strong><small>${esc(accountTypes.find(x=>x[0]===a.kind)?.[1]||'Tài khoản')}</small></div><div class="account-value"><strong class="${amount<0?'neg':''}">${money(amount)}</strong></div><button class="account-edit" data-act="editAccount" data-id="${esc(a.id)}" aria-label="Sửa ${esc(a.name)}">${glyph('<path d="m14 5 5 5M4 20l4-1 12-12-4-4L4 15z"/>')}</button></div>`}).join('')}
home=function(){
 const f=financials(),ts=monthTx(),inc=sum(ts,'in'),out=sum(ts,'out');
 // Render in reading order. The insight and wallet rail are present from the first layout.
 return `${ledgerAlert()}${db.demo?'<div class="demo-banner">DỮ LIỆU MẪU · Không phải số dư thật '+btn('reset','Xóa mẫu')+'</div>':''}
 <h2 class="sr-only">Tổng quan</h2>
 ${cashCard(f)}${window.FinUI?.pulse51?.()||''}
 <section class="wallet51" aria-labelledby="walletTitle531">
   <div class="row"><h3 id="walletTitle531">Tài khoản & ví</h3>${btn('addAccount','＋ Thêm')}</div>
   <div class="rail51">${accountList()}</div>
 </section>
 <section class="card recent50" aria-labelledby="recentTitle531">
   <div class="row"><h3 id="recentTitle531">Gần đây</h3><button data-page="tx" class="text50">Xem tất cả</button></div>
   ${txRows(recentTransactions())}
 </section>
 <div class="row flow-title"><h3>Dòng tiền</h3>${monthControl()}</div>
 ${flowTiles(inc,out)}${interestStrip()}${window.Fin43?.notifications()||''}${budgetHome()}
 ${db.preferences.widgets?`<section class="card"><h3>Biến động thu chi</h3><canvas id="chart" width="600" height="180"></canvas></section><section class="card"><h3>Phân bổ tài sản</h3>${allocation(f)}</section><section class="card"><h3>Mục tiêu tài chính</h3>${db.goals.map(x=>`<div class="item"><div class="row"><strong>${esc(x.name)}</strong><small>${Math.round(x.saved/x.target*100)}%</small></div><div class="bar"><i style="width:${Math.min(100,x.saved/x.target*100)}%"></i></div><small>${money(x.saved)} / ${money(x.target)}</small></div>`).join('')||'<small>Chưa có mục tiêu</small>'}</section>`:''}`
};
let txFilter={q:'',category:'',account:'',type:''};
transactions=function(){return `${sectionTitle('SỔ GIAO DỊCH','Thu & chi')}<button class="entryNew51 primary" data-act="addTx">Ghi giao dịch</button><div class="search50"><input type="search" aria-label="Tìm giao dịch" id="search" placeholder="Tìm giao dịch, thẻ, ví" value="${esc(txFilter.q)}"><button data-act="paste">Nhập nhanh</button></div><div class="card filters"><div class="cols"><label>Tháng${monthControl()}</label><label>Loại<select id="filterType">${opt([['','Tất cả'],['in','Thu'],['out','Chi'],['transfer','Chuyển khoản'],['adjustIn','Điều chỉnh tăng'],['adjustOut','Điều chỉnh giảm']],txFilter.type)}</select></label><label>Danh mục<select id="filterCategory">${opt([['','Tất cả'],...listCategories().map(c=>[c,c])],txFilter.category)}</select></label><label>Tài khoản<select id="filterAccount">${opt([['','Tất cả'],...db.accounts.map(a=>[a.id,a.name])],txFilter.account)}</select></label></div></div><div id="filterSummary" class="muted"></div><div class="card" id="txlist"></div>`};
// Only the transaction screens omit earned interest. All reporting, balances,
// exports and backups still use the complete ledger.
function transactionEntries(rows){
  return rows.filter(t=>!earningSource(t))
}
function recentTransactions(){
  return sorted(transactionEntries(db.tx)).slice(0,5)
}
function listCategories(){
  // Keep the category selectable if a non-income record uses the same label.
  const used=new Set(transactionEntries(db.tx).map(t=>t.category));
  return cats.filter(category=>used.has(category)||!earningSource({type:'in',category}))
}
function matchingTransactions(rows,f){
  const query=norm(f.q).trim();
  return transactionEntries(rows).filter(t=>{
    if(f.category&&t.category!==f.category)return false;
    if(f.type&&t.type!==f.type)return false;
    if(f.account&&t.account!==f.account&&!(t.type==='transfer'&&t.to===f.account))return false;
    if(!query)return true;
    const destination=t.type==='transfer'?account(t.to):'';
    return norm([t.note,t.tags,t.category,account(t.account),destination].join(' ')).includes(query)
  })
}
function filterTx(){
  if(!$('#txlist')||!db)return;
  txFilter={q:$('#search').value,category:$('#filterCategory').value,account:$('#filterAccount').value,type:$('#filterType').value};
  const ts=matchingTransactions(monthTx(),txFilter);
  $('#txlist').innerHTML=txRows(ts);
  $('#filterSummary').textContent=ts.length+' giao dịch · Thu '+money(sum(ts,'in'))+' · Chi '+money(sum(ts,'out'));
  decorate()
}
document.addEventListener('change',e=>{if(['filterType','filterCategory','filterAccount'].includes(e.target.id))filterTx()});
accountEdit=function(a={}){dialog('Tài khoản',field('Tên','name',a.name)+select('Loại tài sản','kind',opt(accountTypes.filter(([k])=>k!=='cash'),a.kind||'bank'))+moneyField('Số dư / giá trị ban đầu (VND)','opening',a.opening||0,-9000000000000)+'<small>Vàng/đầu tư được định giá thủ công bằng VNĐ, không lấy giá trực tuyến.</small>',v=>{if(db.accounts.some(x=>x.id!==a.id&&(x.name.trim()===v.name.trim()||isShopee(x.name)&&isShopee(v.name))))throw Error('Tên tài khoản đã tồn tại');const next={...a,...v,id:a.id||uid(),opening:+v.opening};if(!a.id&&isShopee(next.name))next.kind='wallet';if(isZalo(next)&&!next.yieldConfig)next.yieldConfig=yieldConfig(next);return upsert('accounts',next)},a.id?()=>{if(db.accounts.filter(tracked).length<2||db.tx.some(t=>t.account===a.id||t.to===a.id)||db.recurring.some(t=>t.account===a.id)||db.deposits.some(t=>t.account===a.id)||db.bills.some(t=>t.account===a.id))throw Error('Tài khoản đang được sử dụng');return remove('accounts',a.id)}:null)};
// Savings: interest paid periodically is never added to principal twice.
const calc2=depositCalc;depositCalc=function(x){let c=calc2(x);return {...c,remaining:Math.max(0,c.interest-(x.paidInterest||0)),total:x.principal+Math.max(0,c.interest-(x.paidInterest||0))}};
actions.deposit=id=>{let x=db.deposits.find(t=>t.id===id)||{};if(x.closed)return alert('Sổ đã tất toán; không sửa lịch sử.');dialog('Tiền gửi / hũ tiết kiệm',field('Tên sổ','name',x.name||'')+bankFields(x.bank)+num('Tiền gốc (VND)','principal',x.principal||'',1)+field('Lãi suất năm (%)','rate',x.rate??5,'number','min="0" max="100" step="0.01"')+select('Cách nhận lãi','mode',opt([['end','Cuối kỳ'],['periodic','Định kỳ (ghi nhận khi thực nhận)']],x.mode||'end'))+field('Ngày gửi','start',x.start||today(),'date')+field('Ngày đáo hạn','end',x.end||dateShift(180),'date')+(!id?select('Nguồn gốc','fund',opt([['existing','Sổ đã có, không trừ ví'],['new','Gửi mới từ ví']]))+select('Ví nguồn','account',accounts()):'')+'<p id="depositPreview" class="muted"></p>',v=>{v.bank=resolveBank(v);delete v.bankCustom;let p=+v.principal,r=+v.rate;if(v.end<=v.start||v.start>today()||!Number.isSafeInteger(p)||p<=0||r<0||r>100)throw Error('Kiểm tra gốc, lãi suất và ngày gửi');if((x.fundTx||x.paidInterest)&&(p!==x.principal||v.start!==x.start))throw Error('Không sửa gốc hoặc ngày khi đã có giao dịch liên kết');if(x.paidInterest&&v.mode!=='periodic')throw Error('Đã nhận lãi định kỳ');return commit(()=>{let item={...x,...v,id:id||uid(),principal:p,rate:r,paidInterest:x.paidInterest||0,interestPayments:x.interestPayments||[]};if(!id&&v.fund==='new'){let a=db.accounts.find(a=>a.id===v.account);if(balance(a)<p)throw Error('Ví không đủ tiền');item.fundTx=uid();db.tx.push({id:item.fundTx,type:'adjustOut',account:a.id,amount:p,date:v.start,category:'Khác',note:'Gửi tiết kiệm: '+v.name,depositId:item.id})}let i=db.deposits.findIndex(t=>t.id===id);if(i<0)db.deposits.push(item);else db.deposits[i]=item})},id&&!x.fundTx&&!x.paidInterest?()=>remove('deposits',id):null);let update=()=>{let v=formValues($('#editor'),false),c=depositCalc({...v,principal:+v.principal,rate:+v.rate,paidInterest:x.paidInterest||0});$('#depositPreview').textContent=Number.isFinite(c.total)&&v.end>v.start?c.days+' ngày · Lãi cả kỳ '+money(c.interest)+' · Còn nhận khi tất toán '+money(c.total):'Chọn ngày hợp lệ'};setupBankFields();$('#editor').addEventListener('input',update);update()};
actions.interest=id=>{let x=db.deposits.find(t=>t.id===id);if(!x||x.closed||x.mode!=='periodic')return;dialog('Nhận lãi định kỳ',select('Ví nhận','account',accounts())+num('Lãi thực nhận','amount','',1)+field('Ngày nhận','date',today(),'date'),v=>commit(()=>{const x=db.deposits.find(t=>t.id===id);if(!x||x.closed||x.mode!=='periodic'||v.date<x.start||v.date>today())throw Error('Ngày nhận không hợp lệ');let a=+v.amount,tid=uid();db.tx.push({id:tid,type:'in',account:v.account,amount:a,date:v.date,category:'Lãi tiết kiệm',note:'Lãi định kỳ: '+x.name,depositId:id});x.paidInterest+=a;x.interestPayments.push({amount:a,date:v.date,account:v.account,txId:tid})}))};
actions.settle=id=>{let x=db.deposits.find(t=>t.id===id);if(!x||x.closed)return;if(linkIssues({...db,deposits:[x],loans:[]}).length)return alert('Sổ đã có giao dịch chưa khớp. Kiểm tra lịch sử trước khi tất toán, tránh cộng trùng.');let early=today()<x.end;dialog('Tất toán tiền gửi',`<p>${early?'Trước hạn: mặc định chỉ hoàn gốc; nhập số thực nhận theo ngân hàng.':'Đến hạn: giá trị dự kiến chưa nhận lãi trước đó.'}</p>`+select('Ví nhận','account',accounts())+num('Tổng số tiền thực nhận lần này','actual',early?x.principal:depositCalc(x).total,0)+field('Ngày thực nhận','date',today(),'date'),v=>commit(()=>{const x=db.deposits.find(t=>t.id===id);if(!x||x.closed||v.date<x.start||v.date>today()||x.interestPayments.some(p=>v.date<p.date))throw Error('Ngày tất toán không hợp lệ');if(+v.actual<x.principal&&!confirm('Số thực nhận thấp hơn gốc. Phần thiếu sẽ giảm tài sản. Tiếp tục?'))throw Error('Đã hủy thao tác');let a=+v.actual,principal=Math.min(a,x.principal);if(principal)db.tx.push({id:uid(),type:'adjustIn',account:v.account,amount:principal,date:v.date,category:'Khác',note:'Hoàn gốc: '+x.name,depositId:id});if(a>principal)db.tx.push({id:uid(),type:'in',account:v.account,amount:a-principal,date:v.date,category:'Lãi tiết kiệm',note:'Lãi tiết kiệm: '+x.name,depositId:id});x.closed=true;x.actual=a;x.closedDate=v.date;x.settleAccount=v.account}))};
// Loans: principal changes liability, only interest is expense. Dates advance explicitly.
actions.loan=id=>{let x=db.loans.find(l=>l.id===id)||{};dialog('Khoản vay / nợ',field('Tên','name',x.name||'')+select('Loại','kind',opt(['Ngân hàng','Thẻ tín dụng','Bạn bè','Trả góp','Khác'].map(n=>[n,n]),x.kind||'Ngân hàng'))+num('Gốc ban đầu','original',x.original||'',1)+num('Dư nợ gốc hiện tại','amount',x.amount??'',0)+field('Lãi suất năm (%)','rate',x.rate??0,'number','min="0" max="100" step="0.01"')+num('Gốc dự kiến mỗi kỳ (0 nếu chưa rõ)','installment',x.installment||0)+field('Ngày thanh toán tiếp theo','due',x.due||today(),'date')+select('Chu kỳ','frequency',opt([['monthly','Hàng tháng'],['once','Một lần']],x.frequency||'monthly'))+field('Ngày trả hàng tháng (1–31)','payDay',x.payDay||1,'number','min="1" max="31"')+field('Ngày kết thúc (nếu có)','end',x.end||'','date').replace(' required','')+(!id?select('Ghi nhận khoản vay','fund',opt([['existing','Nợ đã có / không cộng ví'],['new','Vay mới, cộng dư nợ vào ví']]))+select('Ví nhận','account',accounts()):'')+'<small>Chỉ ghi khoản vay một lần, tránh trùng với mục công nợ. Lãi thực tế do bạn xác nhận khi trả.</small>',v=>{let a=+v.amount,o=+v.original;if(a>o||a<0||o<=0||v.end&&v.end<v.due)throw Error('Kiểm tra số gốc, dư nợ và ngày');if((x.payments?.length||x.fundTx)&&(a!==x.amount||o!==x.original))throw Error('Đã có lịch sử trả nợ; không sửa số gốc/dư nợ trực tiếp');return commit(()=>{let item={...x,...v,id:id||uid(),amount:a,original:o,installment:+v.installment,rate:+v.rate,payDay:+v.payDay,payments:x.payments||[]};if(!id&&v.fund==='new'&&a){let tid=uid();item.fundTx=tid;db.tx.push({id:tid,type:'adjustIn',account:v.account,amount:a,date:today(),category:'Khác',note:'Nhận tiền vay: '+v.name,loanId:item.id})}let i=db.loans.findIndex(l=>l.id===id);if(i<0)db.loans.push(item);else db.loans[i]=item})},id&&!x.payments?.length&&!x.fundTx?()=>remove('loans',id):null)};
actions.payLoan=id=>{let x=db.loans.find(l=>l.id===id);if(!x||!x.amount)return;dialog('Ghi nhận trả nợ',select('Ví trả','account',accounts())+num('Tiền gốc trả','principal',Math.min(x.amount,1000000))+num('Lãi/phí thực trả','interest',Math.round(x.amount*x.rate/1200))+field('Ngày trả','date',today(),'date')+select('Kỳ đến hạn','advance',opt([['yes','Đã hoàn thành kỳ này, chuyển kỳ sau'],['no','Trả một phần, giữ nguyên hạn']]))+'<small>Lãi gợi ý = dư nợ × lãi suất năm / 12, sửa theo số thực tế.</small>',v=>commit(()=>{const x=db.loans.find(l=>l.id===id);let p=+v.principal,i=+v.interest;if(!x||!x.amount||p>x.amount||p+i<=0||v.date>today())throw Error('Kiểm tra gốc, lãi và ngày');let a=db.accounts.find(a=>a.id===v.account);if(balance(a)<p+i)throw Error('Ví không đủ số dư');let ids=[];for(let [n,type,note,cat] of [[p,'adjustOut','Trả gốc: ','Khác'],[i,'out','Lãi/phí vay: ','Lãi vay']])if(n){let tid=uid();ids.push(tid);db.tx.push({id:tid,type,account:a.id,amount:n,date:v.date,category:cat,note:note+x.name,loanId:id})}x.amount-=p;x.payments.push({id:uid(),principal:p,interest:i,date:v.date,account:a.id,txIds:ids});if(x.amount>0&&v.advance==='yes'&&x.frequency==='monthly'){let due=nextDue(x.due,x.payDay);x.due=x.end&&due>x.end?x.end:due}}))};
actions.loanHistory=id=>{let x=db.loans.find(l=>l.id===id);if(!x)return;let m=$('#modal');m.innerHTML=`<div class="row"><h2>Lịch sử trả nợ</h2><button id="close">×</button></div><p>${esc(x.name)}</p>${x.payments.map(p=>`<div class="item"><strong>${esc(p.date)}</strong><br><small>Gốc ${money(p.principal)} · Lãi/phí ${money(p.interest)} · ${esc(account(p.account))}</small></div>`).join('')||'<p>Chưa ghi nhận.</p>'}`;m.showModal();$('#close').onclick=()=>m.close()};
for(const c of ['Lãi tiết kiệm','Lãi vay','Lãi khác'])if(!cats.includes(c))cats.push(c);
wealth=function(){let f=financials();return `${sectionTitle('BẢNG CÂN ĐỐI','Ví &amp; Tài sản')}${cashCard(f,true)}${interestStrip()}<section class="card"><div class="row"><h3>Ví & tài khoản</h3>${btn('addAccount','＋ Thêm')}</div>${accountList()}</section>${yieldPanel()}${groupCard('Tiền gửi tiết kiệm','deposit',db.deposits,x=>{let c=depositCalc(x),n=dayDiff(today(),x.end);return `<div class="mini-grid">${mini('Tiền gốc',x.principal)}<div><small>Lãi suất năm</small><strong>${Number(x.rate).toLocaleString('vi-VN')}%</strong></div>${mini('Lãi cả kỳ dự kiến',c.interest,'pos')}${x.mode==='periodic'?mini('Lãi định kỳ đã nhận',x.paidInterest||0):'<div><small>Hình thức</small><strong>Cuối kỳ</strong></div>'}</div>${x.mode==='periodic'?`<p class="muted">Lãi tháng tham khảo: ${money(Math.round(x.principal*x.rate/1200))} (ước tính 1/12 năm).</p>`:''}<div class="inset"><small>${x.closed?'Thực nhận lần tất toán':'Còn nhận lúc đáo hạn (dự kiến)'}</small><h3 class="pos">${money(x.closed?x.actual:c.total)}</h3></div>${savingDetails(x,c,n)}<div class="row wrap actions">${!x.closed?btn('settle','Tất toán',x.id)+(x.mode==='periodic'?btn('interest','Nhận lãi',x.id):''):''}</div>`})}${groupCard('Tài sản riêng','asset',db.assets,x=>`<small>${money(x.amount)} · ${esc(x.note)}</small>`)}${groupCard('Khoản vay & trả nợ','loan',db.loans,x=>{let pct=x.original?Math.max(0,Math.min(100,(x.original-x.amount)/x.original*100)):0;return `<div class="mini-grid">${mini('Dư nợ gốc',x.amount)}${mini('Gốc ban đầu',x.original)}</div><small>${esc(x.kind)} · ${x.rate}%/năm · ${x.amount?'Hạn '+esc(x.due):'Đã trả hết'}</small><div class="bar"><i style="width:${pct}%"></i></div><small>Đã trả ${pct.toFixed(0)}% · ${x.payments.length} lần ghi nhận${x.end?' · Kết thúc '+esc(x.end):''}</small><div class="row wrap actions">${x.amount?btn('payLoan','Trả nợ',x.id):''}${btn('loanHistory','Lịch sử',x.id)}</div>`})}<p class="muted">Tiền mặt chỉ dùng để ghi giao dịch và được loại khỏi tài sản. Công nợ ở Ngân sách được tính vào tài sản ròng. Mục tiêu chỉ theo dõi, không cộng trùng tài sản. Giá trị đầu tư nhập tay.</p>`};
const plan3base=plan;plan=function(){return `${budgetPanel()}${window.Fin43?.notifications()||""}`+plan3base().replace('Mục tiêu và công nợ là sổ theo dõi riêng; không tự thay đổi số dư ví. Giao dịch định kỳ cần xác nhận.','Mục tiêu không cộng vào tài sản. Công nợ có tính vào tài sản ròng nhưng không tự thay đổi ví. Tự ghi chỉ áp dụng cho lịch bạn đã bật.')};
const settings3base=settings;settings=function(){return settings3base()+`<section class="card"><h3>Dữ liệu thử nghiệm</h3><p class="muted">Tạo mẫu hoặc xóa dữ liệu đang dùng sau khi sao lưu. Bản dự phòng vẫn giữ kho trước đó; dọn riêng nếu muốn xóa chúng.</p><div class="row wrap">${btn('demo','Tạo dữ liệu mẫu')}${btn('reset','Reset toàn bộ')}</div></section>`};
// CSV includes tags/time; accept old CSV format. Full linked history belongs in encrypted JSON.
actions.csv=()=>{if(!confirm('CSV là bản giao dịch không mã hóa, không gồm sổ tiết kiệm và lịch trả nợ. Tiếp tục?'))return;download('FinLam-'+today()+'.csv','\ufeff'+[['date','type','account','to','amount','category','note','id','time','tags'],...db.tx.map(t=>[t.date,t.type,account(t.account),t.type==='transfer'?account(t.to):'',t.amount,t.category,t.note,t.id,t.time,t.tags])].map(r=>r.map(csvCell).join(',')).join('\n'),'text/csv;charset=utf-8')};
actions.import=()=>pick('.csv',s=>{let rows=parseCSV(s.replace(/^\ufeff/,'')),head=rows.shift()?.join(',');if(!['date,type,account,to,amount,category,note,id','date,type,account,to,amount,category,note,id,time,tags'].includes(head))throw Error('Chỉ hỗ trợ CSV FinLâm');let pending=[];for(let [date,type,a,b,amount,category,note,id,time='',tags=''] of rows){if(db.tx.some(t=>t.id===id)||pending.some(t=>t.id===id))continue;let ac=db.accounts.find(x=>x.name===a),to=db.accounts.find(x=>x.name===b);if(!ac||type==='transfer'&&!to)throw Error('Kiểm tra tên ví');const item={date,type,account:ac.id,to:to?.id||'',amount:+amount,category,note,id:id||uid(),time,tags};if(date>today())throw Error('Không nhập giao dịch trong tương lai');if(!id&&[...db.tx,...pending].some(t=>sameSmartEntry(t,item)&&t.time===item.time))continue;pending.push(item)}if(confirm('Nhập '+pending.length+' giao dịch? Không khôi phục liên kết sổ tiền gửi/khoản vay từ CSV.'))return commit(()=>db.tx.push(...pending))});
// Use the same origin/store and authenticated envelope. Keep privacy display after search.
const lock2=lock;lock=async function(){txFilter={q:'',category:'',account:'',type:''};await lock2()};$('#lockBtn').onclick=lock;
// On another tab writing a vault, force a fresh unlock rather than silently overwrite.



// Fin Lâm 3.2 — resilience, privacy, and offline Vietnamese entry.
const LOCK_OPTIONS=[30,60,120,300,600,900];
const migrate31=migrate;
migrate=function(d){migrate31(d);d.preferences.lockSeconds=LOCK_OPTIONS.includes(d.preferences.lockSeconds)?d.preferences.lockSeconds:120;d.preferences.backgroundSeconds=[0,15,30,60,120].includes(d.preferences.backgroundSeconds)?d.preferences.backgroundSeconds:30;return d};
const lockSeconds=()=>db?.preferences?.lockSeconds||120;
function updateStatus(){const n=$('#netStatus'),s=$('#saveStatus'),t=$('#saveTime');if(!n||!s||!t)return;let online=navigator.onLine!==false;n.textContent=online?'Online':'Offline';n.dataset.online=String(online);s.dataset.state=saveState;s.textContent=saveState==='saving'?'Đang lưu…':saveState==='error'?'Chưa lưu · có lỗi':db?.savedAt?'Đã lưu an toàn':'Kho đã mở';s.title=saveError||'Dữ liệu được ghi vào kho mã hóa cục bộ';const at=db?.savedAt?new Date(db.savedAt):null;
t.hidden=saveState!=='error';t.textContent=saveState==='error'?saveError:at?(at.toDateString()===new Date().toDateString()?at.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}):at.toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'})):'';
if($('#saved43')&&at)$('#saved43').textContent='Lần lưu gần nhất · '+at.toLocaleString('vi-VN');t.title=at?'Lần lưu gần nhất '+at.toLocaleString('vi-VN'):'Chưa có lần lưu mới';$('#saveStatus').setAttribute('aria-label',s.textContent+(saveError?' '+saveError:''))}
window.addEventListener('online',updateStatus);window.addEventListener('offline',updateStatus);
function coverPrivacy(){hiddenAt=hiddenAt||Date.now();document.body.classList.add('screen-covered');if(db&&db.preferences.backgroundSeconds===0)lock()}
function resumePrivacy(){if(document.hidden)return;let elapsed=hiddenAt?Date.now()-hiddenAt:0;hiddenAt=0;if(db&&(elapsed>=(db.preferences.backgroundSeconds??30)*1000&&elapsed>0||Date.now()-lastActivity>=lockSeconds()*1000&&lastActivity>0)){lock()}document.body.classList.remove('screen-covered')}
document.addEventListener('visibilitychange',()=>document.hidden?coverPrivacy():resumePrivacy());window.addEventListener('pagehide',coverPrivacy);window.addEventListener('pageshow',resumePrivacy);window.addEventListener('blur',coverPrivacy);window.addEventListener('focus',resumePrivacy);
const lock31=lock;lock=async function(){lastActivity=0;await lock31();updateStatus()};$('#lockBtn').onclick=lock;
// Eyes toggle the same privacy preference, adjacent to balances. No values hidden only by CSS.
function eyeButton(){let hidden=db.preferences.hide;return `<button type="button" class="eye-button" data-act="privacy" aria-label="${hidden?'Hiện số dư':'Ẩn số dư'}" aria-pressed="${hidden}">${glyph(hidden?'<path d="M3 3l18 18M10.5 10.5a2 2 0 0 0 3 3M9.5 5.4A11 11 0 0 1 12 5c5 0 8.5 4 10 7a15 15 0 0 1-3 3.8M6 6.8A15 15 0 0 0 2 12c1.5 3 5 7 10 7 1.3 0 2.5-.3 3.6-.7"/>':'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')}</button>`}
const render31=render;render=function(){render31();if(!db)return;let picker=$('.month-pick input');if(picker&&picker.type!=='month')picker.parentElement.classList.add('fallback');for(const el of document.querySelectorAll('#view .hero .big,#view .hero-foot>strong')){let wrap=document.createElement('div');wrap.className='balance-eye';el.before(wrap);wrap.append(el);wrap.insertAdjacentHTML('beforeend',eyeButton())}updateStatus();let u=$('#undoAction');if(u){u.hidden=!db.undoTx||page!=='tx';u.textContent='Hoàn tác xóa giao dịch'}screenMotion();window.FinUI?.afterRender()};
// Undo is itself encrypted and survives reload. Restore one most recent ordinary deletion only.
const remove31=remove;remove=function(f,id){if(f!=='tx')return remove31(f,id);let t=db.tx.find(x=>x.id===id);if(!t)throw Error('Không tìm thấy giao dịch');if(t.yieldAuto||t.loanId||t.depositId||t.billId||db.deposits.some(x=>x.fundTx===id))throw Error('Không xóa giao dịch liên kết');return commit(()=>{rememberRemoval(f,id);db.undoTx={tx:structuredClone(t),at:new Date().toISOString()};db.tx=db.tx.filter(x=>x.id!==id)}).then(()=>showToast('Đã xóa giao dịch.'))};
actions.undo=()=>{if(!db.undoTx)return;let t=db.undoTx.tx;if(db.tx.some(x=>x.id===t.id))throw Error('Giao dịch đã tồn tại');return commit(()=>{db.tx.push(t);if(db.trash52)db.trash52=db.trash52.filter(r=>r.kind!=="tx"||r.item.id!==t.id);delete db.undoTx}).then(msg=>{if(!msg&&db)showToast('Đã khôi phục giao dịch')})};
let toastTimer;function showToast(msg){if(window.FinUI)return window.FinUI.toast(msg);let n=$('#toast32');n.textContent=msg;n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.hidden=true,4000)}
// Additional checks, separate from migration so old valid vaults are not rejected on upgrade.
function auditData(d){validate(d);let issues=[];let txIds;const has=id=>(txIds??=new Set(d.tx.map(t=>t.id))).has(id);for(const a of d.accounts){let b=a.opening+d.tx.reduce((n,t)=>n+(t.account===a.id?(['in','adjustIn'].includes(t.type)?t.amount:-t.amount):0)+(t.type==='transfer'&&t.to===a.id?t.amount:0),0);if(!Number.isSafeInteger(b))issues.push('Số dư vượt phạm vi số nguyên an toàn: '+a.name)}for(const x of d.deposits){if(x.fundTx&&!has(x.fundTx))issues.push('Thiếu giao dịch gửi: '+x.name);for(const p of x.interestPayments||[])if(p.txId&&!has(p.txId))issues.push('Thiếu giao dịch nhận lãi: '+x.name)}for(const x of d.loans){if(x.fundTx&&!has(x.fundTx))issues.push('Thiếu giao dịch nhận vay: '+x.name);for(const p of x.payments||[])for(const id of p.txIds||[])if(!has(id))issues.push('Thiếu giao dịch trả nợ: '+x.name)}for(const [field,collection] of [['loanId','loans'],['depositId','deposits'],['billId','bills']]){
 const ids=new Set(d[collection].map(x=>x.id));
 if(d.tx.some(t=>t[field]&&!ids.has(t[field])))issues.push('Giao dịch thiếu liên kết '+field)
}return [...new Set(issues.concat(linkIssues(d),window.Fin43?.inspect(d)||[]))]}
actions.audit=async()=>{if(busy)throw Error('Đang lưu');await queue.catch(()=>{});let raw=await FinStore.read(),g=generation,k=key;if(!raw||raw!==vaultRaw)throw Error('Kho thay đổi; hãy khóa và mở lại');let stored=await FinCodec.decrypt(raw,k);if(g!==generation||!db)return;migrate(stored);let issues=auditData(stored);if(issues.length)window.Fin43?.log('audit','FL_AUDIT');alert(issues.length?'Mã hóa xác thực thành công. Cần kiểm tra:\n'+issues.join('\n'):'Kho mã hóa xác thực thành công. Cấu trúc, mã trùng, ví, ngày và các liên kết được kiểm tra: không phát hiện lỗi. Không đối chiếu với ngân hàng.')};
actions.lockPrefs=()=>dialog('Thời gian tự khóa',select('Không thao tác','idle',opt(LOCK_OPTIONS.map(x=>[String(x),x<60?x+' giây':x/60+' phút']),String(lockSeconds())))+select('Rời ứng dụng','bg',opt([0,15,30,60,120].map(x=>[String(x),x===0?'Khóa ngay':x+' giây']),String(db.preferences.backgroundSeconds)))+'<p class="muted">Màn hình được che ngay khi trình duyệt báo mất focus / chạy nền; iOS có thể chụp ảnh đa nhiệm trước khi sự kiện đến.</p>',async v=>{await commit(()=>{db.preferences.lockSeconds=+v.idle;db.preferences.backgroundSeconds=+v.bg});touch()});
function backupList(){try{return readBackups()}catch{return []}}
const when=x=>new Date(x).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'medium'});
actions.localCopies=()=>{let arr=backupList();let m=$('#modal');m.innerHTML=`<div class="row"><h2>Bản dự phòng cục bộ</h2><button id="close">×</button></div><p class="muted">Tối đa ${MAX_BACKUPS} bản trước các lần lưu. Cần mật khẩu tại thời điểm tạo bản. Dữ liệu vẫn có thể mất nếu iOS xóa bộ nhớ; hãy xuất ra Tệp.</p>${arr.map((x,i)=>`<div class="item"><strong>${esc(when(x.at))}</strong><br><small>${esc(x.reason)}</small><div class="row wrap"><button data-copy="${i}">Xuất mã hóa</button><button data-recover="${i}">Khôi phục</button></div></div>`).join('')||'<p>Chưa có bản dự phòng.</p>'}<button id="clearCopies" class="danger">Dọn bản dự phòng</button>`;if(!m.open)m.showModal();$('#close').onclick=()=>m.close();m.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>download('FinLam-du-phong-'+arr[+b.dataset.copy].at.slice(0,10)+'.json',arr[+b.dataset.copy].raw,'application/json'));m.querySelectorAll('[data-recover]').forEach(b=>b.onclick=()=>restoreDialog(arr[+b.dataset.recover].raw));$('#clearCopies').onclick=async()=>{if(confirm('Xóa các bản dự phòng cục bộ? Kho hiện tại không bị xóa.')){try{await FinStore.clear();if(db)actions.localCopies()}catch(e){alert(e.message)}}}};
function restoreDialog(raw){dialog('Khôi phục bản sao',field('Mật khẩu tại lúc tạo bản sao','p','','password')+'<p>Khôi phục sẽ thay toàn bộ dữ liệu hiện tại. Bản hiện tại được giữ dự phòng nếu còn đủ dung lượng.</p>',async v=>{if(busy)throw Error('Đang lưu');busy=true;let g=generation,expected=FinStore.peek();try{let r=await openVault(raw,v.p);if(auditData(r.data).length)throw Error('Bản sao có sai lệch. Đã giữ nguyên sổ.');if(g!==generation)throw Error('Đã khóa ứng dụng');if(!confirm('Khôi phục toàn bộ dữ liệu từ bản này? '+(window.FinCloud?.warning()||'')))return;await queue.catch(()=>{});if(g!==generation)throw Error('Đã khóa ứng dụng');r.data.savedAt=new Date().toISOString();let sealed=await seal(r.data,r.k,r.s);if(g!==generation)throw Error('Đã khóa ứng dụng');
const rekey=db&&key?await window.FinCloud?.prepareRekey(key,r.k):null;
if(g!==generation)throw Error('Đã khóa ứng dụng');
await writeVault(sealed,expected,'Trước khôi phục');rekey?.();clearAttempts();saveState='saved';saveError='';if(db){db=r.data;key=r.k;salt=r.s;render();touch();setTimeout(refreshYield,0)}else{gate();$('#notice').textContent='Đã khôi phục. Mở khóa bằng mật khẩu của bản sao.'}}finally{busy=false}})}
actions.restore=()=>pick('.json',raw=>{if(db)restoreDialog(raw)});
actions.backup=async()=>{await queue.catch(()=>{});let raw=await FinStore.read();if(!raw)throw Error('Không có kho');download('FinLam-'+today()+'.json',raw,'application/json');showToast('Đã yêu cầu xuất bản sao mã hóa')};
$('#recoverGate').onclick=()=>{if(busy||unlocking||!FinStore.ready())return;let arr=backupList();if(!arr.length){pick('.json',restoreDialog);return}dialog('Khôi phục khi chưa mở khóa',select('Bản dự phòng','idx',opt(arr.map((x,i)=>[String(i),when(x.at)])))+'<p>Cần mật khẩu của bản sao.</p>',v=>setTimeout(()=>restoreDialog(arr[+v.idx].raw),0));$('#editor').insertAdjacentHTML('afterbegin','<button type="button" id="recoverFile">Chọn tệp JSON khác</button>');$('#recoverFile').onclick=()=>{$('#modal').close();pick('.json',restoreDialog)}};
const settings31=settings;settings=function(){return (window.FinCloud?.panel()||"")+`<section class="card safety-card"><h3>An toàn dữ liệu</h3><div class="row wrap">${btn('lockPrefs','Tự khóa · '+lockSeconds()+' giây')}${btn('audit','Kiểm tra toàn vẹn')}${btn('trash52','Thùng rác · 30 ngày')}${btn('localCopies','Dự phòng · '+backupList().length+'/'+MAX_BACKUPS)}</div><p class="muted">Dự phòng mã hóa trước lần lưu; không thay thế sao lưu ra Tệp. ${db.savedAt?'Lần ghi gần nhất: '+esc(when(db.savedAt)):'Chưa có lần ghi mới.'}</p>${db.undoTx?btn('undo','Hoàn tác xóa giao dịch'):''}</section>`+settings31()};
// Research only: PRF availability is not proof a passkey can safely unwrap this vault.
actions.authCheck=async()=>{let platform=false,prf='Chưa xác định';try{platform=!!window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();if(window.PublicKeyCredential?.getClientCapabilities){let c=await PublicKeyCredential.getClientCapabilities();if('extension:prf' in c)prf=c['extension:prf']?'Trình duyệt báo hỗ trợ':'Trình duyệt báo không hỗ trợ'}}catch{}alert('Xác thực nền tảng: '+(platform?'Có hỗ trợ':'Chưa xác minh')+'\nWebAuthn PRF: '+prf+'\nSafari 18+ có thể dùng PRF để tạo khóa bọc khóa giải mã. Chưa triển khai mở khóa passkey trong bản này; cần PIN hoặc mật khẩu.')};
// Local natural-language parser. Explicit amount and account required for one-tap recording.
function smartWhen(s){
  let date=today(),time=new Date().toTimeString().slice(0,5),review=false;
  const m=s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/);
  if(m){
    const y=m[3]?(m[3].length===2?'20':'')+m[3]:date.slice(0,4);
    const candidate=[y,m[2].padStart(2,'0'),m[1].padStart(2,'0')].join('-');
    if(Number.isFinite(Date.parse(candidate))&&new Date(candidate).toISOString().startsWith(candidate)&&candidate<=today())date=candidate;
    review=true
  }else if(/\b(hom kia|hom kia nua)\b/.test(s)){date=dateShift(-2);review=true}
  else if(/\b(hom|sang|trua|toi|chieu|dem) qua\b/.test(s)){date=dateShift(-1);review=true}
  const t=s.match(/\b([01]?\d|2[0-3])(?:[:h]([0-5]\d)|h\b)/);
  if(t){let h=+t[1];if(h<12&&/\b(chieu|toi|pm)\b/.test(s))h+=12;time=String(h).padStart(2,'0')+':'+(t[2]||'00');review=true}
  if(/\b(ngay mai|tuan truoc|thang truoc|ngay \d+|luc \d+|du kien|se mua|sap toi|tuan sau)\b/.test(s))review=true;
  return {date,time,review}
}
function smartCategory(s){
  const groups=[
    ['Lãi tiết kiệm',/\b(lai tiet kiem|lai tien gui|sinh loi|tien lai)\b/],
    ['Lương',/\b(luong|salary|payroll)\b/],['Thưởng',/\b(thuong|bonus)\b/],
    ['Ăn uống',/\b(bua (sang|trua|toi)|an|uong|ca phe|cafe|caphe|coffee|cf|tra sua|com|pho|bun|banh mi|grabfood|shopeefood|lau|tra da|hu tieu|mi quang|banh bao|banh|pizza|nha hang|quan nhau|nuoc mia)\b/],
    ['Di chuyển',/\b(xang|grab|taxi|be bike|be car|xanh sm|gui xe|di chuyen|ve xe|do dau|sua xe|rua xe|ve may bay|phi duong bo|thay nhot)\b/],
    ['Hóa đơn',/\b(tien dien|tien nuoc|internet|hoa don|dien thoai|wifi|cuoc mang|nap the|4g|5g)\b/],
    ['Mua sắm',/\b(shopee|lazada|mua sam|mua hang|tiki|quan ao|mua (?:ao|giay|dep|quan|vay|tui|do)|bach hoa xanh|bhx|sieu thi|winmart|tiktok shop|di cho)\b/],
    ['Sức khỏe',/\b(thuoc|benh vien|kham|nha khoa|phong kham|long chau|gym)\b/],
    ['Du lịch',/\b(khach san|du lich|booking|homestay)\b/],
    ['Giải trí',/\b(xem phim|netflix|giai tri|spotify|youtube|cgv|game|karaoke)\b/],
    ['Nhà ở',/\b(tien nha|thue nha|phong tro|tien tro|thue phong)\b/],
    ['Giáo dục',/\b(hoc phi|sach|khoa hoc|hoc them)\b/],['Gia đình',/\b(bo me|ba me|cho me|gui me|gui bo)\b/]
  ];
  return groups.find(([,pattern])=>pattern.test(s))?.[0]||'Khác'
}
function smartAmount(s){
  const values=[];
  // Clear timestamps and obvious non-monetary identifiers before looking for bare VND.
  let clean=s.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b\d{1,2}[:h]\d{2}(?::\d{2})?\b|\b(?:tk|stk|ma gd|ma giao dich|tai khoan)\s*[:#]?\s*[\dx*]+\b/g,' ');
  clean=clean.replace(/\b(\d+)\s*(?:trieu|tr|cu)\s*ruoi\b/g,'$1,5tr')
    .replace(/\b(\d+)\s*cu\b/g,'$1tr').replace(/\b(\d+)\s*xi\b/g,(_,n)=>String(+n*100)+'k');
  const re=/(?:^|[^\da-z.,])(\d+(?:[.,]\d+)*)\s*(?:(trieu|tr)(?:\s*(\d{1,3})(?:\s*(nghin|ngan|k))?)?|(?:nghin|ngan|k|vndong|vnd|dong|d|₫))(?![\da-z])/g;
  const rest=clean.replace(re,(whole,number,million,tail,k)=>{
    const scale=million?1e6:/(nghin|ngan|k)$/.test(whole)?1e3:1;
    let val=NaN;
    if(/^\d+$/.test(number))val=+number*scale;
    else if(scale>1&&/^\d+[.,]\d{1,2}$/.test(number))val=Math.round(+number.replace(',','.')*scale);
    else if(scale===1&&/^\d{1,3}([.,]\d{3})+$/.test(number))val=+number.replace(/[.,]/g,'');
    if(tail)val+=k?+tail*1000:+tail*10**(6-tail.length);
    values.push(val);return ' '
  });
  for(const m of rest.matchAll(/\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{4,}\b/g))values.push(+m[0].replace(/[.,]/g,''));
  const n=values[0];
  return values.length===1&&Number.isSafeInteger(n)&&n>0&&n<=9000000000000?n:null
}
function parseSmart(raw,accountsList){
  const text=raw.normalize('NFC').trim().replace(/\s+/g,' ');
  const s=norm(text).replace(/−/g,'-');
  const aliases=[['vcb','vietcombank','vietcom bank'],['mb','mb bank','mbbank','mbb','quan doi'],['tpb','tpbank','tp bank','tien phong'],['zalopay','zalo pay','zlp'],['momo','mo mo'],['tien mat','cash','tm'],['shopeepay','shopee pay','spp','spay','sp pay','vi shopeepay','vi shopee pay','vi spp']];
  const matched=[];
  for(const a of accountsList){
    let n=isShopee(a.name)?'shopeepay':norm(a.name).trim(),names=new Set([n,...(aliases.find(g=>g.includes(n))||[])]);
    if(a.kind==='cash'&&accountsList.filter(x=>x.kind==='cash').length===1)aliases[5].forEach(x=>names.add(x));
    let pos=Infinity,start=Infinity,end=0;
    for(const name of names){
      if(!name)continue;
      const match=new RegExp('(?:^|[^a-z0-9])'+name.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&')+'(?=$|[^a-z0-9])').exec(s);
      if(match){
        const stop=match.index+match[0].length,begin=stop-name.length;
        if(begin<start||begin===start&&stop>end){pos=match.index;start=begin;end=stop}
      }
    }
    if(pos!==Infinity)matched.push({id:a.id,pos,start,end})
  }
  matched.sort((a,b)=>a.pos-b.pos);
  // "ăn sáng qua MB" is a payment method, not yesterday morning.
  const timing=s.split('');
  for(const a of matched){
    const prefix=s.slice(0,a.start).match(/\bqua\s+(?:(?:vi|the|ngan hang|tai khoan)\s+)?$/);
    if(prefix)timing.fill(' ',prefix.index,a.start)
  }
  const when=smartWhen(timing.join('')),category=smartCategory(s.replace(/\bshopee\s*pay\b/g,' '));
  const signed=[...s.matchAll(/(?:^|[^0-9])([+-])\s*(\d+(?:[.,]\d+)*)\s*(?:vnd|d\b|₫|dong\b)/g)];
  const notice=!!signed.length||/\b(so du|sd|balance|giao dich|bien dong|ghi co|ghi no|stk|tai khoan|gd|tk)\b/.test(s);
  const transfer=!/\bnap (tien )?(dien thoai|the|4g|5g)\b/.test(s)&&/\b(chuyen|ck|nap|rut)\b/.test(s)&&(/\b(tu|sang|noi bo|vao|ve|qua|den)\b/.test(s)||matched.length>1);
  let amount=smartAmount(s),account=matched.length===1?matched[0].id:'',to='',type='';
  const expense=/\b(tra|chi|mua|thanh toan|an|uong|do xang|tien ra|ghi no|gui|phi|tieu|het|mat tien|bi tru|tru tien|dong tien|thue|dat xe|di cho|don hang)\b/.test(s);
  const income=/\b(nhan|thu|thu nhap|luong|thuong|tien vao|ghi co|duoc tang|hoan tien|lai tiet kiem|ban duoc|duoc tra|duoc chuyen|cong tien|tien ve|salary|cashback)\b/.test(s);
  if(signed.length){
    amount=signed.length===1?smartAmount(signed[0][2]+' vnd'):null;
    if(signed.length===1)type=signed[0][1]==='+'?'in':'out'
  }else{
    if(notice){
      const head=s.split(/\b(?:so du|sd|balance)\b/)[0];
      amount=smartAmount(head)
    }
    if(transfer){
      type='transfer';account='';
      if(matched.length===2){
        const [a,b]=matched,between=s.slice(a.pos,b.pos);
        if(/\btu\b/.test(between)&&/\b(vao|den|ve|sang)\b/.test(s.slice(0,a.pos))){account=b.id;to=a.id}
        else if(/\b(sang|den|vao|ve|qua)\b|->|→/.test(between)){account=a.id;to=b.id}
      }
    }else if(income&&!expense||/\b(nhan luong|duoc tra|hoan tien|nhan tien|ghi co|duoc chuyen)\b/.test(s))type='in';
    else if(expense||['Ăn uống','Di chuyển','Hóa đơn','Mua sắm','Sức khỏe','Du lịch','Giải trí','Nhà ở','Giáo dục'].includes(category))type='out'
  }
  const refund=/\b(hoan lai|hoan tien|tra lai tien|duoc tra lai)\b/.test(s);
  const selling=/^ban (?!be\b)/.test(s)&&/^bán\s/i.test(raw.trim());
  if(!notice&&(refund||selling)){type='in'}
  const complex=/\d\s*(?:ty|ti)\b|\d\s*(?:tr|trieu)\s+\d+\s*(?:dong|d\b|cai|chuc)|\bx\s*\d|\d\s*[x×]\s*\d|k\s*\/(?:ly|cai|nguoi|suat)\b|\b(sang|toi|chieu|trua) mai\b/.test(s);
  if(complex&&!notice)amount=null;
  const risky=complex||refund||selling||/\b(ma xac thuc|ma bao mat|no|vay|tra gop|cho muon|khong|huy|chua|that bai|khong thanh cong|the tin dung|rut|nap|hoan tien|tra luong|otp)\b/.test(s);
  const complete=!!(type&&amount&&account&&(type!=='transfer'||to)&&!notice&&!when.review&&!risky&&!(expense&&income));
  return {type,amount,account,to,category:type==='transfer'||selling?'Khác':category,note:conciseNote(text,matched,amount,type,category,signed),complete,notice,date:when.date,time:when.time}
}
function smartPreset(raw){return parseSmart(raw,db.accounts)}
function reviewSmart(raw,note){if(!db)return;if(/\b(otp|ma xac thuc|ma bao mat)\b/.test(norm(raw)))return alert('Hãy bỏ mã xác thực trước khi nhập giao dịch.');let p=smartPreset(raw);if(typeof note==='string')p.note=note.trim();if(db.tx.some(t=>sameSmartEntry(t,p))&&!confirm('Nội dung giống giao dịch cùng ngày. Tiếp tục kiểm tra?'))return;txEdit({},p);let f=$('#editor');for(let [name,val,label] of [['account',p.account,'Chọn tài khoản'],['type',p.type,'Chọn loại giao dịch'],['to',p.to,'Chọn ví đích']])if(!val){let sel=f.elements[name];if(sel){let o=new Option(label,'',true,true);o.disabled=true;sel.prepend(o);sel.required=name!=='to'||p.type==='transfer';sel.value=''}}let typeSel=f.elements.type,toSel=f.elements.to;let oldChange=typeSel.onchange;typeSel.onchange=()=>{oldChange?.();toSel.required=typeSel.value==='transfer'};typeSel.onchange();if(!p.amount)f.elements.amount.value='';f.dispatchEvent(new Event('input'))}
function smartBalance(p){
  if(!p.account||!p.amount||!p.type||db.preferences.hide)return '';
  const a=db.accounts.find(a=>a.id===p.account);if(!a)return '';
  if(isCash(a))return p.type==='out'?cashInfo(a):'';const n=balance(a)+(p.type==='in'?p.amount:-p.amount);
  return '<small class="'+(n<0?'neg':'pos')+'">Số dư sau giao dịch · '+money(n)+(n<0&&p.type!=='in'?' · Cần xác nhận':'')+'</small>'
}
function smartSummary(p){let type={in:'Thu nhập',out:'Chi tiêu',transfer:'Chuyển nội bộ'}[p.type]||'Chưa rõ loại';return `<div class="smart-preview"><small>ĐÃ NHẬN DIỆN</small><strong class="smart-amount ${p.type==='in'?'pos':p.type==='out'?'neg':''}">${p.amount?esc(money(p.amount)):'Chưa rõ số tiền'}</strong><div>${esc(type)} · ${esc(p.category)}</div><small>${p.account?esc(account(p.account)):'Chưa rõ ví'}${p.to?' → '+esc(account(p.to)):''}</small><small>${esc(p.date.split('-').reverse().join('/'))} · ${esc(p.time)}</small>${smartBalance(p)}${budgetPreview(p)}<label class="smart-note">Ghi chú<input name="smartNote" autocomplete="off" maxlength="500" value="${esc(p.note)}" placeholder="Thêm ghi chú"></label><small>${p.complete?'Sẵn sàng ghi.':'Cần kiểm tra thêm trước khi ghi.'}</small></div>`}
actions.paste=()=>{dialog('Nhập giao dịch thông minh','<label>Gõ câu tiếng Việt hoặc dán thông báo<textarea name="raw" required rows="2" maxlength="4000" placeholder="Trả 10k ăn sáng bằng MBBank"></textarea></label><div id="smartPreview" aria-live="polite"></div><button type="button" id="smartReview">Chỉnh sửa chi tiết</button><p class="muted">Ghi chú tự rút gọn trên máy. Bạn có thể sửa trước khi lưu.</p>',async v=>{if(!v.raw.trim())throw Error('Nhập nội dung giao dịch');let p=smartPreset(v.raw);if(typeof v.smartNote==='string')p.note=v.smartNote.trim();if(!p.complete){setTimeout(()=>reviewSmart(v.raw,p.note),0);return}if(db.tx.some(t=>sameSmartEntry(t,p))&&!confirm('Đã có giao dịch giống vào ngày này. Ghi thêm?'))throw Error('Đã hủy ghi');const notice=await upsert('tx',{id:uid(),type:p.type,amount:p.amount,account:p.account,to:p.to,category:p.category,note:p.note,date:p.date,time:p.time,tags:''});if(!notice&&db)showToast('Đã ghi giao dịch')});let f=$('#editor'),raw=f.elements.raw;let paint=()=>{const parsed=raw.value.trim()?smartPreset(raw.value):null;$('#smartPreview').innerHTML=parsed?smartSummary(parsed):'<small class="muted">Ví dụ: nhận lương 12,5tr vào VCB</small>';f.querySelector('[type=submit]').textContent=parsed?.complete?'Ghi giao dịch':'Kiểm tra giao dịch'};raw.addEventListener('input',paint);$('#smartReview').onclick=()=>{if(raw.value.trim()){let text=raw.value,note=f.elements.smartNote?.value;$('#modal').close();reviewSmart(text,note)}};paint()};
previewNotice=function(raw){if(db)reviewSmart(raw)};
// Wait for the new offline shell to be fully installed before activation.
actions.update=async()=>{if(busy)throw Error('Đợi lưu xong trước khi cập nhật');try{let r=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('Không lấy được phiên bản');let v=await r.json(),reg=await navigator.serviceWorker?.getRegistration();if(reg){await reg.update();let w=reg.installing;if(w&&w.state!=='installed'&&w.state!=='redundant')await new Promise(resolve=>{let done=()=>{clearTimeout(timer2);w.removeEventListener('statechange',check);resolve()},check=()=>{if(['installed','activated','redundant'].includes(w.state))done()},timer2=setTimeout(done,10000);w.addEventListener('statechange',check);check()});if(reg.waiting){if(confirm('Có bản cập nhật '+v.version+'. Nên xuất sao lưu trước. Tải lại ngay?')){await queue.catch(()=>{});if(busy)return alert('Đang lưu. Thử lại sau.');let worker=reg.waiting;await lock();worker?.postMessage('ACTIVATE')}return}if(v.version!==VERSION)return alert('Máy chủ báo bản '+v.version+' nhưng gói offline chưa sẵn sàng. Không xóa dữ liệu; thử kiểm tra lại khi có mạng.')}else if(v.version!==VERSION){if(confirm('Có bản mới '+v.version+'. Sao lưu trước khi tải lại. Tải lại?')){await queue.catch(()=>{});location.reload()}return}alert('Bạn đang dùng phiên bản '+VERSION)}catch(e){alert('Không kiểm tra được phiên bản. '+(e.message||'Kiểm tra mạng rồi thử lại.'))}};


// Fin Lâm 3.3: separate explicit debts from negative cash; localized money inputs.
function balanceFor(d,a,until){return a.opening+d.tx.reduce((n,t)=>{if(until&&t.date>until)return n;return n+(t.account===a.id?(['in','adjustIn'].includes(t.type)?t.amount:-t.amount):0)+(t.type==='transfer'&&t.to===a.id?t.amount:0)},0)}
function warnNegative(old,next){let warnings=[];for(let a of next.accounts){if(isCash(a))continue;let previous=old.accounts.find(x=>x.id===a.id),before=previous?balanceFor(old,previous):0,after=balanceFor(next,a);if(after<0&&after<before)warnings.push(a.name+': '+money(before)+' → '+money(after))}if(warnings.length&&!confirm('Nguồn tiền không đủ. Sau khi lưu, số dư sẽ âm:\n'+warnings.join('\n')+'\nSố âm không được ghi vào Tổng nợ. Bạn vẫn muốn tiếp tục?'))throw Error('Đã hủy thao tác')}
function negativeSummary(f){return f.overdraft?'<div class="negative-note">Số dư âm các ví: −'+money(f.overdraft)+' · đã trừ vào tài sản. Tổng nợ chỉ gồm khoản vay và tiền bạn nợ.</div>':''}
function formatVN(n){let s=String(n??'');if(!s)return '';let sign=s.startsWith('-')?'-':'',digits=s.replace(/\D/g,'');return sign+digits.replace(/^0+(?=\d)/,'').replace(/\B(?=(\d{3})+(?!\d))/g,'.')}
function moneyField(label,name,value='',min=0){return '<label>'+label+'<input type="text" inputmode="numeric" autocomplete="off" name="'+esc(name)+'" data-money="1" data-min="'+min+'" value="'+esc(formatVN(value))+'" placeholder="0" required></label>'}
function formValues(form,strict=true){let v=Object.fromEntries(new FormData(form));for(let e of form.querySelectorAll('[data-money]')){let raw=String(e.value).trim();let n=/^-?\d+(?:\.\d{3})*$/.test(raw)?Number(raw.replace(/\./g,'')):NaN;if(strict&&(!Number.isSafeInteger(n)||n<+e.dataset.min||n>9000000000000))throw Error('Kiểm tra số tiền hợp lệ (VND)');v[e.name]=Number.isFinite(n)?String(n):''}return v}
document.addEventListener('input',e=>{let el=e.target;if(!el.matches?.('[data-money]'))return;let pos=el.selectionStart??el.value.length,remaining=el.value.slice(pos).replace(/\D/g,'').length,raw=el.value;let negative=+el.dataset.min<0&&raw.startsWith('-');let next=formatVN((negative?'-':'')+raw.replace(/\D/g,''));el.value=next;let caret=next.length;while(remaining>0&&caret>0){if(/\d/.test(next[--caret]))remaining--}try{el.setSelectionRange(caret,caret)}catch{}},true);
const bankNames=['MB Bank','Vietcombank','TPBank','BIDV','VietinBank','Agribank','Techcombank','ACB','VPBank','HDBank','Sacombank','VIB','SHB','OCB','MSB','Nam A Bank','LPBank','Eximbank','SeABank','Khác'];
function bankFields(current){let selected=current?(bankNames.includes(current)?current:'Khác'):'MB Bank';return select('Ngân hàng','bank',opt(bankNames.map(x=>[x,x]),selected))+'<div id="customBank">'+field('Tên ngân hàng khác','bankCustom',selected==='Khác'?current:'')+'</div>'}
function setupBankFields(){let f=$('#editor'),sel=f?.elements?.bank,custom=f?.elements?.bankCustom;if(!sel||!custom)return;let sync=()=>{let visible=sel.value==='Khác';$('#customBank').classList.toggle('hidden',!visible);custom.required=visible;custom.disabled=!visible};sel.addEventListener('change',sync);sync();
  const fund=f.elements.fund,source=f.elements.account;
  if(fund&&source){
    const syncSource=()=>{source.closest('label').classList.toggle('hidden',fund.value!=='new');source.disabled=fund.value!=='new'};
    fund.addEventListener('change',syncSource);syncSource()
  }}
function resolveBank(v){let n=v.bank==='Khác'?String(v.bankCustom||'').trim():v.bank;if(!n)throw Error('Nhập tên ngân hàng');return n}
// ZaloPay. The transaction date is the day the estimated income becomes visible.
// A date is an ISO civil day. UTC arithmetic keeps month and year boundaries deterministic.
const Zalo54=(()=>{
 const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
 const now=()=>new Date(Date.now()+25200000).toISOString().slice(0,10);
 const week=d=>new Date(d+'T00:00:00Z').getUTCDay();
 const weekend=d=>[0,6].includes(week(d));
 const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>='1900-01-01'&&d<='9900-12-31'&&Number.isFinite(Date.parse(d))&&shift(d,0)===d;
 const validCalendar=days=>days===undefined||(Array.isArray(days)&&days.length<=120&&days.every(x=>x&&valid(x.day)&&typeof x.work==='boolean')&&new Set(days.map(x=>x.day)).size===days.length);
 // Vietnam public calendars, including the announced weekday closures. Saturdays and
 // Sundays remain non-business days for wallet funding unless the user overrides them.
 const publicDays={
   2025:['01-27','04-07','09-01',['05-02']],
   2026:['02-16','04-26','09-01',['01-02','08-31']],
   2027:['02-04','04-16','09-03',[]]
 };
 // Indicative only: Tet day one and lunar 10/3, Vietnam (UTC+7).
 // Beyond the published schedule, use 2 days before Tet and 3 from Tet.
 const lunar={
   2028:['01-26','04-04'],2029:['02-13','04-23'],2030:['02-02','04-12'],
   2031:['01-23','04-01'],2032:['02-11','04-19'],2033:['01-31','04-09'],
   2034:['02-19','04-28'],2035:['02-08','04-17'],2036:['01-28','04-06'],
   2037:['02-15','04-24'],2038:['02-04','04-13']
 };
 const cache=new Map();
 function calendar(y){
   if(cache.has(y))return cache.get(y);
   const m=new Map(),date=mmdd=>y+'-'+mmdd,official=publicDays[y],approx=lunar[y];
   const add=(mmdd,name)=>m.set(date(mmdd),name);
   add('01-01','Tết Dương lịch');add('04-30','Ngày Chiến thắng');add('05-01','Quốc tế Lao động');
   add('09-02','Quốc khánh');add(official?.[2]||'09-01','Quốc khánh');
   if(y>=2026)add('11-24','Ngày Văn hóa Việt Nam');
   if(y>=2027)add('07-27','Ngày Tổ quốc tri ân');
   if(official||approx){
     const start=official?date(official[0]):shift(date(approx[0]),-2);
     for(let i=0;i<5;i++)m.set(shift(start,i),'Tết Nguyên đán');
     add((official||approx)[1],'Giỗ Tổ Hùng Vương')
   }
   // Reserve every statutory date before allocating substitutes, including consecutive holidays.
   for(const [d,title] of [...m].sort(([a],[b])=>a.localeCompare(b))){
     if(!weekend(d))continue;
     let x=shift(d,1);while(weekend(x)||m.has(x))x=shift(x,1);
     m.set(x,'Nghỉ bù · '+title)
   }
   for(const md of official?.[3]||[])add(md,'Nghỉ hoán đổi');
   cache.set(y,m);return m
 }
 function reason(d,c){
   const adjusted=c?.exceptions?.find(x=>x.day===d);
   if(adjusted)return adjusted.work?'':'Ngày nghỉ đã chỉnh';
   return calendar(+d.slice(0,4)).get(d)||(weekend(d)?'Cuối tuần':'')
 }
 function schedule(d,c){
   if(!valid(d))throw Error('Kiểm tra ngày nạp ZaloPay');
   let start=shift(d,1);
   while(reason(start,c))start=shift(start,1);
   return {start,credit:shift(start,1)}
 }
 const estimate=(base,rate)=>Math.round(Math.max(0,base)*rate/36500);
 // Pending top-ups since the last working day all enter the earning balance together.
 // Rebuild that short window on every run, including after an offline edit or a merge.
 // This avoids a separate mutable pending ledger. Opening balances are already active.
 function project(d,a,from,through){
   const c=a.yieldConfig||yieldConfig(a);
   if(!valid(from)||!valid(through)||from>through||dayDiff(from,through)>3660)throw Error('Kiểm tra mốc tính lãi ZaloPay');
   let floor=from;
   while(reason(floor,c))floor=shift(floor,-1);
   let total=a.opening,pending=0,base=0;
   const events=new Map(),posted=new Set(),earned=new Set(),credits=[];
   for(const t of d.tx){
     if(t.date>through)continue;
     const incoming=t.to===a.id&&t.type==='transfer';
     if(t.account!==a.id&&!incoming)continue;
     const amount=(incoming||t.type==='in'||t.type==='adjustIn')?t.amount:-t.amount;
     if(t.date<floor){total+=amount;continue}
     const reinvest=t.type==='in'&&(t.yieldAuto||t.id==='yield:'+a.id+':'+t.date||t.category==='Lãi ZaloPay');
     if(reinvest){
       posted.add(t.date);
       if(valid(t.yieldDay))earned.add(t.yieldDay);
       else if(t.yieldAuto&&t.time==='23:59')earned.add(t.date)
     }
     const correction=t.reconciled===true&&(t.type==='adjustIn'||t.type==='adjustOut');
     if(!events.has(t.date))events.set(t.date,[]);
     events.get(t.date).push({id:t.id,time:reinvest?'':t.time||'00:00',amount,reinvest,correction,instant:t.match541?.instant||0})
   }
   for(let day=floor;day<=through;day=shift(day,1)){
     if(!reason(day,c))pending=0;
     const list=events.get(day);
     if(list)for(const item of list.sort((a,b)=>a.time<b.time?-1:a.time>b.time?1:a.instant-b.instant||(a.id<b.id?-1:1))){
       const before=Math.max(0,total);
       total+=item.amount;
       // Withdrawals consume waiting funds first. A top-up covering a negative
       // balance only queues the positive remainder. Daily interest compounds immediately.
       if(item.correction)pending=Math.min(pending,Math.max(0,total));
       else if(!item.reinvest)pending=Math.max(0,pending+Math.max(0,total)-before)
     }
     base=Math.max(0,total-pending);
     if(day<from||day===through)continue;
     const date=shift(day,1),amount=estimate(base,c.rate);
     if(amount>0&&!posted.has(date)&&!earned.has(day)){
       credits.push({id:'yield:'+a.id+':'+date,type:'in',amount,account:a.id,date,time:'00:00',
         category:'Lãi tiết kiệm',note:'Lãi sinh lời ZaloPay (ước tính)',yieldAuto:true,yieldDay:day});
       total+=amount
     }
   }
   return {credits,base,pending,daily:estimate(base,c.rate)}
 }
 // A reconciliation observes the wallet total. It is neither a deposit nor income.
 // Both the local form and the Cloud review settle due credits in the same write.
 function preview(d,a,day=now()){
   const c=a.yieldConfig,enabled=!!(c?.enabled&&c.rate>0),cursor=c?.nextDate;
   const start=enabled&&cursor<day?cursor:day;
   const p=enabled?project(d,a,start,day):{credits:[],pending:0,daily:0};
   const booked=balanceFor(d,a),due=p.credits.reduce((n,t)=>n+t.amount,0);
   if(!Number.isSafeInteger(booked+due))throw Error('Số dư vượt giới hạn tính toán');
   return {id:a.id,day,enabled,cursor,booked,due,total:booked+due,pending:p.pending,credits:p.credits}
 }
 function breakdown(p,actual){
   const waiting=Math.min(p.pending,Math.max(0,actual));
   return {active:Math.max(0,actual-waiting),waiting}
 }
 function reconcile(d,p,actual,source='wallet'){
   const a=d.accounts.find(x=>x.id===p.id),day=now();
   if(!a||(!isZalo(a)&&source!=='sync')||isCash(a)||day!==p.day||p.cursor!==a.yieldConfig?.nextDate||balanceFor(d,a)!==p.booked)
     throw Error('Ví hoặc ngày đã thay đổi. Mở lại đối soát để kiểm tra.');
   const delta=actual-p.total;
   if(!Number.isSafeInteger(actual)||Math.abs(actual)>9000000000000||!Number.isSafeInteger(delta))
     throw Error('Số dư cần là số nguyên hợp lệ.');
   if(p.enabled&&p.cursor<day){
     for(const t of p.credits)d.tx.push(t);
     a.yieldConfig.nextDate=day
   }
   if(delta){
     const instant=Date.now(),time=new Date(instant+25200000).toISOString().slice(11,16);
     d.tx.push({id:uid(),type:delta>0?'adjustIn':'adjustOut',account:a.id,amount:Math.abs(delta),
       date:day,time,category:'Khác',note:'Đối soát số dư',reconciled:true,
       match541:{before:p.total,actual,instant,source}})
   }
   if(balanceFor(d,a)!==actual)throw Error('Số dư sau khi đối soát chưa khớp.');
   return delta
 }
 return {preview,reconcile,breakdown,now,shift,week,valid,validCalendar,reason,schedule,project,confirmed:d=>!!publicDays[+d.slice(0,4)]}
})();
const isZalo=a=>!!a.yieldConfig||norm(a.name).replace(/[^a-z]/g,'')==='zalopay';
function yieldConfig(a){return a.yieldConfig||{enabled:isZalo(a),rate:4.5,nextDate:Zalo54.now(),sample:true}}
function accrueYield(d,asOf=Zalo54.now()){
 let count=0;
 for(const a of d.accounts){
   const c=a.yieldConfig;
   if(!c?.enabled||!(c.rate>0)||!c.nextDate||c.nextDate>=asOf)continue;
   // Old nextDate is the first unprocessed earning day. Keep all previous postings intact.
   const {credits}=Zalo54.project(d,a,c.nextDate,asOf);
   for(const t of credits)d.tx.push(t);
   count+=credits.length;c.nextDate=asOf
 }
 return count
}
let yieldRunning=false;
async function refreshYield(){
 if(!db||busy||yieldRunning||document.hidden)return;
 const date=Zalo54.now();
 if(!db.accounts.some(a=>{const c=a.yieldConfig;return c?.enabled&&c.rate>0&&c.nextDate<date}))return;
 yieldRunning=true;
 try{
   let n=0;await commit(()=>{n=accrueYield(db,date)});
   if(n&&db)showToast('Đã ghi '+n+' khoản lãi ZaloPay ước tính.')
 }catch(e){if(db)showToast('Chưa cập nhật lãi ZaloPay. '+e.message)}
 finally{yieldRunning=false}
}
function zDates54(day,c){
 if(!Zalo54.valid(day))return '<small>Chọn ngày nạp hợp lệ để xem lịch.</small>';
 const {start,credit}=Zalo54.schedule(day,c);
 const stamp=d=>['CN','T2','T3','T4','T5','T6','T7'][Zalo54.week(d)]+' · '+dateVN(d).slice(0,5);
 const breaks=new Set();
 for(let d=day;d<start;d=Zalo54.shift(d,1)){
   const why=Zalo54.reason(d,c);
   if(why&&why!=='Cuối tuần')breaks.add(why)
 }
 const holiday=[...breaks].join(', ');
 const provisional=!Zalo54.confirmed(day)||!Zalo54.confirmed(start);
 return '<div class="ztrack54">'+[[day,'Nạp tiền'],[start,'Tính lãi'],[credit,'Nhận lãi']].map(([d,title])=>
   '<div><i aria-hidden="true"></i><small>'+title+'</small><time datetime="'+d+'" aria-label="'+title+' '+dateVN(d)+'">'+stamp(d)+'</time></div>').join('')+'</div>'+
   (holiday?'<small class="znotice54">'+esc(holiday)+'</small>':'')+
   (provisional?'<small class="znotice54">Lịch tạm tính. Kiểm tra ngày nghỉ trong Thiết lập.</small>':'')
}
function yieldPanel(){
 const day=Zalo54.now();
 return db.accounts.filter(isZalo).map(a=>{
   const c=yieldConfig(a),on=c.enabled&&c.rate>0;
   const {base,pending,daily}=on?Zalo54.project(db,a,day,day):{};
   const {start,credit}=Zalo54.schedule(day,c);
   const header=on?c.rate.toLocaleString('vi-VN')+'%/năm'+(c.sample?' · Mức mẫu':' · Ước tính'):'Đã tắt';
   return `<section class="card yield-card z54" data-wallet="${esc(a.id)}">
     <div class="zhead54"><span aria-hidden="true">${glyph('<path d="M3 18 9 12l4 4L21 6m-7 0h7v7"/>')}</span>
      <div><h3>Sinh lời ZaloPay</h3><small>${esc(header)}</small></div>${btn('yieldSettings','Thiết lập',a.id)}</div>
     ${on?`<div class="zbase54">
      <div><small>Đang sinh lời</small><b>${budgetMoney(base)}</b></div>
      <div><small>Đang chờ</small><b>${budgetMoney(pending)}</b></div>
     </div>
     <div class="zpay54"><span>Lãi dự kiến ngày ${dateVN(Zalo54.shift(day,1)).slice(0,5)}</span><b>${daily&&!db.preferences.hide?'+':''}${budgetMoney(daily)}</b></div>
     ${pending&&!db.preferences.hide?`<p class="zpending54">Khoản đang chờ bắt đầu tính lãi ngày ${dateVN(start)}, dự kiến nhận lần đầu ngày ${dateVN(credit)}.</p>`:''}
     <details class="ztry54" ${pending&&!db.preferences.hide?'open':''}><summary>Xem lịch theo ngày nạp</summary>
       <label>Ngày nạp<input type="date" value="${day}" min="2025-01-01" max="2038-12-31" class="zdate54"></label>
       <div class="zresult54" aria-live="polite">${zDates54(day,c)}</div>
       <small>Lịch tham khảo theo giờ Việt Nam. Chọn ngày ở đây chỉ để xem thử.</small>
     </details>`:'<p>Bật tự ghi để theo dõi lãi ước tính mỗi ngày.</p>'}
   </section>`
 }).join('')
}
document.addEventListener('input',e=>{
 if(!db||!e.target.classList?.contains?.('zdate54'))return;
 const card=e.target.closest('.z54'),a=db.accounts.find(x=>x.id===card.dataset.wallet);
 if(a)card.querySelector('.zresult54').innerHTML=zDates54(e.target.value,yieldConfig(a))
});
actions.yieldSettings=id=>{
 const a=db.accounts.find(x=>x.id===id);if(!a)return;
 const c=yieldConfig(a),day=Zalo54.now(),changes=new Map((c.exceptions||[]).map(x=>[x.day,x.work]));
 dialog('Sinh lời ZaloPay',select('Trạng thái','enabled',opt([['yes','Tự ghi lãi ước tính'],['no','Tắt']],c.enabled?'yes':'no'))+
   field('Lãi suất năm (%)','rate',c.rate??0,'number','min="0" max="100" step="0.01" inputmode="decimal"')+
   (c.sample?'<p class="rate-info">4,5% là mức mẫu. Hãy nhập mức đang áp dụng trong ZaloPay.</p>':'')+
   `<p class="zguide54">Tiền mới nạp bắt đầu tính lãi vào ngày làm việc kế tiếp. Lãi được ghi vào ngày lịch tiếp theo, kể cả cuối tuần. Phần đã đủ điều kiện tiếp tục sinh lời mỗi ngày.</p>
   <details class="advanced50 zedit54"><summary>Điều chỉnh lịch nghỉ</summary>
    <p>Mặc định nghỉ thứ Bảy, Chủ nhật và lịch nghỉ Việt Nam. Nếu ZaloPay có lịch riêng, chọn ngày và chỉnh bên dưới. Nhấn Lưu để áp dụng.</p>
    <label>Ngày cần chỉnh<input id="zEditDay54" type="date" value="${day}" min="2025-01-01" max="2099-12-31"></label>
    <label>Loại ngày<select id="zWork54"><option value="auto">Theo lịch Việt Nam</option><option value="off">Nghỉ</option><option value="work">Làm việc</option></select></label>
    <small id="zReason54"></small><div id="zExceptions54"></div>
    <p>Lịch 2025–2027 theo thông báo đã công bố. Từ 2028 dùng lịch dự tính, cần kiểm tra lại hằng năm. Lãi đã ghi không tự thay đổi.</p>
   </details>
   <details class="advanced50 zedit54"><summary>Cách ước tính lãi</summary>
    <p>Lãi ngày = số dư đủ điều kiện cuối ngày × lãi suất năm (%) ÷ 36.500, làm tròn đến đồng. Số dư ban đầu và tiền lãi đã ghi được coi là đang sinh lời.</p>
    <p>Thu, chuyển vào ví và điều chỉnh tăng thông thường là tiền nạp mới. Khi chi, ứng dụng trừ tiền đang chờ trước. Đối soát chỉ sửa số dư, giữ phần đang chờ tối đa bằng số dư dương sau chỉnh.</p>
    <p>Fin Lâm tính từ sổ của bạn, không kết nối trực tiếp ZaloPay.</p>
   </details>`,async v=>{
   const rate=+v.rate;
   if(!Number.isFinite(rate)||rate<0||rate>100||v.enabled==='yes'&&rate===0)throw Error('Nhập lãi suất đang áp dụng hoặc chọn tắt');
   const exceptions=Array.from(changes,([day,work])=>({day,work})).sort((a,b)=>a.day.localeCompare(b.day));
   if(!Zalo54.validCalendar(exceptions))throw Error('Chọn tối đa 120 ngày điều chỉnh hợp lệ.');
   const now=Zalo54.now();
   await commit(()=>{
     const current=db.accounts.find(x=>x.id===id);
     if(!current)throw Error('Ví đã thay đổi, hãy mở lại thiết lập.');
     accrueYield(db,now);
     current.yieldConfig={enabled:v.enabled==='yes',rate,nextDate:now,...(exceptions.length?{exceptions}:{})}
   });if(db)showToast('Đã lưu thiết lập sinh lời ZaloPay.')
 });
 const input=$('#zEditDay54'),choice=$('#zWork54'),list=$('#zExceptions54');
 if(!input||!choice||!list)return;
 function paint(){
   const date=input.value;
   choice.disabled=!Zalo54.valid(date);
   choice.value=changes.has(date)?changes.get(date)?'work':'off':'auto';
   $('#zReason54').textContent=choice.disabled?'Chọn ngày để chỉnh.':'Mặc định · '+(Zalo54.reason(date)||'Ngày làm việc');
   list.innerHTML=[...changes].sort(([d],[e])=>d.localeCompare(e)).map(([d,work])=>
     '<div><span>'+dateVN(d)+' · '+(work?'Làm việc':'Nghỉ')+'</span><button type="button" data-restore-day="'+d+'">Hoàn nguyên</button></div>').join('')
 }
 input.oninput=paint;
 choice.onchange=()=>{
   if(!Zalo54.valid(input.value))return;
   if(choice.value==='auto')changes.delete(input.value);else changes.set(input.value,choice.value==='work');
   paint()
 };
 list.onclick=e=>{const d=e.target.closest('button')?.dataset.restoreDay;if(d){changes.delete(d);paint();choice.dispatchEvent(new Event('input',{bubbles:true}))}};
 paint()
};
if(typeof setInterval==='function')setInterval(()=>{if(!window.Fin43&&db&&!$('#modal').open)refreshYield()},60000);
document.addEventListener('visibilitychange',()=>{if(!window.Fin43&&!document.hidden&&db)refreshYield()});
const migrate32=migrate;migrate=function(d){migrate32(d);for(let a of d.accounts)if(isZalo(a)&&!a.yieldConfig)a.yieldConfig=yieldConfig(a);if(!d.accounts.some(isCash))d.accounts.push({id:uid(),name:'Tiền mặt',opening:0,kind:'cash'});includeShopeePay(d);return d};
// Six-digit local PIN remains an encryption password: explicitly acknowledge weaker protection.
// Keep the backoff across reloads and tabs. The encrypted vault still uses its original key.
const attemptKey=STORE+'-attempts331';
let unlocking=false, waitTimer=0;
const MAX_WAIT_MIN=3n*24n*60n;
const MAX_WAIT_MS=MAX_WAIT_MIN*60000n;
function attempts(){
  let state;
  try{state=JSON.parse(localStorage.getItem(attemptKey)||'{}')||{}}catch{state={}}
  const count=Number.isSafeInteger(state.count)&&state.count>=0?state.count:0;
  let until=0n;
  try{until=BigInt(state.until||localStorage.getItem(STORE+'-wait')||0)}catch{}
  // Recover the last failure time in a legacy 3.3.1 lock, including time already served.
  if(!state.capped&&count>=6&&count<=10&&until>0n){
    let original=5n;
    for(let n=3;n<count;n++)original*=original;
    until=until-60000n*original+MAX_WAIT_MS;
    if(until<0n)until=0n;
    storeAttempts(count,until)
  }
  return {count,until}
}
function storeAttempts(count,until){
  localStorage.setItem(attemptKey,JSON.stringify({count,until:String(until),capped:true}))
}
function clearAttempts(){localStorage.removeItem(attemptKey);localStorage.removeItem(STORE+'-wait')}
function nextMinutes(count){
  if(count<3)return 0n;
  if(count>=6)return MAX_WAIT_MIN;
  return count===3?5n:count===4?25n:625n
}
function delayLabel(count){
  const minutes=nextMinutes(count);
  if(minutes===MAX_WAIT_MIN)return '3 ngày (mức tối đa)';
  if(minutes===625n)return '10 giờ 25 phút';
  return minutes+' phút'
}
function failedAttempt(){
  const old=attempts(),now=BigInt(Date.now());
  if(old.until>now)return;
  const count=old.count+1,mins=nextMinutes(count);
  storeAttempts(count,mins?now+60000n*mins:0n);
  return count
}
function durationText(ms){
  const sec=(ms+999n)/1000n,days=sec/86400n;
  const two=n=>String(n).padStart(2,'0');
  return (days?String(days)+' ngày ':'')+two(sec/3600n%24n)+':'+two(sec/60n%60n)+':'+two(sec%60n)
}
function refreshGate(){
  clearTimeout(waitTimer);
  if(db)return;
  const form=$('#unlockForm'),submit=$('#goUnlock'),pin=$('#password'),info=$('#waitInfo');
  const exists=!!FinStore.peek(),auto=exists&&$('#loginMode').value==='pin';
  const state=attempts(),remaining=state.until-BigInt(Date.now()),blocked=exists&&remaining>0n;
  pin.disabled=unlocking||blocked;
  submit.disabled=unlocking||blocked;
  submit.hidden=auto||blocked;
  const recovery=$('#recoverGate');
  recovery.disabled=unlocking;
  info.hidden=!blocked;
  if(blocked){
    pin.value='';drawPin(pin);
    info.innerHTML='Đã sai '+state.count+' lần · Thử lại sau<strong>'+durationText(remaining)+'</strong><small>Sai thêm một lần sẽ phải chờ '+delayLabel(state.count+1)+'.</small>';
    waitTimer=setTimeout(refreshGate,Math.min(1000,Number(remaining)));
  }else{
    info.textContent='';
    const autoNote=$('#pinHelp');
    if(autoNote){
      autoNote.hidden=!auto;
      autoNote.textContent=unlocking?'Đang mở khóa…':state.count>=2?'Nếu sai lần tiếp theo, bạn sẽ phải chờ '+delayLabel(state.count+1)+'.':'Nhập đủ 6 số để tự mở khóa.';
    }
  }
  if(blocked&&$('#pinHelp'))$('#pinHelp').hidden=true;
}
window.addEventListener('storage',e=>{if(!db&&(e.key===attemptKey||e.key===STORE+'-wait'||e.key===STORE)){if(e.key===STORE)configureGate();refreshGate()}});
document.addEventListener('visibilitychange',()=>{if(!db&&!document.hidden)refreshGate()});
function submitPinIfReady(input){
  if(input.id!=='password'||input.value.length!==6||unlocking||db||!FinStore.peek()||$('#loginMode').value!=='pin')return;
  if(attempts().until>BigInt(Date.now())){refreshGate();return}
  const f=$('#unlockForm');
  if(f.requestSubmit)f.requestSubmit();
  else f.onsubmit({preventDefault(){},target:f})
}

function checkPin(p,again){if(!/^\d{6}$/.test(p)||p!==again)throw Error('PIN cần đúng 6 chữ số và xác nhận trùng khớp');if(/^(\d)\1{5}$/.test(p)||['123456','654321','012345','123123','111222'].includes(p))throw Error('Chọn PIN khó đoán hơn');}
function configureGate(){let raw=FinStore.peek(),fresh=!raw,pin=false;try{pin=!!JSON.parse(raw||'{}').pin}catch{}let mode=$('#loginMode');if(!mode)return;mode.value=fresh||pin?'pin':'password';$('#modeChoice').classList.toggle('hidden',!fresh);$('#confirmGroup').classList.toggle('hidden',!fresh);$('#passwordConfirm').required=fresh;$('#passwordConfirm').disabled=!fresh;$('#password').autocomplete=fresh?'new-password':'current-password';$('#pinWarning').classList.toggle('hidden',!fresh);$('#pinAck').required=fresh&&mode.value==='pin';$('#pinAck').checked=false;syncGateMode()}
function syncGateMode(){let fresh=!FinStore.peek(),pin=$('#loginMode').value==='pin';for(let id of ['#password','#passwordConfirm']){let i=$(id);i.inputMode=pin?'numeric':'text';if(pin)i.maxLength=6;else i.removeAttribute?.('maxlength');i.placeholder=pin?'••••••':'Mật khẩu';i.classList.toggle('pin-field',pin);i.pattern=pin?'[0-9]{6}':'.*';i.placeholder=pin?'':i.placeholder;i.parentElement?.classList.toggle('pin-box',pin);drawPin(i)}$('#passwordLabel').textContent=pin?(fresh?'Tạo PIN 6 số':'Nhập PIN 6 số'):(fresh?'Tạo mật khẩu (ít nhất 10 ký tự)':'Nhập mật khẩu');$('#pinWarning').classList.toggle('hidden',!fresh||!pin);$('#pinAck').required=fresh&&pin;$('#pinAck').disabled=!(fresh&&pin)}
$('#loginMode').addEventListener('change',()=>{$('#password').value='';$('#passwordConfirm').value='';syncGateMode()});
document.addEventListener('input',e=>{if(['password','passwordConfirm'].includes(e.target.id)&&$('#loginMode').value==='pin'){e.target.value=e.target.value.replace(/\D/g,'').slice(0,6);drawPin(e.target);submitPinIfReady(e.target)}});
actions.changePassword=()=>dialog('Đổi PIN / mật khẩu',field('Mật khẩu hoặc PIN hiện tại','old','','password')+select('Phương thức mới','mode',opt([['pin','PIN 6 chữ số'],['password','Mật khẩu dài (an toàn hơn)']],'pin'))+field('Mã mới','p','','password')+field('Xác nhận mã mới','confirm','','password')+'<p class="muted">PIN 6 số dễ bị dò hơn mật khẩu dài nếu người khác có bản sao mã hóa. Các bản sao cũ vẫn dùng mã cũ. Hãy dùng PIN khó đoán và giữ bản sao riêng tư.</p>',async v=>{if(v.mode==='pin'){checkPin(v.p,v.confirm);if(!confirm('PIN 6 số có mức bảo vệ thấp hơn mật khẩu dài. Tiếp tục?'))throw Error('Đã hủy')}else if(v.p.length<10||v.p!==v.confirm)throw Error('Cần mật khẩu ít nhất 10 ký tự và xác nhận đúng');if(busy||!db)throw Error('Đang lưu hoặc đã khóa');busy=true;let g=generation,expected=vaultRaw;try{await queue.catch(()=>{});await openVault(expected,v.old);let ns=crypto.getRandomValues(new Uint8Array(16)),nk=await derive(v.p,ns);if(g!==generation||!db)throw Error('Đã khóa');let snap=structuredClone(db);snap.loginMode=v.mode;snap.savedAt=new Date().toISOString();let raw=await seal(snap,nk,ns);const finishLink=await window.FinCloud?.prepareRekey(key,nk);if(g!==generation||!db)throw Error('Đã khóa');await writeVault(raw,expected,'Trước đổi PIN / mật khẩu');finishLink?.();if(g!==generation||!db){gate();return}db=snap;key=nk;salt=ns;saveState='saved';saveError='';render();showToast('Đã đổi mã mở khóa')}finally{busy=false}});

function drawPin(input){
  const cells=input.nextElementSibling?.children;
  if(!cells)return;
  Array.from(cells).forEach((el,n)=>{
    el.classList.toggle('filled',n<input.value.length);
    el.classList.toggle('current',n===input.value.length)
  });
}
function setupInputs(form){
  const fields=form.elements;
  if(fields.old && fields.p && fields.confirm && fields.mode){
    fields.old.inputMode=db.loginMode==='pin'?'numeric':'text';
    function mode(){
      const numeric=fields.mode.value==='pin';
      for(const input of [fields.p,fields.confirm]){
        input.value='';input.autocomplete='new-password';input.inputMode=numeric?'numeric':'text';
        if(numeric){input.maxLength=6;input.pattern='[0-9]{6}'}
        else {input.removeAttribute('maxlength');input.removeAttribute('pattern')}
      }
    }
    fields.mode.onchange=mode;mode();
  }
  for(const el of form.querySelectorAll('[data-money]')){
    el.addEventListener('paste',e=>{
      if(!e.clipboardData)return;
      const text=e.clipboardData.getData('text').trim().replace(/\s*(?:đ|₫|vnd)$/i,'').trim();
      e.preventDefault();
      if(!/^-?(?:\d+|\d{1,3}(?:[., ]\d{3})+)$/.test(text)||text.startsWith('-')&&+el.dataset.min>=0)
        return window.FinUI.fieldError(el,'Chỉ dán số tiền như 150.000 ₫. Dùng Nhập nhanh cho câu đầy đủ.');
      el.setRangeText(text.replace(/[., ]/g,''),el.selectionStart,el.selectionEnd,'end');
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    if(+el.dataset.min<0){
      const sign=document.createElement('button');
      sign.type='button';sign.className='sign';sign.textContent='± Đổi dấu';
      sign.onclick=()=>{el.value=el.value.startsWith('-')?el.value.slice(1):'-'+el.value;el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()};
      el.closest('label').after(sign)
    }
  }
}
function wirePreview(previous){
  const form=$('#editor'),f=form.elements;
  const box=document.createElement('small');box.className='after-spend';box.setAttribute('aria-live','polite');
  f.amount.closest('label').after(box);
  const warning=document.createElement('div');warning.className='budget-preview';warning.setAttribute('aria-live','polite');box.after(warning);
  function paint(){
    let a=db?.accounts.find(x=>x.id===f.account.value);
    warning.innerHTML=budgetPreview({type:f.type.value,category:f.category.value,date:f.date.value,amount:Number(f.amount.value.replace(/\./g,'')),id:previous.id});
    box.hidden=!a||!f.type.value||db.preferences.hide;
    if(box.hidden)return;if(isCash(a)){box.classList.remove('low');box.textContent='Tiền mặt · Không theo dõi số dư';return}
    let n=Number(f.amount.value.replace(/\./g,'')),before=balance(a);
    if(previous.id)before-=balanceFor({tx:[previous]},{...a,opening:0});
    let after=before+(['in','adjustIn'].includes(f.type.value)?n:-n);
    box.classList.toggle('low',after<0&&after<before);
    box.textContent=a.name+' · '+money(before)+(n?' → '+money(after):'')+(after<0&&after<before?' · Cần xác nhận số dư âm':'')
  }
  form.addEventListener('input',paint);form.addEventListener('change',paint);paint();
}

function ledgerAlert(){
  let count=linkIssues(db).length;
  return count?'<div class="card audit-alert"><strong>Có '+count+' dấu hiệu lệch sổ</strong><p>Đối chiếu giao dịch trước khi trả nợ hoặc tất toán thêm.</p>'+btn('audit','Kiểm tra toàn vẹn')+'</div>':''
}
function linkIssues(d){
  const issues=[];
  for(const loan of d.loans){
    const linked=d.tx.filter(t=>t.loanId===loan.id);
    const expected=new Set([loan.fundTx,...loan.payments.flatMap(p=>p.txIds||[])].filter(Boolean));
    if(linked.some(t=>!expected.has(t.id)))issues.push('Có giao dịch chưa khớp với lịch sử khoản vay '+loan.name);
    for(const p of loan.payments){
      const tx=linked.filter(t=>p.txIds?.includes(t.id));
      if(sum(tx,'adjustOut')!==p.principal||sum(tx,'out')!==p.interest)issues.push('Chênh lệch trả nợ '+loan.name)
    }
  }
  for(const x of d.deposits){
    const tx=d.tx.filter(t=>t.depositId===x.id);
    const payments=x.interestPayments||[];
    const settlement=tx.filter(t=>t.id!==x.fundTx&&!payments.some(p=>p.txId===t.id));
    if(!x.closed&&settlement.length)issues.push('Có giao dịch nhận tiền chưa khớp với sổ đang mở '+x.name);
    if(x.closed&&sum(settlement,'adjustIn')+sum(settlement,'in')!==x.actual)issues.push('Kiểm tra tiền thực nhận của sổ '+x.name);
    if(payments.reduce((s,p)=>s+p.amount,0)!==(x.paidInterest||0))issues.push('Kiểm tra tổng lãi định kỳ của sổ '+x.name)
  }
  return issues
}

// Fin Lâm 5.4.1. All limits refer to a calendar month in the transaction's local date.
const WHOLE_MONTH='__all__';
function isShopee(name){
  return /^(?:vi)?(?:shopeepay|spp|spay|sppay)$/.test(norm(name).replace(/[\s._-]+/g,''))
}
function includeShopeePay(d){
  if(!d.preferences.shopeePayInitialized){
    const existing=d.accounts.find(a=>isShopee(a.name));
    if(!existing)d.accounts.push({id:uid(),name:'ShopeePay',kind:'wallet',opening:0});
    d.preferences.shopeePayInitialized=true
  }
}
function budgetState(b,spent){
  const limit=b.limit,left=limit-spent;
  // Never round a near miss up to a reached threshold.
  const level=left<0?4:left===0?3:spent>=limit*.95?2:spent>=limit*.8?1:0;
  const label=['Trong hạn mức','Sắp chạm hạn mức','Gần hết ngân sách','Đã chạm hạn mức','Vượt ngân sách'][level];
  const pct=spent*100/limit;
  let ratio=left<0&&pct<100.1?'>100%':Math.floor(pct*10)/10+'%';
  return {b,spent,left,level,label,pct,ratio:ratio.replace('.',','),name:b.category===WHOLE_MONTH?'Cả tháng':b.category}
}
// A monthly total and category limits are independent. Count each expense once in each applicable scope.
function budgetStates(d,period,draft){
  const budgets=d.budgets.filter(b=>!period||b.month===period);
  if(!budgets.length)return [];
  const totals=new Map();
  function add(t){
    if(t.type!=='out')return;
    const m=t.date.slice(0,7);
    if(period&&m!==period)return;
    for(const k of [m,m+'|'+t.category])totals.set(k,(totals.get(k)||0)+t.amount)
  }
  for(const t of d.tx)if(!draft?.id||t.id!==draft.id)add(t);
  if(draft)add(draft);
  return budgets.map(b=>budgetState(b,totals.get(b.category===WHOLE_MONTH?b.month:b.month+'|'+b.category)||0))
}
function budgetMoney(n){return db.preferences.hide?'••••':money(n)}
function budgetRest(s){
  return s.left===0?'Đã dùng hết ngân sách':(s.left<0?'Vượt ':'Còn ')+budgetMoney(Math.abs(s.left))
}
function budgetLine(s){
  const tail=s.left>0&&!db.preferences.hide?' · '+budgetRest(s):'';
  return s.name+' · '+(s.left<0&&!db.preferences.hide?'Vượt ngân sách '+budgetMoney(-s.left)+' ('+s.ratio+')':s.label+' ('+s.ratio+')'+tail)
}
function budgetOrder(a,b){return b.level-a.level||b.pct-a.pct}
function budgetPreview(p){
  if(!db||p.type!=='out'||!Number.isSafeInteger(p.amount)||p.amount<=0||!p.date)return '';
  const states=budgetStates(db,p.date.slice(0,7),p)
    .filter(s=>s.level&&(s.b.category===WHOLE_MONTH||s.b.category===p.category)).sort(budgetOrder);
  if(!states.length)return '';
  return `<aside class="budget-alert" data-level="${states[0].level}"><strong>Sau khoản chi này</strong>${states.map(s=>'<div class="budget-detail"><span>'+esc(s.name)+' · '+esc(s.ratio)+'</span><b>'+esc(s.level===3?s.label:s.level===4?'Vượt ngân sách '+budgetMoney(-s.left):s.label+' · '+budgetRest(s))+'</b></div>').join('')}</aside>`
}
function budgetNotice(old,d){
  if(!d.budgets.length)return '';
  const previous=new Map(budgetStates(old).map(s=>[s.b.id,s]));
  const raised=budgetStates(d).filter(s=>{
    if(!s.level)return false;
    const before=previous.get(s.b.id);
    return !before||s.b.month!==before.b.month||s.b.category!==before.b.category||s.level>before.level
  }).sort(budgetOrder);
  if(!raised.length)return '';
  const first=raised[0],m=first.b.month;
  return 'Ngân sách '+m.slice(5)+'/'+m.slice(0,4)+' · '+budgetLine(first)+(raised.length>1?' · Thêm '+(raised.length-1)+' cảnh báo':'')
}
function budgetHint(s){
  const now=today();
  if(s.left<=0||s.b.month!==now.slice(0,7)||db.preferences.hide)return '';
  const days=new Date(+now.slice(0,4),+now.slice(5,7),0).getDate()-Number(now.slice(8))+1;
  return days>1?'Khoảng '+money(Math.floor(s.left/days))+'/ngày cho '+days+' ngày còn lại, kể cả hôm nay.':'Hôm nay là ngày cuối tháng.'
}
function budgetCard(s){
  const hint=budgetHint(s);
  return `<article class="budget-item" data-level="${s.level}">
    <div class="budget-head"><strong>${esc(s.name)}</strong>${btn('budget','Sửa',s.b.id)}</div>
    <div class="budget-state"><span>${esc(s.label)}</span><b>${esc(s.ratio)}</b></div>
    <div class="budget-bar" aria-hidden="true"><i style="width:${Math.min(100,s.pct)}%"></i></div>
    <div class="budget-total"><span>Đã chi <b>${budgetMoney(s.spent)}</b></span><span>Hạn mức <b>${budgetMoney(s.b.limit)}</b></span></div>
    <strong class="budget-rest">${budgetRest(s)}</strong>
    ${hint?'<small>'+esc(hint)+'</small>':''}
  </article>`
}
function budgetPanel(){
  const list=budgetStates(db,month).sort((a,b)=>Number(b.b.category===WHOLE_MONTH)-Number(a.b.category===WHOLE_MONTH)||budgetOrder(a,b));
  return `<div class="row budget-top"><h2 class="page-title">Ngân sách &amp; Mục tiêu</h2>${monthControl()}</div>
    <section class="card budget-panel"><div class="budget-head"><h3>Ngân sách tháng</h3>${btn('budget','＋ Thêm')}</div>
    ${list.length?list.map(budgetCard).join(''):'<p class="muted">Chưa có ngân sách cho tháng này.</p>'}
    <small class="budget-foot">Đặt hạn mức cho cả tháng hoặc từng danh mục. Fin Lâm nhắc từ 80% và 95%, khi chạm và khi vượt hạn mức.</small></section>`
}
function budgetHome(){
  const high=budgetStates(db,month).filter(s=>s.level).sort(budgetOrder);
  if(!high.length)return '';
  const s=high[0];
  return `<button class="budget-alert budget-home" data-page="plan" data-level="${s.level}"><span><strong>Ngân sách tháng ${esc(month.slice(5))}${high.length>1?' · '+high.length+' cảnh báo':''}</strong><span>${esc(budgetLine(s))}</span></span><b aria-hidden="true">›</b></button>`
}

// Remove only spans resolved by the parser. Keep spelling, accents, names, places and counts.
function conciseNote(text,matched,amount,type,category,signed){
  const original=text.slice(0,500);
  if(!amount||matched.length>(type==='transfer'?2:1))return original;
  const folded=norm(text);
  if(signed.length||/\b(so du|balance|sd|ghi co|ghi no|ma gd|stk)\b/.test(folded)){
    const nd=/\b(?:nd|noi dung|dien giai)\s*[:=-]?\s+(.+)/.exec(folded);
    if(!nd)return original;
    const from=nd.index+nd[0].length-nd[1].length;
    const body=text.slice(from,from+nd[1].split(/\b(?:so du|sd|balance|ma gd|ma giao dich)\b/)[0].length);
    return body.trim().replace(/[;,|. -]+$/,'').slice(0,500)||original
  }
  let chars=text.split('');
  const remove=(from,to)=>chars.fill(' ',from,to);
  for(const wallet of matched){
    const before=folded.slice(0,wallet.start);
    const prefix=before.match(/\b(?:(?:thanh toan|tra)\s+)?(?:(?:bang|qua|tu|vao|sang|den|ve|dung|voi|tren|o)\s+)?(?:(?:ngan hang|tai khoan|vi dien tu|vi|tk|the|app)\s+)?$/);
    remove(prefix?prefix.index:wallet.start,wallet.end)
  }
  const valueRe=/\b\d+(?:[.,]\d+)*(?:\s*(?:(?:trieu|tr|cu)\s*ruoi|(?:trieu|tr)(?:\s*\d{1,3}(?:\s*(?:nghin|ngan|k))?)?|nghin|ngan|k|cu|xi|vndong|vnd|dong|d|₫))?(?![a-z0-9])/g;
  for(const m of folded.matchAll(valueRe)){
    if(smartAmount(m[0])!==amount)continue;
    const from=m.index,to=from+m[0].length;
    const suffix=folded.slice(to).match(/^\s*(?:dong|vnd|₫|d)(?![a-z0-9])/);
    remove(from,to+(suffix?.[0].length||0));
    break
  }
  const withoutWallet=norm(chars.join(''));
  const dates=/\b(?:(?:vao|luc|ngay)\s+)?(?:\d{1,2}\/\d{1,2}(?:\/(?:\d{4}|\d{2}))?|(?:[01]?\d|2[0-3])(?:[:h][0-5]\d|h)(?:\s*(?:sang|chieu|toi|am|pm)(?!\s+(?:hom|qua)))?|(?:(?:sang|trua|chieu|toi|dem)\s+)?hom\s+(?:qua|nay|kia)|(?:sang|trua|chieu|toi|dem)\s+qua)\b/g;
  for(const m of withoutWallet.matchAll(dates)){
    // "ăn sáng hôm qua" describes breakfast. Do not remove "sáng".
    const meal=/\b(?:an|bua|com)\s+$/.test(withoutWallet.slice(0,m.index))&&/^(sang|trua|toi)\b/.test(m[0]);
    const from=meal?m.index+m[0].indexOf(' '):m.index;
    remove(from,m.index+m[0].length)
  }
  let note=chars.join('').replace(/\(\s*\)|\[\s*\]/g,' ').replace(/\s+/g,' ').trim();
  const trimEdges=()=>{note=note.replace(/^[\s,.:;|–—+\-→>]+|[\s,.:;|–—+\-→>]+$/g,'')};
  trimEdges();
  const strip=(re)=>{
    const part=norm(note).match(re);
    if(part)note=note.slice(part[0].length).trim();
    trimEdges()
  };
  if(type==='transfer')strip(/^(?:da )?(?:chuyen khoan|chuyen tien|chuyen|ck|nap tien|nap|rut tien|rut)\b/);
  else if(type==='in')strip(/^(?:da )?(?:nhan duoc|nhan|thu nhap|thu ve|tien vao|thu)\b/);
  else if(type==='out'&&!/^(?:đã )?trà(?:\s|$)/i.test(note)&&!/^tra (?:sua|dao|da|xanh|chanh|vai|sen|tac|thai)\b/.test(norm(note))){
    strip(/^(?:minh |toi )?(?:da |vua )?(?:chi tieu|chi phi|chi|thanh toan|tra|tieu|het)(?=\s|$|[,:;-])/);
  }
  if(type==='out'){
    if(/^chi trả(?: |$)/i.test(text))note=note.replace(/^trả\s+/i,'');
    strip(/^(?:cho |de )(?=(?:bua|an|uong|cafe|ca phe|com|pho|bun|banh|tien|do xang|gui xe|mua|ve|thue|tra sua|\d+ )\b)/);
    strip(/^tien (?=(?:an|uong|bua|ca phe|com|pho|bun|banh|tra sua|gui xe)\b)/)
  }
  note=note.replace(/\s+(?:hết|het|giá|với giá|voi gia|số tiền|so tien|bằng|bang|qua|từ|vào|lúc|luc|cho)$/i,'').trim();
  trimEdges();
  const empty=type==='transfer'?'Chuyển nội bộ':category!=='Khác'?category:type==='out'?'Chi tiêu':type==='in'?'Thu nhập':'';
  return (note||empty||original).slice(0,500)
}
function sameSmartEntry(t,p){
  return !!p.amount&&t.date===p.date&&t.type===p.type&&t.amount===p.amount&&t.account===p.account&&
    (t.to||'')===(p.to||'')&&t.category===p.category&&t.note===p.note
}

// Read-only view of the income ledger. Never book a second payment or infer
// interest from a bank balance, forecast, principal or a free-form transaction note.
const earningNames={deposit:'Tiền gửi',zalo:'ZaloPay',other:'Lãi khác'};
function earningSource(t){
  if(t.type!=='in')return '';
  if(t.yieldAuto||t.id==='yield:'+t.account+':'+t.date)return 'zalo';
  if(t.depositId)return 'deposit';
  if(t.category==='Lãi ZaloPay')return 'zalo';
  if(['Lãi tiết kiệm','Lãi tiền gửi'].includes(t.category))return 'deposit';
  if(t.category==='Lãi khác')return 'other';
  return ''
}
function readEarnings(d,period='',through=today()){
  const r={total:0,estimated:0,by:{deposit:0,zalo:0,other:0},rows:[]};
  for(const t of d.tx){
    if(t.date>through||!t.date.startsWith(period))continue;
    const source=earningSource(t);
    if(!source)continue;
    const estimate=source==='zalo'&&!!(t.yieldAuto||t.id==='yield:'+t.account+':'+t.date);
    r.by[source]+=t.amount;
    r.total+=t.amount;
    if(estimate)r.estimated+=t.amount;
    r.rows.push({source,estimate,t})
  }
  return r
}
const coinMark=()=>glyph('<ellipse cx="9" cy="6.5" rx="6.5" ry="3.4"/><path d="M2.5 6.5v8c0 1.9 2.9 3.4 6.5 3.4M2.5 10.5c0 1.9 2.9 3.4 6 3.4m7-7.4v2"/><circle cx="16" cy="15.8" r="5.7"/><path d="M16 18.4v-5.2m-2 2 2-2 2 2"/>');
const shortVN=d=>d.split('-').reverse().join('/');
function interestStrip(period=''){
  const r=readEarnings(db,period);
  const title=period?'Lãi tháng '+shortVN(period):'Lãi lũy kế';
  const detail=db.preferences.hide?'Đang ẩn số tiền':r.estimated?'Gồm lãi ZaloPay ước tính':r.total?'Đã tính vào thu nhập':'Chưa ghi nhận lãi';
  return `<button type="button" class="interest-strip" data-wide="${!db.preferences.hide&&r.total>=1000000000}" data-act="earnings" data-id="${esc(period)}" aria-haspopup="dialog">
    <span class="interest-icon">${coinMark()}</span>
    <span class="interest-title">${esc(title)}<small>${detail}</small></span>
    <strong>${budgetMoney(r.total)}</strong>${glyph('<path d="m9 6 6 6-6 6"/>')}
  </button>`
}
function earningsPlot(rows,period,through){
  if(!rows.length||db.preferences.hide)return '';
  // Use at most 42 time buckets for the chart. The total and the history always use exact amounts.
  const start=period.length===7?period+'-01':period.length===4?period+'-01-01':rows[rows.length-1].t.date;
  const until=period.length===7?period+'-'+new Date(+period.slice(0,4),+period.slice(5),0).getDate():period.length===4?period+'-12-31':through;
  const end=until<through?until:through;
  const days=Math.max(1,dayDiff(start,end)+1),n=Math.min(days,42);
  const bins=Array(n).fill(0);
  for(const {t} of rows)bins[Math.min(n-1,Math.floor(dayDiff(start,t.date)*n/days))]+=t.amount;
  const total=bins.reduce((a,b)=>a+b,0);
  if(!total||days===1)return '';
  let line='M3 65',running=0;
  bins.forEach((v,i)=>{
    running+=v;
    const x=3+294*(i+1)/n,y=65-58*running/total;
    line+=' L'+x.toFixed(2)+' '+y.toFixed(2)
  });
  return `<div class="profit-plot" aria-hidden="true"><svg viewBox="0 0 300 72" preserveAspectRatio="none">
    <defs><linearGradient id="incomeWash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
    <path d="M3 8H297M3 36H297M3 65H297" stroke="currentColor" opacity=".17" stroke-dasharray="3 5" fill="none"/>
    <path d="${line} V70 H3Z" fill="url(#incomeWash)"/>
    <path class="profit-line" d="${line}" stroke="currentColor" stroke-width="2.2" pathLength="1" stroke-linejoin="round" vector-effect="non-scaling-stroke" fill="none"/>
    <circle cx="297" cy="7" r="3" fill="currentColor"/></svg>
    <div><span>${shortVN(start)}</span><span>${shortVN(end)}</span></div></div>`
}
function profitHistory(rows,limit){
  const names=new Map(db.deposits.map(x=>[x.id,x.name]));
  return rows.slice(0,limit).map(({t,source,estimate})=>{
    const editable=!estimate&&!t.depositId&&!t.loanId&&!t.billId;
    const label=estimate?(Zalo54.valid(t.yieldDay)?'ZaloPay · Lãi ngày '+shortVN(t.yieldDay):'ZaloPay · Ước tính'):names.get(t.depositId)||(editable&&t.note)||earningNames[source];
    const edit=editable?`<button type="button" class="edit-earning" data-act="editTx" data-id="${esc(t.id)}" aria-label="Sửa khoản lãi nhập tay">Sửa</button>`:'';
    return `<div class="earning-record"><i class="src-${source}"></i><span>${esc(label)}<small>${esc(shortVN(t.date))}${estimate?(t.yieldDay?' · Dự kiến nhận':''):' · '+esc(account(t.account))}</small></span><b>+${money(t.amount)}${edit}</b></div>`
  }).join('')
}
actions.earnings=(initial='')=>{
  if(!db)return;
  const m=$('#modal'),now=today(),year=now.slice(0,4);
  const monthKey=month,options=[['','Tất cả'],[year,'Năm '+year],[monthKey,'Tháng '+shortVN(monthKey)]];
  let period=initial===monthKey?monthKey:'',filter='',limit=8;
  m.innerHTML=`<div class="profit-sheet" role="region" aria-label="Chi tiết tiền lãi"><div class="row"><h2>Tiền lãi</h2><button id="close" type="button" aria-label="Đóng chi tiết tiền lãi">×</button></div>
   <div class="profit-tabs" role="group" aria-label="Khoảng thời gian">${options.map(([key,label])=>`<button type="button" data-range="${esc(key)}">${esc(label)}</button>`).join('')}</div>
   <div id="profitBody"></div></div>`;
  const body=$('#profitBody');
  function draw(){
    for(const btn of m.querySelectorAll('[data-range]'))btn.setAttribute('aria-pressed',String(btn.dataset.range===period));
    if(db.preferences.hide){
      body.innerHTML='<div class="profit-private"><strong>Đang ẩn số tiền</strong><p>Bật hiển thị số dư bằng biểu tượng con mắt để xem chi tiết tiền lãi.</p></div>';
      return
    }
    const r=readEarnings(db,period,now);
    const rows=r.rows.filter(x=>!filter||x.source===filter).sort((a,b)=>b.t.date.localeCompare(a.t.date)||(b.t.time||'').localeCompare(a.t.time||''));
    const amount=filter?r.by[filter]:r.total;
    const title=filter?earningNames[filter]:'Tổng lãi đã ghi';
    const latestEst=rows.find(x=>x.estimate)?.t.date;
    body.innerHTML=`<div class="profit-overview"><span>${title}</span><strong aria-live="polite">${money(amount)}</strong>
      ${earningsPlot(rows,period,now)}
      <small>${amount?'Đã tính vào thu nhập'+(period?'':' đến '+shortVN(now))+'.':'Chưa có khoản lãi nào trong kỳ.'}</small>
      ${latestEst?`<small>Lãi ZaloPay ước tính đến ${esc(shortVN(latestEst))} là ${money(r.estimated)}.</small>`:''}</div>
      <div class="profit-source"><h3>Nguồn sinh lời</h3><button type="button" data-source="" aria-pressed="${!filter}">Tất cả</button></div>
      <div class="source-list">${Object.keys(earningNames).filter(k=>k!=='other'||r.by.other).map(k=>
       `<button type="button" data-source="${k}" aria-pressed="${filter===k}"><i class="src-${k}"></i><span>${earningNames[k]}</span><b>${money(r.by[k])}</b></button>`).join('')}</div>
      <div class="profit-source"><h3>Lịch sử ghi lãi</h3><small>${rows.length} khoản</small></div>
      <div id="profitRows">${profitHistory(rows,limit)||'<p class="muted">Lãi tiền gửi và lãi ví sẽ xuất hiện ở đây khi được ghi sổ.</p>'}</div>
      <button type="button" class="profit-more" ${limit>=rows.length?'hidden':''}>Xem thêm</button>
      <p class="profit-note">Chỉ tính lãi đã ghi sổ. Tiền gốc hoàn lại và lãi dự kiến khi đáo hạn được loại ra. Fin Lâm ước tính lãi ZaloPay theo số dư và lãi suất bạn đặt. Với nguồn khác, bạn có thể ghi thu theo danh mục “Lãi khác”.</p>`;
    body.querySelector('.profit-more').onclick=e=>{
      limit+=12;
      body.querySelector('#profitRows').innerHTML=profitHistory(rows,limit);
      e.currentTarget.hidden=limit>=rows.length
    }
  }
  m.querySelector('.profit-sheet').onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.id==='close'){m.close();return}
    if(b.hasAttribute('data-range')){period=b.dataset.range;filter=''}
    else if(b.hasAttribute('data-source'))filter=b.dataset.source===filter?'':b.dataset.source;
    else return;
    limit=8;draw();m.scrollTop=0
  };
  draw();
  if(!m.open)m.showModal();
  m.scrollTop=0
};

function cashCard(f,compact=false){
  // The line work is decorative, independent of the balance and the earnings data.
  const waves=Array.from({length:28},(_,i)=>`<path d="M${130+i*6} -22 C${295+i*4} ${4+i*3},${228+i*3} ${117-i*2},${415+i*2} ${149-i*3.2}"/>`).join('');
  return `<section class="card hero">
   <svg class="wallet-lines" aria-hidden="true" viewBox="0 0 400 210" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width=".85">${waves}</svg>
   <small class="net-label">Tài sản ròng</small>
   <div class="big">${money(f.net)}</div>
   <div class="cols">${mini('Tổng tài sản',f.assets)}${mini('Tổng nợ',f.debt)}</div>
   ${negativeSummary(f)}
   ${compact?'':`<div class="hero-foot"><small>Số dư khả dụng</small><strong>${money(f.liquid)}</strong></div>${quickActions()}`}
  </section>`
}
function quickActions(){
  const menu=[
    ['addTx','Giao dịch','<path d="M12 5v14M5 12h14"/>'],
    ['paste','Nhập nhanh','<path d="m10 4 2.3 6.3L19 13l-6.7 2.4L10 22l-2.5-6.6L1 13l6.5-2.7L10 4ZM19 2v6m-3-3h6"/>'],
    ['deposit','Gửi tiền','<path d="m3 9 9-6 9 6H3Zm2 3v6m5-6v6m4-6v6m5-6v6M3 21h18"/>'],
    ['reconcile','Đối soát','<path d="M20 10a8 8 0 0 0-14-3L3 10m0 0h5m-5 0V5m1 9a8 8 0 0 0 14 3l3-3m0 0h-5m5 0v5"/>']
  ];
  return '<div class="quick-actions" role="group" aria-label="Thao tác nhanh">'+menu.map(([action,label,path])=>
    `<button type="button" data-act="${action}" class="${action==='paste'?'smart-entry':''}"><span>${glyph(path)}</span>${label}</button>`
  ).join('')+'</div>'
}
function flowTiles(inc,out){
  const tile=(label,value,kind,path)=>`<div class="card metric flow-tile ${kind}"><small>${glyph(path)}${label}</small><strong>${money(value)}</strong></div>`;
  return '<div class="cols flow-tiles">'+tile('Thu nhập',inc,'incoming','<path d="M18 6 6 18M6 8v10h10"/>')+tile('Chi tiêu',out,'outgoing','<path d="M6 18 18 6M8 6h10v10"/>')+`<div class="row remainder50"><small>Thu trừ chi</small><strong class="${inc<out?'neg':'pos'}">${money(inc-out)}</strong></div></div>`
}
let lastScreen='';
function screenMotion(){
  const view=$('#view'),index=tabs.findIndex(t=>t[0]===page),before=tabs.findIndex(t=>t[0]===lastScreen);
  view.dataset.screen=page;
  view.dataset.arrive=page===lastScreen?'':before<0?'enter':index<before?'back':'next';
  lastScreen=page;
  $('#nav .active')?.setAttribute('aria-current','page');
}

window.addEventListener('DOMContentLoaded',()=>{
 if(!window.FinUI?.build541||!window.FinCloud?.build541||typeof FinLedger==='undefined'||!FinLedger.build541||typeof FinStore==='undefined'||!FinStore.build50||typeof FinSafe==='undefined'||!FinSafe.connection||!FinSafe.measure||
    typeof FinCodec==='undefined'||!window.Fin43?.build541||!window.FinCloud?.storage44){
    document.body.classList.remove('preparing50');$('#notice').textContent='Bộ tệp cập nhật chưa đủ. Hãy kiểm tra 20 tệp trên GitHub rồi mở lại. Không xóa dữ liệu trang web.';
    return
 }
 FinStore.boot().finally(()=>document.body.classList.remove("preparing50"))
},{once:true});if('serviceWorker'in navigator&&location.protocol!=='file:'){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});let controlled=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled&&!db)location.reload();controlled=true})}

const kinds52={accounts:'Ví',tx:'Giao dịch',loans:'Khoản vay',deposits:'Tiền gửi',bills:'Hóa đơn',debts:'Công nợ',recurring:'Lịch định kỳ',budgets:'Ngân sách',goals:'Mục tiêu',assets:'Tài sản'};
actions.trash52=()=>{
 const raw=vaultRaw,rows=(db.trash52||[]).filter(r=>r.at>Date.now()-2592000000).slice().reverse();
 const m=$('#modal');
 m.innerHTML='<div class="row"><h2>Thùng rác</h2><button type="button" id="close">Đóng</button></div><p class="muted">Giữ mục đã xóa trong 30 ngày. Khôi phục giao dịch sẽ tính lại số dư.</p>'+
 (rows.map(({kind,item,at},i)=>'<div class="item"><b>'+kinds52[kind]+' · '+esc(item.name||item.note||item.category||'Khoản đã xóa')+'</b><div class="row wrap"><small>'+esc(when(at))+'</small><button data-revive="'+i+'">Khôi phục</button></div></div>').join('')||'<p>Chưa có mục nào trong thùng rác.</p>')+'<p role="alert" class="neg"></p>';
 $('#close').onclick=()=>m.close();
 m.querySelectorAll('[data-revive]').forEach(b=>b.onclick=async()=>{
   const r=rows[+b.dataset.revive],{kind,item}=r;
   try{
     if(!db||raw!==vaultRaw||busy||Date.now()-r.at>=2592000000)throw Error('Hãy mở lại thùng rác để xem bản mới nhất.');
     if(db[kind].some(x=>x.id===item.id||kind==='accounts'&&norm(x.name)===norm(item.name)))throw Error('Mục này đã tồn tại.');
     if(kind==='tx'&&FinLedger.overlapsYield(item,db.tx))throw Error('Đã có lãi ZaloPay cho ngày này. Kiểm tra Lãi lũy kế trước khi khôi phục.');
     if(!confirm('Khôi phục mục này vào sổ và đồng bộ khi có mạng?'))return;
     await commit(()=>{
       db[kind].push(structuredClone(item));
       db.trash52=db.trash52.filter(x=>x.kind!==kind||x.item.id!==item.id);
       if(kind==='tx'&&db.undoTx?.tx?.id===item.id)delete db.undoTx;
       validate(db);
       if(auditData(db).length)throw Error('Kiểm tra ví nguồn và các mục liên kết trước khi khôi phục.')
     });
     if(db){m.close();showToast('Đã đưa mục này trở lại sổ.')}
   }catch(e){const err=m.querySelector('[role=alert]');if(err)err.textContent=e.message}
 });
 m.showModal();m.scrollTop=0
};
