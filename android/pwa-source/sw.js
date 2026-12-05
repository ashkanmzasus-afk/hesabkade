/* Service Worker حساب‌کده — با هر انتشار، عدد VERSION را عوض کنید تا کاربران نسخه جدید را بگیرند */
const VERSION='hesabkade-v8';
const SHELL=['./','./index.html','./manifest.webmanifest','./hk-sync.js','./logo-hesabkade-transparent.svg','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('message',e=>{if(e.data==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==self.location.origin)return; // API و همگام‌سازی هرگز کش نمی‌شوند
 e.respondWith(caches.open(VERSION).then(async c=>{
  const hit=await c.match(r,{ignoreSearch:true});
  const net=fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res}).catch(()=>null);
  if(hit){e.waitUntil(net);return hit}
  const res=await net;
  return res||(r.mode==='navigate'?c.match('./index.html'):Response.error());
 }));
});
