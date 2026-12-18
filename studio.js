/* Fin Lâm 5.3.1 · UI only. No remote assets, tracking or financial persistence. */
'use strict';
window.FinUI=(()=>{
 const all=(s,n=document)=>Array.from(n.querySelectorAll(s));
 const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const check='<path d="m5 12 4.5 4.5L19 7"/>';
 const close='<path d="m6 6 12 12M18 6 6 18"/>';
 const pencil='<path d="m15 5 4 4M4 20l1-5L16 4a2.8 2.8 0 0 1 4 4L9 19z"/>';
 const bin='<path d="M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7"/>';
 const shield='<path d="M12 2 4 5v6q0 6 8 11 8-5 8-11V5z"/><path d="m8 12 3 3 5-6"/>';
 const svg=p=>'<svg aria-hidden="true" class="icon50" viewBox="0 0 24 24">'+p+'</svg>';
 const art=`<svg class="art50" aria-hidden="true" viewBox="0 0 340 198">
 <defs>
 <linearGradient id="sea" x2="1" y2=".83"><stop stop-color="#afffde"/><stop offset=".42" stop-color="#54dbac"/><stop offset="1" stop-color="#178977"/></linearGradient>
 <linearGradient id="ocean" x2=".95" y2=".88"><stop stop-color="#248773"/><stop offset=".6" stop-color="#0b564e"/><stop offset="1" stop-color="#053c39"/></linearGradient>
 <linearGradient id="gold" x2=".64" y2="1"><stop stop-color="#fff0ab"/><stop offset="1" stop-color="#eba34b"/></linearGradient>
 <clipPath id="curve50"><rect x="88" y="75" width="161" height="97" rx="18"/></clipPath>
 </defs>
 <ellipse cx="171" cy="175" rx="118" ry="9" fill="#041b19" opacity=".24"/>
 <g fill="none" stroke="#7fdfc2" opacity=".28"><ellipse cx="170" cy="98" rx="149" ry="53" transform="rotate(-16 170 98)" stroke-dasharray="4 6"/><circle cx="170" cy="97" r="93" opacity=".4"/></g>
 <g transform="rotate(-15 167 95)"><rect x="91" y="28" width="154" height="102" rx="16" fill="url(#ocean)" stroke="#8fe9c6"/>
 <rect x="92" y="44" width="152" height="16" fill="#0b3a38"/><path d="M109 73h53" stroke="#73cfae" stroke-width="4" stroke-linecap="round"/></g>
 <g transform="rotate(9 165 100)"><rect x="85" y="51" width="168" height="113" rx="18" fill="url(#sea)" stroke="#aeffe9"/>
 <rect x="102" y="65" width="27" height="20" rx="5" fill="url(#gold)"/><path d="M110 65v20m10-20v20m-18-10h27" stroke="#a7713c" opacity=".65"/>
 <circle cx="215" cy="73" r="10" fill="#0f6558"/><circle cx="228" cy="73" r="10" fill="#e3fff3" opacity=".8"/></g>
 <g transform="rotate(-5 170 100)"><rect x="88" y="75" width="161" height="97" rx="18" fill="url(#ocean)" stroke="#63d6b5"/>
 <g clip-path="url(#curve50)" stroke="#7bfac9" fill="none" opacity=".38">${Array.from({length:19},(_,i)=>`<path d="M${144+i*5} 65Q${145+i*4} 122 ${234+i*5} 180"/>`).join('')}</g>
 <path d="M108 94h30m-30 9h16" stroke="#9af5d9" stroke-width="4.5" stroke-linecap="round"/>
 <rect x="211" y="109" width="43" height="28" rx="10" fill="url(#sea)" stroke="#b3ffe5"/><circle cx="224" cy="123" r="4" fill="#115548"/>
 <path d="M108 152h7m7 0h7m7 0h7" stroke="#d3fff2" stroke-width="3" stroke-linecap="round"/></g>
 <g transform="rotate(14 254 50)"><circle cx="255" cy="53" r="25" fill="#be742d"/><circle cx="254" cy="49" r="25" fill="url(#gold)" stroke="#fff8cb"/>
 <circle cx="254" cy="49" r="20" fill="none" stroke="#cd8736"/><path d="M260 36v22m-7-19h11m-4 11a6 6 0 1 0-12 0 6 6 0 1 0 12 0m-11 10h11" fill="none" stroke="#9f591f" stroke-width="3" stroke-linecap="round"/></g>
 <path d="M66 40q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13M280 123q1 12 11 13-10 1-11 13-1-12-11-13 10-1 11-13" fill="#82efc1"/><circle cx="46" cy="119" r="4" fill="#fcc978"/><circle cx="302" cy="78" r="3" fill="#9bead3"/></svg>`;
 const wallets=[['Vietcombank','vcb','VCB'],['MB Bank','mb','MB'],['TPBank','tpb','TP'],['ZaloPay','zlp','ZP'],['MoMo','momo','MoMo'],['ShopeePay','spp','SPay']];
 const form=$('#unlockForm');
 let step=0,fresh=false;
 $('#welcome50').innerHTML=art+`<h3>Sổ tiền của Lâm<span class="pos">.</span></h3>
 <p>Ghi lại từng khoản thu chi, kể cả khi mất mạng. Sổ được mã hóa và lưu ngay trên thiết bị này.</p>
 <div class="private50">${svg(shield)}<span>Chỉ đồng bộ với Firebase khi bạn bật. Hãy xuất bản sao trước khi xóa dữ liệu trình duyệt.</span></div>`;
 $('#steps50').innerHTML=`<button type="button" id="prev50" aria-label="Quay lại">${svg('<path d="m14 5-7 7 7 7"/>')}</button><div id="dots50"><i></i><i></i><i></i><i></i></div><small></small>`;
 $('#wallet50').innerHTML=`<p>Bạn có thể thêm ví và sửa số dư sau. Đây là sổ cá nhân, không kết nối với ngân hàng.</p><div class="choices50">${wallets.map(([name,id,mark],i)=>`<label><input type="checkbox" value="${name}" ${i<5?'checked':''}><span class="account-icon" data-brand="${id}"><b>${mark}</b><img class="bank-logo" src="./logo-${id}.png" hidden alt=""></span><b>${name}</b>${svg(check)}</label>`).join('')}</div><small>Tiền mặt chỉ dùng khi ghi chi, không tính vào tài sản.</small>`;
 $('#finish50').innerHTML=`<p id="picked50"></p><label class="start-option"><input type="radio" checked name="start50" value="empty"><span><b>Tạo sổ riêng</b><small>Bắt đầu với những ví vừa chọn.</small></span></label>
 <label class="start-option"><input type="radio" name="start50" value="demo"><span><b>Khám phá bằng dữ liệu mẫu</b><small>Sổ ví dụ có sẵn ví và giao dịch. Dữ liệu mẫu không tự gửi lên Cloud.</small></span></label>
 <p>Đã có sổ trên Firebase? Tạo sổ riêng, rồi vào Cài đặt để liên kết. Nếu đã có bản sao JSON, hãy mở trực tiếp bằng mã cũ.</p>`;
 $('#prev50').onclick=()=>{if(!unlocking&&fresh&&step>1)stage(step-1)};
 const theme=$('#gate').appendChild(document.createElement('button'));
 theme.type='button';theme.className='gate-theme';theme.ariaLabel='Đổi giao diện sáng tối';
 theme.innerHTML=svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>');
 function syncTheme53(){
   const color=getComputedStyle(document.body).getPropertyValue('--bg').trim();
   const meta=$('meta[name=theme-color]');
   if(meta&&meta.content!==color)meta.content=color;
   theme.setAttribute('aria-pressed',String(document.body.classList.contains('light')))
 }
 theme.onclick=()=>{document.body.classList.toggle('light');syncTheme53()};
 syncTheme53();
 function stage(n){
   step=n;
   const pin=!n||n===2;
   $('#gate').dataset.step=n;
   $('#steps50').hidden=!n;
   $('#prev50').style.visibility=n<=1?'hidden':'visible';
   $('#steps50 small').textContent=n+' / 4';
   all('#dots50 i').forEach((el,i)=>el.classList.toggle('active',i<n));
   $('#credentials50').hidden=!pin;
   $('#welcome50').hidden=n!==1;$('#wallet50').hidden=n!==3;$('#finish50').hidden=n!==4;
   $('#gateTitle').textContent=['Mừng Lâm trở lại','Chào Lâm','Bảo vệ sổ của bạn','Chọn ví thường dùng','Sẵn sàng ghi chép'][n];
   $('#gateTitle').hidden=n===1;
   $('#codeHelp').hidden=!pin;
   $('#recoverGate').hidden=n===2||n===3;
   $('#goUnlock').textContent=['Mở khóa','Bắt đầu','Tiếp tục','Tiếp tục','Mở sổ'][n];
   form.noValidate=n>0;
   $('#notice').textContent='';
   if(n===4)$('#picked50').textContent=selected().length+' ví đã chọn · '+selected().join(', ');
   if(n)window.scrollTo(0,0);
 }
 function selected(){return all('#wallet50 input:checked').map(x=>x.value)}
 function gate(){
   syncTheme53();
   fresh=!FinStore.peek();
   $('#password').value='';drawPin($('#password'));
   $('#demoStart').checked=false;
   $('#finish50 input').checked=true;
   $('#passwordConfirm').value='';drawPin($('#passwordConfirm'));
   stage(fresh?1:0)
 }
 function entered(){fresh=false;$('#demoStart').checked=false;$('#pinAck').checked=false;drawPin($('#password'));drawPin($('#passwordConfirm'))}
 function advance(){
   if(!fresh||FinStore.peek())return false;
   let err='';
   if(step===2||step===4){
     const p=$('#password').value,c=$('#passwordConfirm').value;
     try{
       if($('#loginMode').value==='pin'){
         checkPin(p,c);
         if(!$('#pinAck').checked)throw Error('Hãy đọc và xác nhận lưu ý về PIN trước khi tiếp tục.')
       }else if(p.length<10||p!==c)throw Error('Dùng ít nhất 10 ký tự và nhập trùng khớp ở cả hai ô.')
     }catch(e){err=e.message;if(step===4)stage(2)}
   }
   if(step===3&&!selected().length)err='Hãy chọn ít nhất một ví để bắt đầu.';
   if(err){$('#notice').textContent=err;return true}
   if(step<4){document.activeElement?.blur();stage(step+1);return true}
   $('#demoStart').checked=$('#finish50 input[value=demo]').checked;
   return false
 }
 function choose(d){
   const chosen=selected();
   d.accounts=d.accounts.filter(a=>isCash(a)||chosen.includes(a.name));
   d.theme=document.body.classList.contains('light')?'light':'dark'
 }
 form.addEventListener('input',()=>{
   if(step!==2||!fresh)return;
   const c=$('#passwordConfirm').value;
   $('#notice').textContent=c&&!$('#password').value.startsWith(c)?'Hai mã chưa khớp. Kiểm tra lại ô xác nhận nhé.':''
 });
 for(const img of all('#wallet50 img')){
   const show=()=>{if(img.naturalWidth){img.hidden=false;img.previousElementSibling.hidden=true}};
   img.addEventListener('load',show);if(img.complete)show()
 }
 const emptyArt=`<svg viewBox="0 0 132 84" width="132" height="84" aria-hidden="true">
 <ellipse cx="66" cy="72" rx="54" ry="6" fill="currentColor" opacity=".1"/>
 <g transform="rotate(-10 63 42)"><rect x="30" y="14" width="53" height="55" rx="9" fill="#21937b"/></g>
 <g transform="rotate(8 71 37)"><rect x="45" y="9" width="51" height="60" rx="8" fill="#b9f6dc"/><path d="M55 24h18m-18 10h30M55 44h22" stroke="#26816e" stroke-width="4" stroke-linecap="round"/></g>
 <circle cx="91" cy="57" r="16" fill="#ffd382" stroke="#c18b36"/><path d="M84 57h14m-7-7v14" stroke="#875414" stroke-width="3" stroke-linecap="round"/><path d="m15 39 3 7 7 2-7 3-3 6-2-6-7-3 7-2zM110 9l3 7 7 3-7 2-3 7-2-7-7-2 7-3z" fill="currentColor"/></svg>`;
 const icons={
  'Ăn uống':'<path d="M4 3v5q0 3 3 3t3-3V3M7 3v18m12 0V3q-5 2-5 11h5"/>',
  'Di chuyển':'<path d="m4 11 2-6h12l2 6v8H4zm0 0h16m-13 4h1m8 0h1M6 19v2m12-2v2"/>',
  'Mua sắm':'<path d="M5 7h14l1 14H4zM9 10V6a3 3 0 0 1 6 0v4"/>',
  'Hóa đơn':'<path d="M5 3h14v18l-4-2-3 2-3-2-4 2zm4 5h6m-6 5h4"/>',
  'Lương':'<rect x="3" y="6" rx="3" width="18" height="14"/><path d="M9 6V3h6v3M3 11q9 6 18 0M12 13v3"/>'
 };
 function editable(t){return !t.yieldAuto&&!t.loanId&&!t.billId&&!t.depositId&&!db.deposits.some(x=>x.fundTx===t.id)}
 function rows(ts){
   if(!ts.length){
     const filtered=page==='tx'&&Object.values(txFilter).some(Boolean);
     return '<div class="empty50">'+emptyArt+'<b>'+(filtered?'Chưa thấy giao dịch phù hợp':page==='tx'&&month!==today().slice(0,7)?'Tháng này chưa có giao dịch':'Bắt đầu từ một khoản nhỏ')+'</b><small>'+(filtered?'Thử bỏ bớt bộ lọc hoặc đổi tháng.':'Thử ghi “Ăn sáng 35k bằng MB” để xem dòng tiền của bạn.')+'</small>'+(filtered?btn('resetFilter50','Bỏ bộ lọc'):btn('paste','Nhập nhanh'))+'</div>'
   }
   const now=today(),yesterday=dateShift(-1),monday=dateShift(-((new Date().getDay()+6)%7));
   let group='';
   return sorted(ts).map(t=>{
     const day=t.date===now?'Hôm nay':t.date===yesterday?'Hôm qua':t.date>=monday&&t.date<now?'Tuần này':dateVN(t.date);
     const divider=group!==day?'<h4>'+esc(day)+'</h4>':'';
     group=day;
     const info=[day==='Tuần này'?dateVN(t.date).slice(0,5):'',t.time,account(t.account)+(t.type==='transfer'?' → '+account(t.to):'')].filter(Boolean).join(' · ');
     const plus=['in','adjustIn'].includes(t.type),move=t.type==='transfer',kind=move?'move':plus?'credit':'debit';
     const id=esc(t.id),edit=editable(t),title=t.note||t.category||(move?'Chuyển nội bộ':'Điều chỉnh');
     const path=move?'<path d="M3 8h17l-4-4m5 12H4l4 4"/>':icons[t.category]||(plus?'<path d="M18 6 6 18M6 8v10h10"/>':'<path d="M6 18 18 6M8 6h10v10"/>');
     return divider+`<div class="entry50" data-entry="${id}" data-swipe="${edit}">
       ${edit?`<div class="tools50" inert><button data-act="editTx" data-id="${id}">Sửa</button><button data-act="swipeDelete" data-id="${id}">Xóa</button></div>`:''}
       <button type="button" class="front50 ${kind}" ${edit?'data-act="editTx" data-id="'+id+'"':'data-act="linked50"'}><span class="symbol50">${svg(path)}</span>
         <span class="note50"><b>${esc(title)}</b><small>${esc(info)}</small>${t.tags?'<small>'+esc(t.tags)+'</small>':''}</span>
         <b class="value50">${move?'↔ ':plus?'+':'−'}${money(t.amount)}</b>${edit?'':svg('<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>')}</button>
       ${edit?'<button type="button" class="options52" aria-label="Sửa hoặc xóa · '+esc(title)+'" title="Sửa hoặc xóa">'+svg('<path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.6" stroke-linecap="round"/>')+'</button>':''}</div>`
   }).join('')
 }
 actions.resetFilter50=()=>{txFilter={q:'',category:'',account:'',type:''};render()};
 actions.linked50=()=>toast('Giao dịch liên kết được quản lý tại khoản vay, hóa đơn hoặc tiền gửi.','info');
 // Validate after the VND formatter, including hidden advanced fields on submit.
 let errorIndex=0;
 function fieldError(el,msg){
   if(!el?.closest('label'))return;
   let hint=el.closest('label').querySelector('.hint50');
   if(!msg&&!hint)return;
   if(!hint){
     hint=document.createElement('small');hint.id='error50-'+ ++errorIndex;hint.className='hint50';
     hint.setAttribute('aria-live','polite');el.closest('label').append(hint);
     el.setAttribute('aria-describedby',hint.id)
   }
   hint.textContent=msg;hint.hidden=!msg;el.setAttribute('aria-invalid',String(!!msg))
 }
 function validateOne(el){
   if(!el||!el.matches('input,textarea,select')||el.disabled)return true;
   const f=el.form?.elements,v=el.value.trim();
   let err='';
   if(el.required&&!v)err='Vui lòng điền mục này.';
   else if(el.dataset.money){
     const n=Number(v.replaceAll('.',''));
     if(!/^-?\d+(?:\.\d{3})*$/.test(v)||!Number.isSafeInteger(n)||n<Number(el.dataset.min)||n>9000000000000)
       err='Nhập số tiền từ '+money(+el.dataset.min)+' đến 9.000 tỷ ₫.'
   }else if(!el.validity.valid)err=el.validationMessage||'Kiểm tra giá trị này.';
   else if(el.name==='date'&&el.form?.querySelector('#destination')&&v>today())err='Chọn hôm nay hoặc ngày đã qua.';
   else if(el.name==='to'&&el.form?.querySelector('#destination')&&f.type.value==='transfer'&&(!v||v===f.account.value))err='Chọn ví nhận khác ví gửi.';
   else if(el.name==='end'&&f.start?.value&&v&&v<=f.start.value)err='Chọn ngày sau ngày gửi.';
   else if(el.name==='stop'&&v&&v<f.start?.value)err='Ngày kết thúc cần từ ngày bắt đầu trở đi.';
   else if(el.name==='confirm'&&f.old&&v!==f.p.value)err='Xác nhận chưa trùng với mã mới.';
   fieldError(el,err);return !err
 }
 function valid(f){
   const bad=all('input,select,textarea',f).filter(el=>!validateOne(el));
   if(!bad.length)return true;
   const d=bad[0].closest('details');if(d)d.open=true;
   bad[0].focus();bad[0].scrollIntoView({block:'center'});return false
 }
 function formError(msg){
   let area=$('#editor .error50');
   if(!area)return toast(msg,'error');
   area.textContent=msg;area.hidden=false;area.scrollIntoView({block:'nearest'})
 }
 function prepareForm(title){
   const f=$('#editor'),els=f.elements,submit=f.querySelector('button[type=submit]');
   f.noValidate=true;
   const error=document.createElement('p');
   error.className='error50';error.setAttribute('role','alert');error.hidden=true;submit.parentElement.before(error);
   $('#close').setAttribute('aria-label','Đóng');
   if(title==='Giao dịch'){
     f.classList.add('txForm50');
     const amount=els.amount.closest('label');
     f.prepend(amount);amount.className='amount50';
     const extra=document.createElement('details');
     extra.innerHTML='<summary>Ngày, giờ và thẻ</summary><div class="cols"></div>';
     extra.className='advanced50';extra.open=els.date.value!==today()||!!els.tags.value;
     submit.parentElement.before(extra);
     for(const name of ['date','time'])extra.lastChild.append(els[name].closest('label'));
     extra.append(els.tags.closest('label'));
     submit.textContent=$('#delete')?'Lưu thay đổi':'Lưu giao dịch';
     els.date.max=today();
   }
   f.addEventListener('focusout',e=>validateOne(e.target));
   f.addEventListener('input',e=>{
     error.hidden=true;
     queueMicrotask(()=>{
       if(!f.isConnected)return;
       validateOne(e.target);
       if(f.querySelector('#destination')&&['type','account'].includes(e.target.name))validateOne(els.to);
       if(e.target.name==='start'&&els.end?.value)validateOne(els.end)
     })
   })
 }
 function askDelete(title,detail=''){
   const box=$('#ask50'),g=generation,raw=vaultRaw;
   if(!db||box.open||busy)return Promise.resolve(false);
   const tx=title==='Giao dịch',label=tx?'giao dịch':title==='Tài khoản'?'ví':title.toLocaleLowerCase('vi');
   box.innerHTML=`<div class="delete-icon">${svg(bin)}</div><h2 id="askTitle">Xóa ${esc(label)} này?</h2>
    ${detail?'<strong>'+esc(detail)+'</strong>':''}<p>${tx?'Số dư và báo cáo sẽ cập nhật. Bạn có thể hoàn tác lần xóa giao dịch gần nhất.':'Thao tác này sẽ xóa mục đã chọn khỏi sổ của bạn.'}</p><div class="cols"><button autofocus id="cancel50">Giữ lại</button><button id="yes50">Xóa</button></div>`;
   return new Promise(ok=>{
     box.returnValue='';
     $('#cancel50').onclick=()=>box.close('cancel');$('#yes50').onclick=()=>box.close('yes');
     box.addEventListener('close',()=>{
       const yes=box.returnValue==='yes'&&db&&generation===g&&raw===vaultRaw;
       box.replaceChildren();ok(!!yes)
     },{once:true});
     box.showModal()
   })
 }
 actions.swipeDelete=async id=>{
   const t=db.tx.find(x=>x.id===id);
   dismissRow();
   if(!t||!editable(t))return;
   if(await askDelete('Giao dịch',t.note||t.category))await remove('tx',id)
 };
 const vibrate=()=>{try{if(!reduce())navigator.vibrate?.(12)}catch{}};
 let toastRun53=0;
 function dismissToast53(n,dx=0,dy=0){
   if(!n||n.hidden)return;
   const token=++toastRun53;
   clearTimeout(toastTimer);
   const done=()=>{if(token===toastRun53){n.hidden=true;n.style.translate='';n.style.opacity=''}};
   if(reduce()){done();return}
   const x=Math.abs(dx)>Math.abs(dy)?Math.sign(dx)*Math.max(64,Math.abs(dx)):0;
   const y=x?0:(dy<0?-36:28);
   n.animate([{translate:n.style.translate||'0 0',opacity:n.style.opacity||1},
    {translate:x+'px '+y+'px',opacity:0}],{duration:150,easing:'ease-out'}).finished.then(done,done)
 }
 function toast(msg,kind){
   if(!db)return;
   const n=$('#toast32');
   toastRun53++;
   n.getAnimations?.().forEach(a=>a.cancel());
   n.style.translate='';n.style.opacity='';
   kind=kind||(/lỗi|chưa thể|thất bại|chưa lưu|không thể/i.test(msg)?'error':/ngân sách|cảnh báo|kiểm tra lại/i.test(msg)?'warning':/^Đã/.test(msg)?'ok':'info');
   const undo=msg==='Đã xóa giao dịch.'&&db.undoTx;
   if(msg.startsWith('Ngân sách ')&&msg.includes('Vượt ngân sách'))msg=msg.replace('Vượt ngân sách ','Bạn đã chi vượt ');
   n.dataset.tone=kind;
   if(kind==='goal'){vibrate();kind='ok'}
   n.innerHTML=svg(kind==='ok'?check:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4v-.5"/>')+'<span>'+esc(msg)+'</span><button type="button" aria-label="Đóng thông báo">'+svg(close)+'</button>';
   n.querySelector('button').onclick=()=>dismissToast53(n);
   if(undo){
     const b=document.createElement('button');b.textContent='Hoàn tác';b.className='undo51';
     const id=db.undoTx.tx.id;
     b.onclick=()=>{if(db?.undoTx?.tx.id===id&&!busy)actions.undo().catch(e=>toast(e.message,'error'))};
     n.querySelector('span').after(b)
   }
   n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>dismissToast53(n),undo?6500:kind==='ok'?2800:5200);
   if(!reduce()){
     n.animate([{opacity:0,translate:'0 12px',scale:'.98'},{opacity:1,translate:'0 0',scale:'1'}],{duration:235,easing:'cubic-bezier(.2,.85,.28,1.08)'});
     if(kind==='ok')n.querySelector('svg')?.animate([{scale:'.72'},{scale:'1.1',offset:.65},{scale:'1'}],{duration:270})
   }
   if(kind==='ok'&&/giao dịch|ghi vào sổ|thêm ví|đối soát|thêm công nợ/i.test(msg)){
     vibrate();
     if(!reduce()){
       const saved=msg.includes('công nợ')?$('#view [data-act=debt]:not([data-id])')?.closest('.card'):
         msg.includes('thêm ví')?$('.wallet51')||all('.account-row').at(-1):
         msg.includes('đối soát')?$('.hero-foot')||$('.hero'):
         $('#view .entry50.in53')||$('.hero');
       saved?.animate?.([{scale:'.98'},{scale:'1.012',offset:.6},{scale:'1'}],
         {duration:300,easing:'cubic-bezier(.16,.8,.27,1)'})
     }
   }
 }
 let previous=new Map(),lastPage='',animation=0;
 function animate(){
   cancelAnimationFrame(animation);
   if(!db||db.preferences.hide){previous.clear();return}
   const next=new Map(),updates=[];
   for(const sel of ['.hero .big','.hero .metric:first-child strong','.hero .metric:last-child strong','.hero-foot strong','.incoming strong','.outgoing strong','.remainder50 strong','.interest-strip strong']){
     const el=$('#view '+sel);
     if(!el)continue;
     const value=Number(el.textContent.replace(/[^\d-]/g,'')),was=previous.get(sel);
     if(sel==='.hero .big')el.classList.toggle('compact53',String(value).length>10);
     next.set(sel,value);
     if(was!=null&&was!==value&&Number.isSafeInteger(value))updates.push({el,value,was,final:el.textContent})
   }
   previous=next;
   if(!updates.length||reduce())return;
   // Hold the final amount's footprint so the privacy button stays put.
   for(const u of updates){const rect=u.el.getBoundingClientRect();u.width=rect.width;u.height=rect.height}
   for(const u of updates){
     const {el,width,height,was,value}=u;
     // If the old amount was wider, cross-fade to the final value rather than move the row.
     u.fade=money(was).length>money(value).length;
     if(u.fade){el.animate([{opacity:.5},{opacity:1}],{duration:230});continue}
     el.style.minInlineSize=width+'px';el.style.minBlockSize=height+'px'
   }
   const start=performance.now(),g=generation;
   function frame(now){
     if(!db||generation!==g||db.preferences.hide)return;
     const p=Math.max(0,Math.min(1,(now-start)/380));
     for(const {el,value,was,final,fade} of updates)if(!fade&&el.isConnected)el.textContent=p===1?final:money(Math.round(value+(was-value)*(1-p)**3));
     if(p<1)animation=requestAnimationFrame(frame);
     else for(const {el} of updates){el.style.minInlineSize='';el.style.minBlockSize=''}
   }
   animation=requestAnimationFrame(frame)
 }
 function inserted(id){
   if(reduce()||!['tx','home'].includes(page))return;
   const row=all('#view [data-entry]').find(el=>el.dataset.entry===id);
   row?.classList.add('in53')
 }
 function afterRender(){
   const v=$('#view');

   const active=$('#nav button.active');
   if(active&&lastPage!==page){
     const current=active.getBoundingClientRect().left;
     if(lastPage!==page&&navX!=null&&!reduce()){
       const dot=document.createElement('i');dot.className='track51';active.prepend(dot);
       dot.animate([{transform:'translateX('+(navX-current)+'px)'},{transform:'translateX(0)'}],{duration:390,easing:'cubic-bezier(.2,.94,.22,1.12)'})
     }
     navX=current
   }else if(!active)navX=null;
   dismissRow();
   $('#settings50').setAttribute('aria-pressed',String(page==='settings'));
   $('#nav [data-page=plan]').setAttribute('aria-label','Ngân sách & Mục tiêu');
   $('#nav [data-page=wealth]').setAttribute('aria-label','Ví & Tài sản');
   if(page==='settings')v.insertAdjacentHTML('afterbegin',sectionTitle('FIN LÂM · '+VERSION,'Cài đặt'));
   all('#view h2').filter(x=>x.textContent==='Cài đặt'&&!x.classList.contains('page-title')).forEach(x=>x.remove());
   if(lastPage!==page){
     previous.clear();
     if(!reduce()&&lastPage)Array.from(v.children).slice(0,7).forEach((el,i)=>el.animate([{opacity:.2,transform:'translateY(13px) scale(.987)'},{opacity:1,transform:'none'}],{duration:300,delay:i*14,fill:'backwards',easing:'cubic-bezier(.19,.8,.23,1.03)'}));
   }
   lastPage=page;animate();
   syncTheme53()
 }
 function reset(){
   lastPage='';previous.clear();cancelAnimationFrame(animation);
   const box=$('#ask50');if(box.open)box.close('cancel');
   clearTimeout(toastTimer);cancelGesture();dismissRow();
   $('#pull50').hidden=true;
 }
 let gesture,opened,blockClick=0,hold;
 function dismissRow(){
   if(!opened)return;
   opened.classList.remove('revealed');
   opened.querySelector('.summary52')?.remove();
   opened.querySelector('.tools50').inert=true;opened=null
 }
 function revealRow(entry){
   if(!entry?.isConnected)return;
   dismissRow();opened=entry;entry.classList.add('revealed');
   // Keep the selected expense recognizable even on a narrow phone.
   const front=entry.querySelector('.front50'),summary=document.createElement('span');
   summary.className='summary52';summary.setAttribute('aria-hidden','true');
   for(const selector of ['.note50 b','.value50']){
     const part=document.createElement('span');
     part.textContent=front.querySelector(selector).textContent;
     summary.append(part)
   }
   front.append(summary);
   entry.querySelector('.tools50').inert=false
 }
 function cancelGesture(){
   clearTimeout(hold);
   if(gesture?.front){gesture.entry.classList.remove('armed51');gesture.front.style.transform='';gesture.front.classList.remove('drag')}
   if(gesture?.toast){
     const n=gesture.toast;
     if(n.style.translate&&!reduce())n.animate([{translate:n.style.translate,opacity:n.style.opacity},{translate:'0 0',opacity:1}],{duration:190,easing:'cubic-bezier(.2,.9,.3,1)'});
     n.style.translate='';n.style.opacity=''
   }
   gesture=null
 }
 const cloud=$('#cloudBadge');
 cloud.setAttribute('role','button');cloud.tabIndex=0;
 cloud.onclick=()=>{if(db){$('#settings50').click();$('#cloudPanel')?.scrollIntoView({block:'nearest'})}};
 cloud.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();cloud.click()}};
 const shortcuts={home:'paste',tx:'addTx',stats:'csv43',plan:'budget',wealth:'deposit'};
 document.addEventListener('pointerdown',e=>{
   if(!db||e.button!==0||!e.isPrimary||$('#modal').open||$('#ask50').open)return;
   const target=e.target,entry=target.closest('.entry50[data-swipe=true]'),nav=target.closest('#nav button');
   if(opened&&opened!==entry)dismissRow();
   if(target.closest('.tools50'))return;
   cancelGesture();
   const g=gesture={start:e.timeStamp,x:e.clientX,y:e.clientY,id:e.pointerId,entry,front:entry?.querySelector('.front50'),was:entry===opened,toast:target.closest('#toast32')};
   if(nav)hold=setTimeout(()=>{
     if(gesture!==g||!db||!nav.isConnected)return;
     blockClick=performance.now()+620;cancelGesture();vibrate();
     const act=nav.id==='fab531'?'paste':shortcuts[nav.dataset.page];
     if(act==='csv43'){page='stats';render();$('.insight43')?.scrollIntoView({block:'start'});return}
     Promise.resolve(actions[act]?.()).catch(e=>toast(e.message,'error'))
   },500)
 });
 document.addEventListener('pointermove',e=>{
   const g=gesture;if(!g||e.pointerId!==g.id)return;
   const dx=e.clientX-g.x,dy=e.clientY-g.y;
   if(Math.max(Math.abs(dx),Math.abs(dy))<5)return;
   clearTimeout(hold);
   if(g.toast){
     if(g.toast.hidden)return;
     try{if(!g.toast.hasPointerCapture?.(e.pointerId))g.toast.setPointerCapture?.(e.pointerId)}catch{}
     if(!reduce()){
       g.toast.style.translate=(dx*.56)+'px '+(dy*.56)+'px';
       g.toast.style.opacity=String(Math.max(.45,1-Math.hypot(dx,dy)/235))
     }
     return
   }
   if(!g.front||(!g.drag&&Math.abs(dy)>Math.abs(dx)*1.16)){cancelGesture();return}
   if(!g.drag){try{g.front.setPointerCapture?.(e.pointerId)}catch{}g.drag=true;g.front.classList.add('drag')}
   const raw=dx-(g.was?128:0),ready=g.was?dx<30:raw<=-32;

   if(ready!==!!g.ready){if(ready&&!g.was)vibrate();g.ready=ready;g.entry.classList.toggle('armed51',ready)}
   const pull=x=>16*(1-Math.exp(-x/52));
   g.front.style.transform='translateX('+(raw< -128?-128-pull(-128-raw):raw>0?pull(raw):raw)+'px)'
 });
 document.addEventListener('pointerup',e=>{
   const g=gesture;if(!g||g.id!==e.pointerId)return;
   const dx=e.clientX-g.x,dy=e.clientY-g.y;
   if(g.toast&&(Math.abs(dx)>32||Math.abs(dy)>32)){
     dismissToast53(g.toast,dx,dy);g.toast=null
   }
   if(g.front&&(g.drag||g.was||Math.abs(dx)>=16&&Math.abs(dx)>Math.abs(dy))){
     blockClick=performance.now()+190;
     const flick=dx<=-16&&e.timeStamp-g.start<180;
     if(g.was?g.drag&&dx<30:dx<=-32||flick){
       if(opened!==g.entry)revealRow(g.entry)
     }else dismissRow()
   }
   cancelGesture()
 });
 document.addEventListener('pointercancel',cancelGesture);
 $('#view').addEventListener('touchmove',e=>{
   if(gesture?.front&&gesture.drag&&e.cancelable&&e.touches.length===1)e.preventDefault()
 },{passive:false});
 
 document.addEventListener('click',e=>{
   if(performance.now()<blockClick&&e.detail&&e.target.closest('#nav,.front50,.options52')){
     e.preventDefault();e.stopImmediatePropagation();blockClick=0;return
   }
   if(e.target.closest('.tools50 [data-act=editTx]'))dismissRow();
   const more=e.target.closest('.options52');
   if(db&&more){
     revealRow(more.closest('.entry50'));
     if(!e.detail)opened?.querySelector('.tools50 button')?.focus({preventScroll:true})
   }
 },true);
 document.addEventListener('contextmenu',e=>{if(e.target.closest('#nav'))e.preventDefault()});
 // A refresh never reloads the page or discards a draft.
 let pull=null,hidePull;
 document.addEventListener('touchstart',e=>{
   pull=db&&scrollY<=1&&!$('#modal').open&&!$('#ask50').open&&e.touches.length===1&&e.target.closest('#app')&&!e.target.closest('button,input,select')?e.touches[0]:null
 },{passive:true});
 document.addEventListener('touchmove',e=>{
   if(!pull||!db)return;
   const p=e.touches[0],dy=p.clientY-pull.clientY;
   if(Math.abs(p.clientX-pull.clientX)>36||dy<0||scrollY>3){pull=null;$('#pull50').hidden=true;return}
   const n=$('#pull50');n.hidden=dy<24;n.textContent=dy>85?'Thả để cập nhật':'Kéo xuống để cập nhật'
 },{passive:true});
 document.addEventListener('touchcancel',()=>{pull=null;$('#pull50').hidden=true});
 document.addEventListener('touchend',e=>{
   if(!pull||!db)return;
   const dy=e.changedTouches[0].clientY-pull.clientY;pull=null;$('#pull50').hidden=true;
   if(dy<=85||busy||$('#modal').open)return;
   vibrate();render();window.Fin43.runDaily();window.FinCloud?.refresh?.()
 });
 const viewport=window.visualViewport;
 function fit(){
   if(!viewport)return;
   const root=document.documentElement;
   root.style.setProperty('--vh50',viewport.height+'px');
   root.style.setProperty('--kb50',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
 }
 viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);fit();
 document.addEventListener('focusin',e=>{
   const el=e.target;
   if(el.closest('dialog')&&el.matches('input,textarea,select'))setTimeout(()=>{
     if(el.isConnected&&el===document.activeElement)el.scrollIntoView({block:'nearest'})
   },280)
 });
 let navX=null;
 async function collapse(id){
   if(reduce())return;
   const row=all('#view [data-entry]').find(el=>el.dataset.entry===id);
   if(!row)return;
   const modal=$('#modal');
   if(modal.open&&modal.querySelector('.txForm50'))modal.close();
   const pixels=row.offsetHeight+'px';
   const a=row.animate([{height:pixels,opacity:1,transform:'none'},
     {height:pixels,opacity:0,transform:'translateX(-16px)',offset:.38},
     {height:'0px',opacity:0,transform:'translateX(-16px)'}],
     {duration:296,easing:'cubic-bezier(.21,.62,.28,1)',fill:'forwards'});
   await a.finished.catch(()=>{})
 }
 function pulse51(){
   const now=today(),from=dateShift(-6),prior=dateShift(-13);
   const due=[...upcoming(),...db.debts.filter(x=>x.amount>0&&x.due).map(x=>({date:x.due,kind:'Công nợ'}))]
     .filter(x=>x.date&&dayDiff(now,x.date)<=7).sort((a,b)=>a.date.localeCompare(b.date))[0];
   let hint='',target='stats',trend='M3 17l6-6 4 4 8-9m-6 0h6v6';
   if(due){
     const d=dayDiff(now,due.date);
     const name=due.kind.toLocaleLowerCase('vi');
     hint=d<0?due.kind+' đã quá hạn '+(-d)+' ngày':d===0?due.kind+' đến hạn hôm nay':d===1?due.kind+' đến hạn ngày mai':'Còn '+d+' ngày đến hạn '+name;
     target='plan';trend='M5 5h14v15H5zM5 10h14M9 3v4m6-4v4'
   }else if(!db.preferences.hide){
     let recent=0,last=0;
     for(const t of db.tx)if(t.type==='out'&&t.date>=prior&&t.date<=now){
       if(t.date>=from)recent+=t.amount;else last+=t.amount
     }
     const delta=last?Math.abs(recent-last)*100/last:0;
     hint=last?(recent===last?'Chi 7 ngày qua bằng 7 ngày trước':('Chi 7 ngày qua '+(recent>last?'tăng ':'giảm ')+(delta<.1?'dưới 0,1':delta.toLocaleString('vi-VN',{maximumFractionDigits:1}))+'% so với 7 ngày trước')):recent?'Bạn đã chi '+money(recent)+' trong 7 ngày qua.':'Chưa ghi khoản chi nào trong 7 ngày qua.';
     if(last>recent)trend='M3 7l6 6 4-4 8 9m-6 0h6v-6'
   }
   return hint?'<button class="pulse51" data-page="'+target+'">'+svg('<path d="'+trend+'"/>')+'<span>'+esc(hint)+'</span>'+svg('<path d="m9 6 6 6-6 6"/>')+'</button>':''
 }
 // Keep the platform focus trap and accessibility semantics behind the touch sheet.
 for(const box of [$('#modal'),$('#ask50')]){
   let drag=null,dirty=false,ignore=0;
   const wide=()=>matchMedia('(min-width:621px)').matches;
   const settle=()=>{
     box.style.removeProperty('transform');box.classList.remove('moving51','armed53');drag=null
   };
   function dismiss(){
     if(busy||window.FinCloud?.active()&&box.querySelector('.cloud-form'))return;
     if(dirty&&!confirm('Bỏ các thay đổi chưa lưu?'))return;
     if(box.querySelector('#cloudRecovery')&&!confirm('Bạn đã cất mã khôi phục chưa? Đóng sẽ hủy bước thiết lập này.'))return;
     box.close('cancel')
   }
   function mount(){
     if(!box.open||box.querySelector('.handle51'))return;
     settle();dirty=false;box.classList.remove('full51');
     const h=document.createElement('button');h.type='button';h.className='handle51';h.setAttribute('aria-label','Kéo xuống để đóng hoặc chạm để đổi chiều cao');
     box.prepend(h);
     h.onclick=()=>{if(performance.now()>ignore)box.classList.toggle('full51')};
     h.onpointerdown=e=>{
       if(!e.isPrimary||e.button!==0)return;
       if(busy||drag)return;
       try{h.setPointerCapture(e.pointerId)}catch{}
       drag={start:e.timeStamp,y:e.clientY,id:e.pointerId,points:[[e.timeStamp,e.clientY]],distance:Math.min(144,box.offsetHeight*.32)};
       box.classList.add('moving51')
     };
     h.onpointermove=e=>{
       if(!drag||drag.id!==e.pointerId)return;
       const dy=e.clientY-drag.y;
       drag.points.push([e.timeStamp,e.clientY]);
       while(drag.points.length>2&&e.timeStamp-drag.points[0][0]>95)drag.points.shift();
       box.classList.toggle('armed53',dy>drag.distance);
       const delta=dy>0?dy*.84+12*(1-Math.exp(-dy/90)):-20*(1-Math.exp(dy/72));
       box.style.transform='translate3d(0,'+delta+'px,0)'
     };
     h.onpointercancel=settle;
     h.onpointerup=e=>{
       if(!drag||drag.id!==e.pointerId)return;
       // WebKit may deliver pointerup a frame later, after the finger already stopped.
       const dy=e.clientY-drag.y,[start,y]=drag.points[0];
       const [last,lastY]=drag.points[drag.points.length-1];
       const elapsed=last-drag.start,dt=last-start;
       const recent=dt>0?(lastY-y)/dt:0;
       const quick=elapsed>0&&elapsed<=170?dy/elapsed:0;
       const flick=e.pointerType==='touch'&&dy>40&&e.timeStamp-last<78&&
         lastY<=e.clientY+2&&recent>0&&Math.max(recent,quick)>.46;
       const close=dy>drag.distance||flick;
       settle();
       if(Math.abs(dy)<6)return;
       ignore=performance.now()+330;
       if(dy< -35)box.classList.add('full51');
       else if(close)dismiss();
       else if(dy>38)box.classList.remove('full51')
     }
   }
   new MutationObserver(mount).observe(box,{childList:true,attributes:true,attributeFilter:['open']});
   box.addEventListener('input',()=>dirty=true);
   box.addEventListener('cancel',e=>{if(!wide()||busy||dirty){e.preventDefault();dismiss()}});
   box.addEventListener('click',e=>{
     if(e.target.closest('#close,[data-cloud=dismiss]')&&box.querySelector('[aria-busy=true]')){e.stopImmediatePropagation();return}
     if(wide())return;
     if(e.target.closest('#close,[data-cloud=dismiss]')&&dirty&&!confirm('Bỏ các thay đổi chưa lưu?')){e.stopImmediatePropagation();return}
     if(e.target===box&&e.clientY<box.getBoundingClientRect().top)dismiss()
   },true);
   box.addEventListener('close',()=>{if(!box.open){settle();box.querySelector('.handle51')?.remove();box.classList.remove('full51')}})
 }

 return {build531:true,build53:true,pulse51,inserted,swiping:()=>!!gesture?.front,collapse,gate,advance,choose,entered,reset,prepareForm,valid,formError,fieldError,toast,askDelete,rows,afterRender}
})();
