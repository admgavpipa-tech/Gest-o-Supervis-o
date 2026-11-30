// GAV · service worker: só para as notificações (não guarda páginas nem dados).
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(d.title||'GAV Gestão',{body:d.body||'',icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:d.tag||undefined,renotify:!!d.tag,data:{go:d.go||''}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const go=(e.notification.data&&e.notification.data.go)||'';
 const url=new URL(go?'./?go='+encodeURIComponent(go):'./',self.registration.scope).href;
 e.waitUntil((async()=>{const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const c of all)if(c.url.startsWith(self.registration.scope)){await c.focus();c.postMessage({gavGo:go});return}
  await self.clients.openWindow(url)})())});
