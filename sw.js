// O service worker recebe Web Push e encaminha o clique ao app.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));

function notificationTarget(go,tag){
 if(go)return go;
 if(tag==='bom-dia')return 'day-summary';
 if(tag?.startsWith('aviso-'))return 'management-notice';
 return tag==='teste'?'profile':'';
}

self.addEventListener('push',e=>{
 let d={};
 if(e.data){
  try{d=e.data.json()||{}}catch(_){d={body:e.data.text()}}
 }
 const go=notificationTarget(d.go,d.tag);
 e.waitUntil(self.registration.showNotification(d.title||'GAV Gestão',{
  body:d.body||'',icon:'icons/icon-192.png',badge:'icons/icon-192.png',
  tag:d.tag||undefined,renotify:!!d.tag,data:{go},
 }));
});

self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const go=notificationTarget(e.notification.data?.go,e.notification.tag);
 const url=new URL('./',self.registration.scope);
 if(go)url.searchParams.set('go',go);
 e.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clients){
   if(!client.url.startsWith(self.registration.scope))continue;
   try{
    const focused=await client.focus();
    if(focused){focused.postMessage({gavGo:go});return}
   }catch(_){/* Tenta outra janela ou abre o app. */}
  }
  await self.clients.openWindow(url.href);
 })());
});
