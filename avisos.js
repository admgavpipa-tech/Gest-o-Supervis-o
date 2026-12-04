/* ---------- Avisos da gestão para a equipe + o que cada um já viu ----------
 A gestão manda um aviso para uma pessoa, para setores ou para todos. Chega como notificação (quem ativou)
 e aparece uma vez ao abrir o app, até a pessoa tocar em "Li". O que cada um já viu (resumo do dia, novidades)
 fica guardado no banco, para não aparecer de novo em outro aparelho. */
Object.assign(icons,{megaphone:'<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/>'});
const NOTICE_SECTORS=[['limpeza','Limpeza','spray'],['salao','Salão','cloche'],['adm','Administrativo','briefcase'],['gestao','Gestão','users']];
const sectorOfRole=r=>({asg:'limpeza',garcom:'salao',analista:'adm',contratos:'adm',gestor:'gestao'})[r]||'';
let ntcList=[],noticeReads=[],noticesErr='',noticesAt=0,srvSeen=null;

/* ---------- Visto (no banco, por pessoa) ---------- */
async function loadSeen(){const actor=me()?.id;if(!actor)return;try{const {data,error}=await sb.from('gav_seen').select('key').gte('seen_at',new Date(Date.now()-60*864e5).toISOString()).limit(3000);if(error)throw error;if(me()?.id===actor)srvSeen=new Set((data||[]).map(x=>x.key))}catch(e){if(me()?.id===actor)srvSeen=null}}
function seenPush(keys){if(!srvSeen)return;const add=[...new Set(keys)].filter(k=>k&&!srvSeen.has(k)).slice(-200);if(!add.length)return;add.forEach(k=>srvSeen.add(k));try{sb.from('gav_seen').upsert(add.map(key=>({key})),{onConflict:'user_id,key',ignoreDuplicates:true}).then(()=>{},()=>{})}catch(e){}}
{const r0=readSeen;readSeen=function(){const l=r0();if(!srvSeen)return l;if(!l&&!srvSeen.size)return null;return new Set([...(l||[]),...srvSeen])}}
{const w0=writeSeen;writeSeen=function(set){w0(set);seenPush([...set])}}
{const d0=dayDue;dayDue=function(){return d0()&&!(srvSeen&&srvSeen.has('resumo:'+today()))}}
{const s0=showDay;showDay=function(...a){const r=s0.apply(this,a);if(r)seenPush(['resumo:'+today()]);return r}}
// Avisado por notificação em qualquer aparelho da pessoa: não repete nas novidades ao abrir.
function pushReach(){return typeof pushInfo!=='undefined'&&(pushInfo.state==='on'||Number(pushInfo.devices)>0)}
{const p0=pushRefresh;pushRefresh=async function(...a){const actor=me()?.id,r=await p0.apply(this,a);if(r&&r.state==='off'&&actor&&me()?.id===actor&&!r.devices){try{const {data}=await sb.rpc('gav_push_device',{p_op:'status'});if(data&&me()?.id===actor&&pushInfo===r)pushInfo.devices=Number(data.devices)||0}catch(e){}}return pushInfo}}

{const signOut=signOutLocal;signOutLocal=async function(...args){
 try{return await signOut.apply(this,args)}
 finally{ntcList=[];noticeReads=[];noticesAt=0;noticesErr='';srvSeen=null;noticeAfter=null;ntcShown=new Set()}
}}

/* ---------- Avisos: dados ---------- */
function noticeFor(n,u=me()){if(!u||!n)return false;return n.audience==='all'||(n.audience==='sectors'&&(n.sectors||[]).includes(sectorOfRole(u.role)))||(n.audience==='people'&&(n.people||[]).includes(u.id))}
const noticeRead=(n,uid=authId)=>noticeReads.some(r=>r.notice_id===n.id&&r.user_id===uid);
const noticeTargets=n=>db.users.filter(u=>u.active!==false&&!u.archived&&!u.pending&&noticeFor(n,u));
function noticeTo(n){if(n.audience==='all')return 'Todos';if(n.audience==='sectors')return (n.sectors||[]).map(s=>NOTICE_SECTORS.find(x=>x[0]===s)?.[1]||s).join(', ');const ps=(n.people||[]).map(id=>userById(id)?.name).filter(Boolean);return ps.length<=3?ps.map(shortName).join(', '):`${ps.slice(0,2).map(shortName).join(', ')} e mais ${ps.length-2}`}
async function loadNotices(){const actor=me()?.id;if(!actor)return;try{const since=new Date(Date.now()-120*864e5).toISOString();
 const n=await sb.from('gav_notices').select('*').gte('created_at',since).order('created_at',{ascending:false}).limit(300);if(n.error)throw n.error;
 const ids=(n.data||[]).map(x=>x.id);let reads=[];if(ids.length){const r=await sb.from('gav_notice_reads').select('*').in('notice_id',ids).limit(10000);if(r.error)throw r.error;reads=r.data||[]}
 if(me()?.id!==actor)return;
 ntcList=n.data||[];noticeReads=reads;noticesErr='';noticesAt=Date.now()}catch(e){if(me()?.id!==actor)return;noticesErr=/gav_notice|relation|schema cache|PGRST20[05]/i.test(`${e?.message} ${e?.code}`)?'Falta atualizar o banco: execute supabase/avisos.sql no Supabase.':''}}
const myUnread=()=>ntcList.filter(n=>n.created_by!==authId&&noticeFor(n)&&!noticeRead(n)).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
const noticeWhen=n=>`${dateBR(String(n.created_at).slice(0,10)===today()?today():spDay(n.created_at))} às ${timeOf(n.created_at)}`;
function noticeCard(n,{full=true}={}){return `<article class="notice-card"><div class="notice-top">${icon('megaphone')}<div class="grow"><strong>${esc(n.title)}</strong><small>${esc(shortName(n.created_by_name||'Gestão'))} · ${esc(noticeWhen(n))}</small></div></div>${n.body?`<p class="notice-body">${esc(full?n.body:n.body.slice(0,160)+(n.body.length>160?'…':''))}</p>`:''}</article>`}

/* ---------- Avisos: ao abrir o app (uma vez, até tocar em "Li") ---------- */
let noticeAfter=null,ntcShown=new Set();
const ntcFresh=()=>myUnread().some(n=>!ntcShown.has(n.id));
function showNotices(after,force=false){const list=myUnread();if(!list.length||!me()||(!force&&!canShowAutomaticDialog())||document.querySelector('.dialog')||document.querySelector('#login-form'))return false;noticeAfter=after||null;list.forEach(n=>ntcShown.add(n.id));navigator.vibrate?.([20,60,20]);
 openModal(modalHead(list.length===1?'Aviso da gestão':`${list.length} avisos da gestão`)+`<div class="notice-list">${list.map(n=>noticeCard(n)).join('')}</div><div class="dialog-actions"><button class="button" data-action="adm-ntc-ack" data-ids="${esc(list.map(n=>n.id).join(','))}">${icon('check')}Li e entendi</button></div>`);
 document.querySelector('.dialog')?.classList.add('notices');return true}
{const s0=showStart;showStart=async function(...a){const got=Promise.all([loadNotices(),loadSeen()]);await Promise.race([got,new Promise(r=>setTimeout(r,3000))]);if(!pendingGo&&showNotices(()=>s0.apply(this,a)))return;
 // Internet lenta: se o aviso chegar depois, mostra assim que der.
 got.then(()=>{if(!document.querySelector('.dialog'))liveNotices()});return s0.apply(this,a)}}
// Voltou para o app (outra aba, celular desbloqueado): confere se chegou aviso novo.
// Aviso novo com o app aberto: aparece na hora (tempo real) e, se o tempo real cair, na conferência a cada 30 s.
let noticeLive=false;
async function liveNotices(){if(!me()||noticeLive)return;noticeLive=true;try{await loadNotices()}finally{noticeLive=false}
 const busy=document.querySelector('.dialog')||document.activeElement?.matches?.('input,textarea,select,[contenteditable=true]')||document.querySelector('#count-form[data-dirty="1"]')||document.querySelector('#login-form');
 if(!busy&&ntcFresh())showNotices(null,true);else if(view.page==='o-notices'||view.page==='profile')render()}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&me()&&Date.now()-noticesAt>10000)liveNotices()});
if(typeof setInterval==='function')setInterval(()=>{if(document.visibilityState==='visible'&&me()&&Date.now()-noticesAt>=30000)liveNotices()},10000);
let noticeChannel=null;
{const s0=subscribe;subscribe=function(...a){const r=s0.apply(this,a);try{if(noticeChannel)sb.removeChannel(noticeChannel);noticeChannel=sb.channel('gav-avisos').on('postgres_changes',{event:'INSERT',schema:'public',table:'gav_notices'},()=>setTimeout(liveNotices,400)).subscribe()}catch(e){}return r}}
// Ao fechar outra janela (resumo do dia, passo a passo), mostra o aviso que ficou esperando.
{const c0=closeModal;closeModal=function(...a){const wasNotice=!!document.querySelector('.dialog.notices'),r=c0.apply(this,a);if(!wasNotice&&me()&&ntcFresh())setTimeout(()=>{if(!document.querySelector('.dialog')&&!document.activeElement?.matches?.('input,textarea,select'))showNotices(null,true)},600);return r}}

/* ---------- Gestão: enviar e acompanhar ---------- */
const ntcDraft=()=>view.ntc||(view.ntc={title:'',body:'',aud:'all',sectors:[],people:[],q:''});
function ntcCount(d=ntcDraft()){return noticeTargets({audience:d.aud,sectors:d.sectors,people:d.people}).filter(u=>u.id!==authId).length}
function oNotices(){if(!isManager())return '';const d=ntcDraft(),people=db.users.filter(u=>u.active!==false&&!u.archived&&!u.pending&&u.id!==authId).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),n=ntcCount(),q=d.q.trim().toLowerCase();
 const audBtn=(v,l)=>`<button type="button" class="${d.aud===v?'on':''}" data-action="adm-ntc-aud" data-v="${v}" aria-pressed="${d.aud===v}">${l}</button>`;
 const pick=(on,act,v,label,sub)=>`<button type="button" class="ntc-pick${on?' on':''}" data-action="${act}" data-v="${esc(v)}" aria-pressed="${on}"><span class="ntc-box">${on?icon('check'):''}</span><span class="grow"><b>${esc(label)}</b>${sub?`<small>${esc(sub)}</small>`:''}</span></button>`;
 const roleName=u=>({asg:'Limpeza',garcom:'Salão',analista:'Administrativo',contratos:'Administrativo',gestor:'Gestão'})[u.role]||'';
 const sent=[...ntcList].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 return peopleTabs()+pageHead('Pessoas','Avisos','Mande um recado para uma pessoa, para um setor ou para todo mundo. Chega como notificação e aparece uma vez quando a pessoa abrir o app.')+(noticesErr?`<div class="notice warn">${icon('info')}<div>${esc(noticesErr)}</div></div>`:'')+
 `<form class="ntc-form" id="ntc-form"><label class="field"><span>Título</span><input name="title" data-ntc="title" maxlength="100" required value="${esc(d.title)}" placeholder="Ex.: Reunião amanhã às 8h"></label>
 <label class="field"><span>Mensagem (opcional)</span><textarea name="body" data-ntc="body" maxlength="2000" rows="4" placeholder="Escreva o recado">${esc(d.body)}</textarea></label>
 <div class="field"><span>Para quem</span><div class="seg ntc-aud" role="group" aria-label="Para quem">${audBtn('all','Todos')}${audBtn('sectors','Setores')}${audBtn('people','Pessoas')}</div></div>
 ${d.aud==='sectors'?`<div class="ntc-picks two">${NOTICE_SECTORS.map(([k,l])=>{const c=people.filter(u=>sectorOfRole(u.role)===k).length;return pick(d.sectors.includes(k),'adm-ntc-sector',k,l,plural(c,'pessoa','pessoas'))}).join('')}</div>`:''}
 ${d.aud==='people'?`<label class="st-search">${icon('search')}<input type="search" data-ntc="q" value="${esc(d.q)}" placeholder="Buscar pessoa" aria-label="Buscar pessoa"></label><div class="ntc-picks">${people.filter(u=>!q||u.name.toLowerCase().includes(q)).map(u=>pick(d.people.includes(u.id),'adm-ntc-person',u.id,u.name,roleName(u))).join('')||'<p class="micro">Ninguém com esse nome.</p>'}</div>`:''}
 <div class="ntc-send"><span>${n?`Vai para <b>${plural(n,'pessoa','pessoas')}</b>`:'<span class="muted">Escolha para quem</span>'}</span><button class="button" type="submit" ${n?'':'disabled'}>${icon('megaphone')}Enviar aviso</button></div></form>
 <div class="section-title"><h2>Enviados</h2><small>${sent.length}</small></div>
 ${sent.length?`<div class="ntc-sent">${sent.map(x=>{const t=noticeTargets(x).filter(u=>u.id!==x.created_by),read=t.filter(u=>noticeRead(x,u.id)),unread=t.filter(u=>!noticeRead(x,u.id));
  return `<div class="ntc-row"><div class="grow"><strong>${esc(x.title)}</strong>${x.body?`<p>${esc(x.body.length>140?x.body.slice(0,140)+'…':x.body)}</p>`:''}<small>Para ${esc(noticeTo(x))} · ${esc(noticeWhen(x))}${x.created_by!==authId?' · por '+esc(shortName(x.created_by_name||'')):''}</small>
  <details class="ntc-reads"><summary><span class="chip ${unread.length?'':'done'}">Lido por ${read.length} de ${t.length}</span></summary>${unread.length?`<p><b>Ainda não leram:</b> ${esc(unread.map(u=>shortName(u.name)).join(', '))}</p>`:''}${read.length?`<p><b>Leram:</b> ${esc(read.map(u=>shortName(u.name)).join(', '))}</p>`:''}</details></div>
  <button class="icon-btn" data-action="adm-ntc-del" data-id="${x.id}" aria-label="Apagar aviso" title="Apagar">${icon('trash')}</button></div>`}).join('')}</div>`:`<div class="empty">${icon('megaphone')}Nenhum aviso enviado ainda.</div>`}`}
function peopleTabs(){const t=[['g-asgs','Equipe',['g-asgs','g-asg','g-pick-lists']],['o-notices','Avisos',['o-notices']]];return `<nav class="area-nav nav-tabs" aria-label="Telas de pessoas">${t.map(([a,l,p])=>{const on=p.includes(view.page);return `<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="${a}">${l}</button>`}).join('')}</nav>`}

/* ---------- Avisos recebidos (Perfil de cada um) ---------- */
function noticesMine(){const list=ntcList.filter(n=>noticeFor(n)&&n.created_by!==authId).slice(0,5);if(!list.length)return '';return `<div class="push-card ntc-mine"><div class="push-head">${icon('megaphone')}<strong>Avisos da gestão</strong></div>${list.map(n=>noticeCard(n,{full:false})).join('')}</div>`}
{const p0=profile;profile=function(...a){const h=p0.apply(this,a);return h.replace('<button class="button soft" data-action="logout">',m=>noticesMine()+m)}}

/* ---------- Ações ---------- */
{const a0=admAction;admAction=async function(a,b,e){if(!a.startsWith('adm-ntc-'))return a0.call(this,a,b,e);const d=ntcDraft();
 if(a==='adm-ntc-ack'){const ids=String(b.dataset.ids||'').split(',').filter(Boolean);b.disabled=true;const {error}=await sb.from('gav_notice_reads').upsert(ids.map(notice_id=>({notice_id})),{onConflict:'notice_id,user_id',ignoreDuplicates:true});b.disabled=false;
  if(error&&!/duplicate/i.test(error.message)){toast('Não foi possível marcar como lido. Confira a internet.');return}for(const id of ids)if(!noticeRead({id}))noticeReads.push({notice_id:id,user_id:authId,read_at:new Date().toISOString()});
  const after=noticeAfter;noticeAfter=null;closeModal();if(after)setTimeout(after,250);else render();return}
 if(a==='adm-ntc-aud'){d.aud=b.dataset.v;render();return}
 if(a==='adm-ntc-sector'){const v=b.dataset.v;d.sectors=d.sectors.includes(v)?d.sectors.filter(x=>x!==v):[...d.sectors,v];render();return}
 if(a==='adm-ntc-person'){const v=b.dataset.v;d.people=d.people.includes(v)?d.people.filter(x=>x!==v):[...d.people,v];render();return}
 if(a==='adm-ntc-del'){const n=ntcList.find(x=>x.id===b.dataset.id);if(!n)return;confirmDialog(`Apagar o aviso "${n.title}"?`,'Ele some para todo mundo. Notificações que já chegaram nos aparelhos continuam lá.','Apagar',async()=>{const {error}=await sb.from('gav_notices').delete().eq('id',n.id);if(error){toast('Não foi possível apagar.');return}ntcList=ntcList.filter(x=>x.id!==n.id);render();toast('Aviso apagado.')});return}}}
document.addEventListener('input',e=>{const i=e.target;if(!(i instanceof HTMLInputElement||i instanceof HTMLTextAreaElement)||!i.dataset.ntc)return;const d=ntcDraft(),k=i.dataset.ntc;d[k]=i.value;
 if(k==='q'){const pos=i.selectionStart;render();const n=document.querySelector('[data-ntc="q"]');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}}}});
document.addEventListener('submit',async e=>{if(e.target?.id!=='ntc-form')return;e.preventDefault();const d=ntcDraft(),btn=e.target.querySelector('[type=submit]');const title=d.title.trim();
 if(!title){toast('Escreva o título do aviso.');return}if(!ntcCount()){toast('Escolha para quem vai o aviso.');return}
 btn.disabled=true;const {data,error}=await sb.from('gav_notices').insert({title,body:d.body.trim(),audience:d.aud,sectors:d.aud==='sectors'?d.sectors:[],people:d.aud==='people'?d.people:[]}).select().maybeSingle();btn.disabled=false;
 if(error){toast(/gav_notice|relation|schema cache/i.test(error.message)?'Falta atualizar o banco: execute supabase/avisos.sql no Supabase.':/setor|pessoa/i.test(error.message)?error.message:'Não foi possível enviar o aviso.');return}
 const n=ntcCount();view.ntc={title:'',body:'',aud:d.aud,sectors:d.sectors,people:[],q:''};if(data){ntcList.unshift(data);noticeReads.push({notice_id:data.id,user_id:authId})}if(typeof pushKick==='function')pushKick(300);render();toast(`Aviso enviado para ${plural(n,'pessoa','pessoas')}.`)});

/* ---------- Navegação (gestão) ---------- */
{const p0=officePages;officePages=function(){const r=p0();if(isManager())r['o-notices']=oNotices;return r}}
PAGE_META['o-notices']=['Pessoas','Avisos'];
if(!ROOTS.includes('o-notices'))ROOTS.push('o-notices');
{const g0=gAsgs;gAsgs=function(...a){return peopleTabs()+g0.apply(this,a)}}
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;const p=g.find(x=>x[0]==='Pessoas');if(p)p[1].push(['o-notices','megaphone','Avisos',['o-notices']]);return g}}
{const n0=nav;nav=function(...x){const h=n0.apply(this,x);if(!isManager()||view.page!=='o-notices')return h;return h.replace(/<button class=""( )?data-action="g-asgs">/,'<button class="active" aria-current="page" data-action="g-asgs">')}}
{const l0=loadAdm;loadAdm=async function(...x){const r=await l0.apply(this,x);if(isManager()&&!noticesAt)loadNotices().then(()=>{if(view.page==='o-notices')render()});return r}}
{const n0=navigate;navigate=function(page,...x){const r=n0.call(this,page,...x);if(page==='o-notices'&&Date.now()-noticesAt>30000)loadNotices().then(()=>{if(view.page==='o-notices')render()});return r}}

/* ---------- Rolagem no computador: o menu lateral fica onde estava ao trocar de tela ---------- */
{const r0=render;let sideTop=0;render=function(...a){const s=document.querySelector('.side-nav');if(s)sideTop=s.scrollTop;const r=r0.apply(this,a);const n=document.querySelector('.side-nav');
 if(n){n.scrollTop=sideTop;const on=n.querySelector('.active,[aria-current="page"]');if(on&&n.scrollHeight>n.clientHeight){const t=on.offsetTop,b=t+on.offsetHeight;if(t<n.scrollTop||b>n.scrollTop+n.clientHeight)n.scrollTop=Math.max(0,t-n.clientHeight/2)}}return r}}
