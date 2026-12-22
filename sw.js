const CACHE='finlam-shell-v5.4.1';
const FILES=['./','./index.html','./codec.js','./gzip.js','./store.js','./app.js','./studio.js','./studio.css','./style.css','./manifest.json','./icon.png','./logo-spp.png','./ledger.js','./safety.js','./finance.js','./finance.css','./cloud.js','./cloud.css','./firebase-sdk.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(FILES.map(x=>new Request(x,{cache:'reload'})));const checks={'manifest.json':'#0b1116','index.html':'5.4.1','studio.js':'build541:true','studio.css':'--ease541','ledger.js':'build541:true','app.js':"VERSION='5.4.1'",'finance.js':'build541:true','safety.js':'before50','cloud.js':'build541:true','firebase-sdk.js':'storage44','store.js':'pre50','codec.js':'FinCodec'};
for(const [name,mark] of Object.entries(checks)){
 const file=await c.match('./'+name);
 if(!file||!(await file.text()).includes(mark))throw Error('Bộ tệp 5.4.1 chưa đầy đủ.')
}
await Promise.all(['vcb','mb','tpb','zlp','momo'].map(async x=>{try{await c.add(new Request('./logo-'+x+'.png',{cache:'reload'}))}catch{}}));})()));
self.addEventListener('message',e=>{if(e.data==='ACTIVATE')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('finlam-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(new URL(self.registration.scope).pathname)||u.pathname.endsWith('/version.json'))return;e.respondWith((async()=>{const c=await caches.open(CACHE);if(e.request.mode==='navigate')return (await c.match('./index.html'))||fetch(e.request);let r=await c.match(e.request);if(r)return r;let fresh=await fetch(e.request);if(fresh.ok&&/\/logo-(vcb|mb|tpb|zlp|momo|spp)\.png$/.test(u.pathname))await c.put(e.request,fresh.clone());return fresh})())});
