/* Fin Lâm 4.4 · gzip is always inside the authenticated ciphertext.
   Older WebKit can use the bundled implementation without a network connection. */
'use strict';
const FinCodec=(()=>{
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const bytes=x=>encoder.encode(JSON.stringify(x)), parse=x=>JSON.parse(decoder.decode(x));
  const limit=128*1024*1024;
  function sizeOK(n){if(n>limit)throw Error('Dữ liệu quá lớn để mở an toàn trên thiết bị này.')}
  function join(chunks){
    const length=chunks.reduce((sum,x)=>sum+x.length,0);sizeOK(length);
    const result=new Uint8Array(length);let pos=0;
    for(const x of chunks){result.set(x,pos);pos+=x.length}
    return result
  }
  async function transform(data,compress){
    sizeOK(data.length);
    const parts=[];let length=0;
    function accept(chunk){length+=chunk.length;sizeOK(length);parts.push(chunk)}
    const native=compress?globalThis.CompressionStream:globalThis.DecompressionStream;
    if(native&&typeof Blob!=='undefined'&&Blob.prototype.stream){
      const r=new Blob([data]).stream().pipeThrough(new native('gzip')).getReader();
      try{
        while(true){const {value,done}=await r.read();if(done)break;accept(value)}
      }catch(e){await r.cancel().catch(()=>{});throw e}
    }else{
      if(compress)return FinGzip.gzip(data);
      const unzip=new FinGzip.Inflate();
      unzip.onData=accept;
      if(!unzip.push(data,true)||unzip.err)throw Error('Gói nén không hợp lệ.')
    }
    return join(parts)
  }
  const zip=x=>transform(bytes(x),true);
  const unzip=async x=>parse(await transform(x,false));
  const tag=x=>x.iv+'.'+x.ct.slice(-26);
  const aad=x=>bytes(['finlam-local',2,'gzip',x.salt,!!x.pin,x.from43||'']);
  async function seal(data,key,salt,from43){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const x={v:2,salt:b64(salt),iv:b64(iv),pin:data.loginMode==='pin',codec:'gzip'};
    if(from43)x.from43=from43;
    x.ct=b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(x)},key,await zip(data)));
    return JSON.stringify(x)
  }
  async function decrypt(raw,key){
    const x=JSON.parse(raw);
    if(x.v!==1&&(x.v!==2||x.codec!=='gzip'))throw Error('Không hỗ trợ định dạng bản sao này.');
    const params={name:'AES-GCM',iv:unb(x.iv)};
    if(x.v===2)params.additionalData=aad(x);
    const clear=new Uint8Array(await crypto.subtle.decrypt(params,key,unb(x.ct)));
    return x.v===1?parse(clear):unzip(clear)
  }
  // A checkpoint and each reversible patch use separate gzip streams per calendar year.
  // The route array restores insertion order even for backdated or cross-year edits.
  function year(row){return String(row?.date||'').slice(0,4)||'other'}
  function editYear(e){return e[0].startsWith('tx/')?year(e[2][0]||e[1][0]):'other'}
  async function annual(payload){
    const partitions=new Map();
    const manifest={format:44,prev:payload.prev,groups:[],order:[],changes:[]};
    if(payload.snapshot){manifest.state={...payload.snapshot};delete manifest.state.tx}
    function group(id){
      if(!partitions.has(id))partitions.set(id,{id,index:partitions.size,rows:[],edits:[]});
      return partitions.get(id)
    }
    for(const t of payload.snapshot?.tx||[]){
      const part=group(year(t));part.rows.push(t);manifest.order.push(part.index)
    }
    for(const e of payload.edits){
      const part=group(editYear(e));part.edits.push(e);manifest.changes.push(part.index)
    }
    const blocks=[];
    for(const part of partitions.values()){
      const data=await zip({id:part.id,rows:part.rows,edits:part.edits});
      manifest.groups.push([part.id,data.length]);blocks.push(data)
    }
    const h=await zip(manifest),prefix=new Uint8Array(4);
    new DataView(prefix.buffer).setUint32(0,h.length);
    return join([prefix,h,...blocks])
  }
  async function expand(input){
    const invalid=()=>{throw Error('FL_INVALID')};
    let at=4,total=0;
    async function read(n){
      if(!Number.isSafeInteger(n)||n<=0||at+n>input.length)invalid();
      const raw=await transform(input.subarray(at,at+n),false);
      at+=n;total+=raw.length;sizeOK(total);return parse(raw)
    }
    const h=await read(new DataView(input.buffer,input.byteOffset).getUint32(0));
    if(h.format!==44||!Array.isArray(h.groups)||!Array.isArray(h.order)||!Array.isArray(h.changes))invalid();
    const groups=[];
    for(const [id,n] of h.groups){
      const p=await read(n);
      if(p.id!==id||!p.rows.every(t=>year(t)===id)||!p.edits.every(e=>editYear(e)===id))invalid();
      groups.push({...p,i:0,j:0})
    }
    const snapshot=h.state;
    if(snapshot)snapshot.tx=h.order.map(idx=>{const g=groups[idx];return g.rows[g.i++]});
    const edits=h.changes.map(idx=>{const g=groups[idx];return g.edits[g.j++]});
    if(at!==input.length||groups.some(p=>p.i!==p.rows.length||p.j!==p.edits.length))invalid();
    return {format:44,prev:h.prev,snapshot,edits}
  }
  return {seal,decrypt,tag,zip,unzip,annual,expand}
})();
