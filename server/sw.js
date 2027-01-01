const CACHE='patang-v1';
const FILES=['/','/manifest.json','/icon-192.png','/icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// Network first, so updates show up; cache is the offline fallback.
self.addEventListener('fetch',e=>{
const url=new URL(e.request.url);
if(e.request.method!=='GET'||url.origin!==location.origin||!FILES.includes(url.pathname))return;
e.respondWith(fetch(e.request).then(r=>{
if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(url.pathname,copy))}
return r;
}).catch(()=>caches.match(url.pathname)));
});
