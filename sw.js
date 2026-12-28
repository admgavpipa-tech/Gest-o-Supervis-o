// O service worker recebe Web Push e encaminha o clique ao app.
// Também guarda o app no aparelho: abre rápido e só baixa de novo o que mudou.
// v2 e v3: apagam cópias antigas das bibliotecas guardadas sem CORS, que a verificação de integridade (SRI) recusa.
const APP_CACHE='gav-app-v3';
const CDN=['cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com'];
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith('gav-app-')&&k!==APP_CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));

function isPage(req,url){return req.mode==='navigate'||url.pathname.endsWith('/')||url.pathname.endsWith('.html')}
// Página: busca a versão nova; se a internet demorar ou faltar, abre a guardada.
async function pageFirst(req){
 const cache=await caches.open(APP_CACHE);
 // Guarda uma cópia só, sem os parâmetros do endereço (?go=…): senão a cópia antiga podia abrir no lugar da nova.
 const clean=new URL(req.url);clean.search='';
 const net=fetch(req).then(r=>{if(r.ok)cache.put(clean.href,r.clone()).catch(()=>{});return r});
 const late=new Promise(res=>setTimeout(()=>res(null),2500));
 try{const r=await Promise.race([net,late]);if(r)return r}catch(_){/* sem internet: usa a guardada */}
 const saved=await cache.match(clean.href)||await cache.match(req,{ignoreSearch:true});
 return saved||net;
}
const ownVersion=req=>{const u=new URL(req.url);return u.origin===self.location.origin?(u.search.match(/^\?v=([0-9a-f]{10})$/)||[])[1]:null};
// Guarda a versão nova e apaga as anteriores do mesmo arquivo (?v=…), para não encher o aparelho.
async function keep(cache,req,res){
 try{
  // Arquivo do app: só guarda se o conteúdo é mesmo o da versão pedida (v = começo do SHA-1), senão uma cópia velha ficaria presa.
  const v=ownVersion(req);
  if(v){const h=await crypto.subtle.digest('SHA-1',await res.clone().arrayBuffer());if(![...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('').startsWith(v))return}
  await cache.put(req,res);
  const url=new URL(req.url);if(!/^\?(v|r)=/.test(url.search))return;
  for(const old of await cache.keys(req,{ignoreSearch:true}))if(old.url!==req.url&&/^\?(v|r)=/.test(new URL(old.url).search))await cache.delete(old);
 }catch(_){/* sem espaço: segue sem guardar */}
}
// Arquivos com versão no endereço (js, css), imagens e bibliotecas: usa o guardado e atualiza por trás.
async function savedFirst(req){
 const cache=await caches.open(APP_CACHE);
 let saved=await cache.match(req);
 // Pedido com CORS (scripts com integridade) não pode receber cópia opaca: o navegador recusa e o app não abre.
 if(saved&&saved.type==='opaque'&&req.mode!=='no-cors')saved=null;
 // Versão fixa no endereço não muda: abre do aparelho, sem gastar internet.
 if(saved&&(ownVersion(req)||/^(cdn\.jsdelivr\.net|fonts\.gstatic\.com)$/.test(new URL(req.url).hostname)))return saved;
 const net=fetch(req).then(r=>{if(r.ok||(r.type==='opaque'&&req.mode==='no-cors'))void keep(cache,req,r.clone());return r}).catch(()=>saved||Response.error());
 return saved||net;
}
self.addEventListener('fetch',e=>{
 const req=e.request;if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin===self.location.origin){
  if(url.pathname.endsWith('sw.js')||/\.mp4$/.test(url.pathname)||req.headers.has('range'))return; // vídeo toca direto da internet
  e.respondWith(isPage(req,url)?pageFirst(req):savedFirst(req));return;
 }
 if(CDN.includes(url.hostname))e.respondWith(savedFirst(req));
});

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
