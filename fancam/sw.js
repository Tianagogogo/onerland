const CACHE='focus-fancam-v12';
const CORE=['./','./index.html','./manifest.webmanifest','./assets/favicon.svg','./assets/icon-192.png','./assets/icon-512.png','./assets/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
 const req=e.request; if(req.method!=='GET'||new URL(req.url).origin!==location.origin) return;
 if(req.mode==='navigate'){
   e.respondWith(fetch(req).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put('./index.html',c));return r;}).catch(()=>caches.match('./index.html')));
   return;
 }
 e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{
   if(r.ok && (req.url.includes('/assets/')||req.url.endsWith('.js')||req.url.endsWith('.webmanifest'))){
     const c=r.clone(); caches.open(CACHE).then(x=>x.put(req,c));
   }
   return r;
 })));
});
