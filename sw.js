const CACHE='finlam-shell-v5.1.0';
const FILES=['./','./index.html','./codec.js','./gzip.js','./store.js','./app.js','./studio.js','./studio.css','./style.css','./manifest.json','./icon.png','./logo-spp.png','./ledger.js','./safety.js','./finance.js','./finance.css','./cloud.js','./cloud.css','./firebase-sdk.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(FILES.map(x=>new Request(x,{cache:'reload'})));const checks={'index.html':'studio.js','studio.js':'function pulse51','studio.css':'.pulse51','ledger.js':'sharedWallet','app.js':"VERSION='5.1.0'",'finance.js':'storage44:true','safety.js':'before50','cloud.js':'build50:true','firebase-sdk.js':'storage44','store.js':'pre50','codec.js':'FinCodec'};
for(const [name,mark] of Object.entries(checks)){
 const file=await c.match('./'+name);
 if(!file||!(await file.text()).includes(mark))throw Error('Bộ tệp 5.0 chưa đầy đủ.')
}
await Promise.all(['vcb','mb','tpb','zlp','momo'].map(async x=>{try{await c.add(new Request('./logo-'+x+'.png',{cache:'reload'}))}catch{}}));})()));
self.addEventListener('message',e=>{if(e.data==='ACTIVATE')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('finlam-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(new URL(self.registration.scope).pathname)||u.pathname.endsWith('/version.json'))return;e.respondWith((async()=>{const c=await caches.open(CACHE);if(e.request.mode==='navigate')return (await c.match('./index.html'))||fetch(e.request);let r=await c.match(e.request);if(r)return r;let fresh=await fetch(e.request);if(fresh.ok&&/\/logo-(vcb|mb|tpb|zlp|momo|spp)\.png$/.test(u.pathname))await c.put(e.request,fresh.clone());return fresh})())});
