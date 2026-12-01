const cacheName='familyhood-shell-v2';
const shell=['/','/style.css','/app.js','/phone-book.js','/catalog.js','/manifest.webmanifest','/art/icon192.png','/art/icon512.png','/art/hero.webp','/art/event.webp','/art/memories.webp'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('familyhood-shell-')&&key!==cacheName).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==location.origin||!shell.includes(url.pathname)||url.search)return;
 event.respondWith(fetch(event.request).then(async response=>{
  if(response.ok){const cache=await caches.open(cacheName);await cache.put(event.request,response.clone());}
  return response;
 }).catch(async()=>{
  const cached=await caches.match(event.request);
  if(cached)return cached;
  if(event.request.mode==='navigate')return (await caches.match('/'))||Response.error();
  return Response.error();
 }));
});
self.addEventListener('push',event=>{
 const data=event.data?.json()||{};
 event.waitUntil(self.registration.showNotification(data.title||'Familyhood',{icon:'/art/icon192.png',data:{url:data.url||'/'}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const url=new URL(event.notification.data.url,location.origin);
 if(url.origin!==location.origin)return;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  const client=clients.find(item=>new URL(item.url).origin===location.origin);
  if(client){await client.navigate(url.href);return client.focus();}
  return self.clients.openWindow(url.href);
 }));
});
