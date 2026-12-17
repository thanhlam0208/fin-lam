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
 const bytesLabel=n=>n>=1048576?(n/1048576).toLocaleString('vi-VN',{maximumFractionDigits:2})+' MiB':Math.ceil(n/1024).toLocaleString('vi-VN')+' KiB';
 const level=p=>p>=95?95:p>=85?85:p>=70?70:0;
 let lastNotice=0,lastCloud=0;
 const warning=p=>p>=95?'Sắp hết chỗ. Xuất bản sao trước khi ghi thêm.':p>=85?'Dung lượng còn ít. Hãy kiểm tra và xuất bản sao.':p>=70?'Đã dùng trên 70%. Nên xuất bản sao.':'';
 function meter(name,used,quota,foot){
   const p=100*used/quota;
   return `<div class="capacity44"><div class="row wrap"><strong>${name}</strong><small>${p<1&&p>0?'Dưới 1':Math.floor(p)}%</small></div>
     <div class="bar"><i style="width:${Math.min(100,p)}%;background:var(--${p>=95?'red':p>=70?'amber, #e4a139':'accent'})"></i></div>
     <small>${bytesLabel(used)} / ${bytesLabel(quota)} · ${foot}</small>
     ${level(p)?'<p class="warn">'+warning(p)+'</p>':''}</div>`
 }
 async function measure(){
   const g=generation,storage=navigator.storage;
   let data=null,persisted=false;
   try{data=await storage?.estimate?.();persisted=await storage?.persisted?.()}catch{}
   if(!db||generation!==g)return;
   const q=data?.quota,u=data?.usage;
   const cp=(vaultRaw?.length||0)*100/8640000;
   if(level(cp)>lastCloud){
     lastCloud=level(cp);showToast('Gói đồng bộ ước tính · '+warning(cp))
   }
   const target=$('#estimate44');
   if(q&&Number.isFinite(u)){
     const p=u/q*100;
     if(level(p)>lastNotice){lastNotice=level(p);showToast('Bộ nhớ trang web · '+warning(p))}
     if(target)target.innerHTML=meter('Bộ nhớ trang web',u,q,'ước tính của trình duyệt')
   }else if(target)target.textContent='Trình duyệt chưa cung cấp hạn mức bộ nhớ.';
   if($('#persist44'))$('#persist44').hidden=!!persisted||!storage?.persist;
   if($('#persistence44'))$('#persistence44').textContent=persisted?'Trình duyệt đã cấp quyền lưu bền vững. Xóa dữ liệu trang web vẫn xóa sổ.':'Giữ thêm bản JSON bên ngoài trình duyệt để phòng mất máy.'
 }
 actions.persist44=async()=>{
   try{
     const ok=await navigator.storage.persist();
     if(db)showToast(ok?'Đã được cấp quyền lưu bền vững.':'Trình duyệt chưa cấp quyền. Dữ liệu vẫn dùng được.');
     await measure()
   }catch{if(db)showToast('Thiết bị chưa hỗ trợ yêu cầu này.')}
 };
 actions.before50=async()=>{
   const g=generation,v=await get('pre50');
   if(!db||generation!==g)return;
   if(!v?.raw)throw Error('Không tìm thấy bản trước khi nâng cấp.');
   download('FinLam-truoc-5.0.json',v.raw,'application/json')
 };
 actions.legacy44=async()=>{
   const g=generation,v=await FinStore.legacy();
   if(g!==generation||!db)return;
   if(!v?.raw)throw Error('Không tìm thấy sổ cũ.');
   download('FinLam-truoc-4.4.json',v.raw,'application/json')
 };
 function panel(){
   const size=vaultRaw?.length||0,rows=new Map();
   for(const t of db.tx){const y=t.date.slice(0,4);rows.set(y,(rows.get(y)||0)+1)}
   const gzip=!!vaultRaw&&JSON.parse(vaultRaw).v===2;
   setTimeout(measure,0);
   const approx=size+1024+rows.size*130;
   return `<section class="card storage44"><h3>Lưu trữ trên máy</h3><small id="saved43">${db.savedAt?'Lần lưu gần nhất · '+esc(when(db.savedAt)):'Chưa có mốc lưu'}</small>
     <div class="readout43"><small>IndexedDB · ${gzip?'Đã nén và mã hóa':'Đã mã hóa'}</small><strong>${bytesLabel(size)}</strong><small>Sổ chính · ${db.tx.length.toLocaleString('vi-VN')} bút toán, gồm cả lãi</small></div>
     <div id="estimate44"><small>Đang kiểm tra bộ nhớ…</small></div>
     ${issue?'<p class="warn">Chưa tạo được dự phòng. Hãy xuất bản sao ra Tệp.</p>':''}
     <details><summary>Chi tiết theo năm và dung lượng</summary>
     ${[...rows].sort().reverse().map(([year,n])=>'<div class="row item"><strong>'+esc(year)+'</strong><small>'+n.toLocaleString('vi-VN')+' bút toán</small></div>').join('')}
     ${gzip?meter('Gói Cloud đầy đủ ước tính',approx,8640000,'giới hạn mỗi lần gửi của app'):''}
     <p class="muted">Gói gửi có thể lớn hơn khi kèm nhiều thay đổi. Đây là ước tính của Fin Lâm. Xem mức sử dụng Firestore thực tế trong Firebase Console.</p>
     <p class="muted" id="persistence44"></p><button id="persist44" data-act="persist44" hidden>Xin quyền lưu bền vững</button>
     </details>
     <div class="row wrap">${btn('archives43','Bản sao theo lịch')}${btn('logs43','Nhật ký lỗi · '+list().length)}${FinStore.hasBefore50?.()?btn('before50','Xuất sổ trước 5.0'):''}${FinStore.hasLegacy()?btn('legacy44','Xuất sổ trước 4.4'):''}</div></section>`
 }
 window.addEventListener('pageshow',()=>{if(db)measure()});

 window.addEventListener('error',e=>{if(e.error)log('app',e.error)});
 window.addEventListener('unhandledrejection',e=>log('app',e.reason));
 return {get,put,log,show,rotate,panel,connection,measure}
})();
