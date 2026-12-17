/* Ciphertext-only storage. FinSafe also owns the 4.3 archive database.
   A transaction checks the previous ciphertext before replacing a vault. */
'use strict';
const FinStore=(()=>{
  const primary='primary44',legacy='legacy43';
  let held=false,needsCopy=false;
  let current=null,copies=[],oldMode=false,hasLegacy=false,ready=false,isMissing=false;
  let signal='',channel,requestNo=0;
  const changed=()=>Error('Sổ đã thay đổi ở cửa sổ khác. Hãy tải lại trang trước khi tiếp tục.');
  const oldRaw=()=>localStorage.getItem(STORE);
  const marker=raw=>JSON.stringify({v:44,pin:!!JSON.parse(raw).pin,rev:JSON.parse(raw).iv});
  function published(){
    try{return ready&&oldRaw()===signal}catch{return false}
  }
  function announce(){
    try{const v=marker(current);localStorage.setItem(STORE,v);signal=v}
    catch(e){FinSafe.log('save',e)}
    try{channel?.postMessage(JSON.parse(current).iv)}catch{}
  }
  function oldCopies(){
    const text=localStorage.getItem(BACKUPS);
    if(!text)return [];
    const items=JSON.parse(text);
    if(!Array.isArray(items)||items.some(v=>typeof v.raw!=='string'||typeof v.at!=='string'))throw Error('Danh sách dự phòng 4.3 không đọc được.');
    return items.slice(0,MAX_BACKUPS)
  }
  async function load(){
    ready=false;
    const seq=++requestNo;
    const [row,before,pre]=await Promise.all([FinSafe.get(primary),FinSafe.get(legacy),FinSafe.get('pre50')]);
    held=!!pre?.raw;needsCopy=!!row&&!row.ready50&&!held;
    if(seq!==requestNo)return;
    const text=oldRaw();
    let meta;try{meta=JSON.parse(text||'null')}catch{throw Error('Chưa đọc được dữ liệu 4.3.')}
    if(row){
      if(typeof row.raw!=='string'||!row.raw||!Array.isArray(row.copies))throw Error('Cấu trúc kho IndexedDB không hợp lệ.');
      if(text&&meta?.v!==44&&before?.raw!==text)throw changed();
      current=row.raw;copies=row.copies;oldMode=false;isMissing=false;
      hasLegacy=!!before;
      // Resume cleanup only for a verified transfer interrupted after commit.
      if(text&&before?.raw===text&&row.source===text.slice(0,96)){
        localStorage.setItem(STORE,marker(current));localStorage.removeItem(BACKUPS)
      }
      signal=oldRaw();
      if(!signal||meta?.v===44&&signal!==marker(current)){
        const latest=await FinSafe.get(primary);
        if(latest?.raw!==current)throw changed();
        announce()
      }
    }else{
      isMissing=meta?.v===44;
      signal=text;current=isMissing?null:text;oldMode=!!current;hasLegacy=!!before;copies=oldCopies()
    }
    ready=true
  }
  async function read(){
    if(!published())throw changed();
    if(oldMode)return current;
    const row=await FinSafe.get(primary);
    if((row?.raw??null)!==current)throw changed();
    return current
  }
  // Read the value back inside a write transaction. Throwing aborts both writes.
  async function transaction(expected,build,verify){
    const conn=await FinSafe.connection();
    return new Promise((resolve,reject)=>{
      let result,reason;
      const tx=conn.transaction('vaults','readwrite'),s=tx.objectStore('vaults');
      tx.onabort=()=>reject(reason||tx.error||Error('Ghi sổ thất bại.'));
      tx.oncomplete=()=>resolve(result);
      const abort=e=>{reason=e;try{tx.abort()}catch{}};
      const req=s.get(primary);
      req.onsuccess=()=>{
        try{
          if(!published()||(req.result?.raw??null)!==expected)throw changed();
          result=build(req.result,s);
          s.put(result,primary);
          const copy=s.get(primary);
          copy.onsuccess=()=>{
            try{
              if(!published()||copy.result.raw!==result.raw||copy.result.copies.length!==result.copies.length)throw changed();
              verify?.(copy.result)
            }catch(e){abort(e)}
          }
        }catch(e){abort(e)}
      }
    })
  }
  async function transfer(raw,opened){
    if(!oldMode){
      // Pin the exact 4.4 ciphertext once before any new sync or daily write.
      if(needsCopy){
        await transaction(raw,(row,store)=>{
          if(row.ready50)throw changed();
          store.add({raw,at:Date.now()},'pre50');
          return {...row,ready50:true}
        });
        if((await FinSafe.get('pre50'))?.raw!==raw)throw changed();
        held=true;needsCopy=false
      }
      return raw
    }
    if(!published()||current!==raw)throw changed();
    const {data,k,s}=opened;
    if(auditData(data).length)throw Error('Sổ cũ có sai lệch. Đã giữ nguyên dữ liệu. Hãy đối chiếu trên bản cũ hoặc khôi phục từ bản sao.');
    const before=JSON.stringify(data),fingerprint=FinCodec.tag(JSON.parse(raw));
    const packed=await FinCodec.seal(data,k,s,fingerprint);
    const checked=await FinCodec.decrypt(packed,k);
    if(auditData(checked).length||JSON.stringify(checked)!==before||
      JSON.stringify(financials(checked))!==JSON.stringify(financials(data)))throw Error('Chuyển đổi chưa khớp. Sổ cũ vẫn nguyên vẹn.');
    const row=await transaction(null,(_,store)=>{
      store.put({raw,at:new Date().toISOString()},legacy);
      return {ready50:true,raw:packed,copies,source:raw.slice(0,96)}
    },value=>{if(value.raw!==packed||JSON.stringify(value.copies)!==JSON.stringify(copies))throw changed()});
    // Do not touch either legacy key until both IDB writes are durable and checked.
    const [a,b]=await Promise.all([FinSafe.get(primary),FinSafe.get(legacy)]);
    if(a?.raw!==row.raw||b?.raw!==raw||!published())throw changed();
    current=row.raw;hasLegacy=true;oldMode=false;announce();
    if(signal!==raw)localStorage.removeItem(BACKUPS);
    document.getElementById('before44')?.remove();
    showToast('Đã chuyển và đối chiếu sổ trên máy.');
    return current
  }
  async function write(raw,expected,reason){
    if(current!==expected||!published())throw changed();
    const wasLegacy=oldMode;
    const row=await transaction(wasLegacy?null:expected,(previous,store)=>{
      if(wasLegacy)store.put({raw:expected,at:new Date().toISOString()},legacy);
      let items=previous?.copies||copies;
      if(expected&&reason&&items[0]?.raw!==expected)items=[{raw:expected,reason,at:new Date().toISOString()},...items].slice(0,MAX_BACKUPS);
      if(needsCopy)store.add({raw:expected,at:Date.now()},'pre50');
      return {ready50:true,raw,copies:items}
    });
    if(needsCopy){needsCopy=false;held=true}
    current=row.raw;copies=row.copies;oldMode=false;isMissing=false;
    if(wasLegacy){hasLegacy=true;document.getElementById('before44')?.remove()}
    announce();
    if(wasLegacy&&signal!==expected)localStorage.removeItem(BACKUPS)
  }
  async function clear(){
    if(oldMode||!current)throw changed();
    await transaction(current,row=>({...row,copies:[]}));
    copies=[]
  }
  async function boot(){
    const gateForm=$('#unlockForm');
    gateForm.inert=true;
    try{
      await load();
      if(!ready)return;
      gate();
      $('#notice').textContent=isMissing?'Không thấy sổ IndexedDB đã dùng trên máy. Hãy khôi phục bản JSON hoặc lấy bản Cloud về máy.':oldMode?'Mở khóa để chuyển sổ sang IndexedDB. App sẽ giữ bản cũ để dự phòng.':'';
      document.getElementById('before44')?.remove();
      if(oldMode){
        const exp=document.createElement('button');exp.type='button';exp.id='before44';exp.className='recover-gate';
        exp.textContent='Xuất bản sao mã hóa trước khi chuyển';
        exp.onclick=()=>{if(oldMode&&current)download('FinLam-truoc-4.4.json',current,'application/json')};
        $('#recoverGate').after(exp)
      }
      gateForm.inert=false;
      if(!channel&&typeof BroadcastChannel==='function'){
        channel=new BroadcastChannel('finlam-store44');
        channel.onmessage=e=>{if(current&&JSON.parse(current).iv===e.data)return;external()}
      }
    }catch(e){
      FinSafe.log('save',e);ready=false;
      $('#notice').textContent='Chưa mở được IndexedDB. Sổ cũ chưa bị thay thế. Hãy kiểm tra dung lượng rồi tải lại trang.';
      const retry=document.createElement('button');retry.type='button';retry.textContent='Thử lại';retry.onclick=()=>location.reload();
      $('#notice').appendChild(retry);
      const raw=oldRaw();
      if(raw?.includes('"ct"')){
        const exp=document.createElement('button');exp.type='button';exp.textContent='Xuất sổ cũ';
        exp.onclick=()=>download('FinLam-4.3.json',raw,'application/json');$('#notice').appendChild(exp)
      }
      gateForm.inert=false;
      for(const id of ['#password','#passwordConfirm','#goUnlock','#recoverGate'])$(id).disabled=true
    }
  }
  let timer;
  function external(){
    clearTimeout(timer);
    if(db||unlocking)lock();
    ready=false;
    timer=setTimeout(()=>{if(!unlocking&&!busy)boot();else external()},80)
  }
  window.addEventListener('storage',e=>{if((e.key===STORE||e.key===null)&&signal!==oldRaw())external()});
  window.addEventListener('pageshow',e=>{if(e.persisted&&ready)read().catch(external)});
  return {build50:true,hasBefore50:()=>held,boot,read,write,transfer,clear,peek:()=>current,backups:()=>copies.slice(),ready:()=>ready,
    matches:raw=>published()&&raw===current,hasLegacy:()=>hasLegacy,missing:()=>isMissing,
    legacy:()=>FinSafe.get(legacy)}
})();
