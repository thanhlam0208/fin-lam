/* Encrypted generations and redacted diagnostics, local to this browser. */
'use strict';
const FinSafe=(()=>{
 const JOURNAL='finlam.error43', table='vaults';
 const codes={save:'Lỗi ghi trên máy',cloud:'Chưa đồng bộ được',backup:'Không tạo được bản dự phòng',cache:'Không lưu được mốc hợp nhất',audit:'Kiểm tra toàn vẹn',auto:'Giao dịch tự động cần kiểm tra',app:'Lỗi ứng dụng'};
 function list(){try{const a=JSON.parse(localStorage.getItem(JOURNAL));return Array.isArray(a)?a:[]}catch{return []}}
 function log(area,err){
   try{
     const raw=String(err?.code||err?.name||err||'');
     const code=/^(FL_[A-Z_]{1,24}|[A-Za-z]{1,23}Error|auth\/[a-z-]+|permission-denied|unavailable|resource-exhausted)$/.test(raw)?raw:'CHECK';
     const items=list(),at=Date.now();
     if(items[0]?.code===code&&items[0]?.area===area&&at-items[0].at<60000)return;
     localStorage.setItem(JOURNAL,JSON.stringify([{area,code,at},...items].slice(0,50)))
   }catch{}
 }
 let conn;
 async function connection(){
   if(!conn)conn=new Promise((ok,no)=>{
     const r=indexedDB.open('FinLam-archives43',1);
     r.onupgradeneeded=()=>r.result.createObjectStore(table);
     r.onblocked=()=>no(Error('blocked'));
     r.onerror=()=>no(r.error);
     r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();conn=null};ok(r.result)}
   });
   try{return await conn}catch(e){conn=null;throw e}
 }
 async function run(mode,fn){
   const database=await connection();
   return new Promise((ok,no)=>{
     const tx=database.transaction(table,mode),s=tx.objectStore(table);
     tx.onabort=()=>no(tx.error);tx.onerror=()=>no(tx.error);
     const r=fn(s);
     tx.oncomplete=()=>ok(r?.result)
   })
 }
 const get=k=>run('readonly',s=>s.get(k));
 const put=(k,value)=>run('readwrite',s=>s.put(value,k));
 const keys=async()=> (await run('readonly',s=>s.getAllKeys())).filter(k=>/^([DWM])\//.test(k)).sort().reverse();
 const spans={D:['Ngày',7],W:['Tuần',4],M:['Tháng',12]};
 let last='',issue=false;
 function rotate(raw,date=today()){
   if(!raw)return;
   const marker=date+raw.slice(0,110);
   if(last===marker)return;
   last=marker;
   const day=new Date(date+'T12:00:00').getDay();
   const labels={D:date,W:dateShift(-((day+6)%7),date),M:date.slice(0,7)};
   return run('readwrite',s=>{
     const query=s.getAllKeys();
     query.onsuccess=()=>{
       for(const type in spans){
         const id=type+'/'+labels[type],existing=query.result.filter(k=>k.startsWith(type+'/'));
         s.put({raw,at:Date.now()},id);
         [...new Set([...existing,id])].sort().reverse().slice(spans[type][1]).forEach(k=>s.delete(k))
       }
     }
   }).then(()=>{issue=false}).catch(e=>{last='';issue=true;log('backup',e);if(db)showToast('Chưa tạo được bản dự phòng theo lịch. Hãy xuất bản sao ra Tệp.')})
 }
 function show(title,content){
   const m=$('#modal');
   m.innerHTML=`<div class="row"><h2>${title}</h2><button id="close" aria-label="Đóng">×</button></div>${content}`;
   if(!m.open)m.showModal();m.scrollTop=0;$('#close').onclick=()=>m.close();return m
 }
 actions.archives43=async()=>{
   const g=generation;
   let ids;
   try{ids=await keys()}catch(e){log('backup',e);throw Error('Không đọc được IndexedDB. Hãy xuất bản JSON riêng.')}
   if(g!==generation||!db)return;
   const m=show('Bản sao theo lịch',`<p class="muted">Sổ mã hóa mới nhất khi mở hoặc lưu trong mỗi kỳ. Giữ 7 ngày, 4 tuần và 12 tháng có hoạt động trên máy này. Mở bằng mã tại thời điểm sao lưu. Xóa dữ liệu trang web sẽ xóa các bản này.</p>${Object.keys(spans).map(t=>'<h3>'+spans[t][0]+'</h3>'+ids.filter(i=>i[0]===t).map(i=>`<div class="row item wrap"><strong>${esc(dateVN(i.slice(2)))}</strong><div><button data-archive="${ids.indexOf(i)}">Xuất</button> <button data-back="${ids.indexOf(i)}">Khôi phục</button></div></div>`).join('')).join('')}`);
   m.querySelectorAll('[data-archive],[data-back]').forEach(b=>b.onclick=async()=>{
     const id=ids[+(b.dataset.archive??b.dataset.back)];
     try{
       const value=await get(id);
       if(g!==generation||!db||!b.isConnected||!m.open)return;
       if(b.dataset.back!=null)restoreDialog(value.raw);
       else download('FinLam-'+id.replace('/','-')+'.json',value.raw,'application/json')
     }catch(e){log('backup',e);if(db)alert('Không đọc được bản sao đã chọn.')}
   })
 };
 actions.logs43=()=>{
   const rows=list();
   show('Nhật ký lỗi',`<p class="muted">50 lỗi gần nhất trên thiết bị. Chỉ lưu thời điểm, nhóm và mã lỗi.</p>${rows.map(x=>`<div class="item"><strong>${esc(codes[x.area]||'Hệ thống')}</strong><br><small>${esc(when(x.at))} · ${esc(x.code)}</small></div>`).join('')||'<p>Chưa ghi nhận lỗi.</p>'}${rows.length?'<button id="clearLog43">Xóa nhật ký</button>':''}`);
   if($('#clearLog43'))$('#clearLog43').onclick=()=>{localStorage.removeItem(JOURNAL);actions.logs43()}
 };
 function panel(){
   const size=(vaultRaw?.length||0)/1024;
   return `<section class="card"><h3>Lưu trữ trên máy</h3><small id="saved43">${db.savedAt?'Lần lưu gần nhất · '+esc(when(db.savedAt)):'Chưa có mốc lưu'}</small>
    <p class="muted">Sổ mã hóa · ${Math.ceil(size).toLocaleString('vi-VN')} KiB</p>
    ${size>950||issue?'<p class="warn">Hãy xuất bản sao ra Tệp và kiểm tra dung lượng máy.</p>':''}
    <div class="row wrap">${btn('archives43','Bản sao theo lịch')}${btn('logs43','Nhật ký lỗi · '+list().length)}</div></section>`
 }
 window.addEventListener('error',e=>{if(e.error)log('app',e.error)});
 window.addEventListener('unhandledrejection',e=>log('app',e.reason));
 return {get,put,log,show,rotate,panel}
})();
