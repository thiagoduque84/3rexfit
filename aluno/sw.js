const C='rex-v1';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(C).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request)))});

/* avisos da academia: aparecem com o app fechado, e o toque abre o app na aba Mensagens */
self.addEventListener('push',e=>{let m={};try{m=e.data.json()}catch(x){}
  e.waitUntil(self.registration.showNotification(m.tit||'3REX Training Club',{body:m.txt||'Você tem uma mensagem nova.',icon:'icons/icon-192.png',badge:'icons/aviso-96.png',lang:'pt-BR',...(m.k?{tag:m.k}:{})}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const u=self.registration.scope;
  const w=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).find(c=>c.url.startsWith(u));
  if(w)try{const f=await w.focus();(f||w).postMessage('avisos');return}catch(x){}
  await self.clients.openWindow(u+'#avisos')})())});
