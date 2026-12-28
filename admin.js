/* GAV — área administrativa: assistente de contratos (cronograma e chamados) e analista administrativo
   (cronograma, notas de parceiros e de alimentação PJ, pedidos mensais e caixas). A gestão vê e configura tudo.
   Carregado depois de index.html e reliability.js; usa as funções de tela, modal e dados de lá. */
Object.assign(icons,{
 wallet:'<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><path d="M4 7.5V18a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 5.5"/><circle cx="16" cy="14" r="1.2"/>',
 receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
 ticket:'<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M10 9h4M10 15h4"/>',
 copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
 printer:'<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
 truck:'<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
 briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
 file:'<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
 paperclip:'<path d="M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7"/>',
 tasks:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>'
});

/* ---------- Dados ---------- */
let adm=[],admError='',admOwner=null;
// Índice por tipo, por id e por tarefa feita: com meses de histórico, procurar na lista inteira a cada linha travava o celular.
let admIdx=null;
function admIndex(){if(admIdx&&admIdx.src===adm&&admIdx.n===adm.length)return admIdx;
 const kind=new Map(),id=new Map(),done=new Map();
 for(const x of adm){id.set(x.id,x);if(!kind.has(x.kind))kind.set(x.kind,[]);kind.get(x.kind).push(x);
  if(x.kind==='tarefa_feita'){const k=x.data?.task;if(!done.has(k))done.set(k,[]);done.get(k).push(x)}}
 return admIdx={src:adm,n:adm.length,kind,id,done}}
const admOf=k=>[...(admIndex().kind.get(k)||[])];
const admById=id=>admIndex().id.get(id);
const isAnalyst=()=>me()?.role==='analista',isContracts=()=>me()?.role==='contratos';
// Quem pode receber tarefa do cronograma: o administrativo e a gestão.
const taskPeople=()=>db.users.filter(u=>['gestor',...OFFICE_ROLES].includes(u.role)&&u.active&&!u.archived&&!u.pending).sort((a,b)=>(a.role==='gestor')-(b.role==='gestor')||byName(a,b));
const officePeople=()=>db.users.filter(u=>OFFICE_ROLES.includes(u.role)&&!u.archived&&!u.pending&&u.active);
const admErrText=e=>!e?'Não foi possível salvar.':/adm_items|relation|schema cache|PGRST20[05]/i.test(`${e.message} ${e.code}`)?'Falta atualizar o banco: execute supabase/administrativo.sql no Supabase.':/fetch|network/i.test(e.message||'')?'Sem internet. Tente de novo.':/row-level|permission/i.test(e.message||'')?'Seu perfil não pode alterar isso.':'Não foi possível salvar: '+e.message;
async function loadAdm(){if(!me()||!(isManager()||isOffice())){adm=[];admError='';return}
 try{adm=await fetchAll('adm_items','*',q=>q,'id');admOwner=authId;admError=''}catch(e){const old=/adm_items|relation|PGRST20[05]|schema cache/i.test(`${e.message} ${e.code}`);if(!old&&adm.length&&admOwner===authId)return;adm=[];admError=/adm_items|relation|PGRST20[05]|schema cache/i.test(`${e.message} ${e.code}`)?'Falta atualizar o banco: execute supabase/administrativo.sql no SQL Editor do Supabase.':'Não foi possível carregar os dados. Confira a internet.'}}
{const base=loadCounts;loadCounts=async function(){await Promise.all([base(),needsTable('adm_items','profiles','stock_items','stock_moves','stock_config')?loadAdm():null]);clearTimeout(admNewsTimer);admNewsTimer=setTimeout(showStart,700)}}
// Novidades do cronograma em popup: tarefa nova para mim, transferência para aceitar e resposta às que enviei. Cada aviso aparece uma vez.
let admNewsTimer=null;
const newsKey=()=>`gav-novidades:${authId}`;
function admNews(){if(!me()||!(isOffice()||isManager()))return [];const out=[],name=id=>esc(shortName(userById(id)?.name||'—'));
 for(const t of tasksPendingTo(authId))out.push({key:'p:'+t.id,act:t,kind:'adm-ptask',html:`<b>${esc(shortName(t.created_by_name))} criou uma tarefa para você:</b> ${esc(t.data.title)}<small>${esc(taskDesc(t))}</small>`});
 for(const t of admOf('tarefa'))if(t.created_by===authId)for(const r of (t.data.answers||[]))out.push({key:`a:${t.id}:${r.id}:${r.ok}`,html:`<b>${esc(shortName(r.name))} ${r.ok?'aceitou':'recusou'}</b> a tarefa ${esc(t.data.title)}`});
 for(const t of admOf('tarefa'))if(taskActive(t)&&!taskFinished(t)&&(t.data.assignees||[]).includes(authId)&&!taskPendingIds(t).includes(authId)&&t.created_by!==authId)out.push({key:'t:'+t.id,html:`<b>Nova tarefa:</b> ${esc(t.data.title)}<small>${esc(taskDesc(t))} · criada por ${esc(shortName(t.created_by_name))}</small>`});
 for(const x of transfersPendingTo(authId))out.push({key:`x:${x.id}:pendente`,act:x,kind:'adm-transfer',html:`<b>${esc(shortName(x.created_by_name))} quer passar uma tarefa para você:</b> ${esc(admById(x.data.task)?.data.title||x.data.title||'')}${x.created_by!==x.data.from?`<small>Era de ${name(x.data.from)}</small>`:''}`});
 for(const x of admOf('tarefa_transf'))if(x.created_by===authId&&x.data.to!==authId&&['aceita','recusada'].includes(x.data.status)&&x.data.answeredAt)out.push({key:`x:${x.id}:${x.data.status}`,html:`<b>${name(x.data.to)} ${x.data.status==='aceita'?'aceitou':'recusou'}</b> a tarefa ${esc(x.data.title||'')}${x.data.status==='recusada'?'<small>A tarefa continua com quem estava.</small>':''}`});
 return out}
// Já avisado por notificação (neste ou em outro aparelho da pessoa): não repete nas novidades.
function pushElsewhere(){return typeof pushReach==='function'?pushReach():typeof pushInfo!=='undefined'&&pushInfo.state==='on'}
function readSeen(){try{const v=JSON.parse(localStorage.getItem(newsKey())||'null');return Array.isArray(v)?new Set(v):null}catch(e){return null}}
function writeSeen(set){try{localStorage.setItem(newsKey(),JSON.stringify([...set].slice(-400)))}catch(e){}}
function showAdmNews(){if(!canShowAutomaticDialog()||!me()||document.querySelector('.dialog')||document.querySelector('#login-form'))return;const all=admNews();let seen=readSeen();
 if(!seen){seen=new Set(all.filter(x=>!x.act).map(x=>x.key));writeSeen(seen)}
 const fresh=all.filter(x=>!seen.has(x.key)&&(x.act||!pushElsewhere()));for(const x of all)if(!x.act&&!seen.has(x.key)&&pushElsewhere())seen.add(x.key);if(!fresh.length){writeSeen(seen);return}for(const x of fresh)seen.add(x.key);writeSeen(seen);navigator.vibrate?.([20,60,20]);
 openModal(modalHead('Novidades')+`<div class="news-list">${fresh.map(x=>`<div class="news-item${x.act?' act':''}">${icon(x.act?'swap':'bell')}<div class="grow">${x.html}${x.act?answerBtns(x.kind,x.act.id):''}</div></div>`).join('')}</div><div class="dialog-actions"><button class="button outline" data-action="adm-news-ok">Ok</button>${view.page!=='o-tasks'?`<button class="button" data-action="adm-news-go">Ver cronograma</button>`:''}</div>`);
 document.querySelector('.dialog')?.classList.add('news')}
// Resumo do dia: na primeira abertura do dia, um popup com o que é de cada um (a gestão vê também atrasos e pendências de todas as áreas).
const dayKey=()=>`gav-resumo:${authId}`;
function dayRow(ic,title,detail,go,tone='',value=''){return `<button class="inbox-item ${tone}" data-action="adm-day-go" data-go="${esc(go||'')}" data-v="${esc(value)}"><span class="inbox-ic">${icon(ic)}</span><span class="grow"><strong>${esc(title)}</strong>${detail?`<span>${esc(detail)}</span>`:''}</span>${go?icon('chevron','chevron'):''}</button>`}
function daySection(title,rows,count){return rows.length?`<div class="day-sec"><div class="section-title"><h2>${title}</h2>${count?`<small>${count}</small>`:''}</div><div class="inbox-list">${rows.join('')}</div></div>`:''}
function dayTaskRows(who){const d=today(),list=admTasksFor(d,who),rows=[],max=6;
 for(const t of list.slice(0,max)){const f=doneOf(t.id,d);rows.push(dayRow(f?'check':'clock',t.data.title,f?`Feita${f.created_by!==who?' por '+shortName(f.created_by_name||''):''}`:isPontual(t)?(t.data.due?`Pontual · prazo ${shortDate(t.data.due)}`:'Pontual, até concluir'):'Para hoje','o-tasks',f?'ok':''))}
 if(list.length>max)rows.push(dayRow('tasks',`E mais ${plural(list.length-max,'tarefa','tarefas')}`,'','o-tasks'));return {list,rows}}
function dayLateRows(who){const late=lateTasks(who),pl=pontualLate(who),rows=late.slice(0,5).map(x=>dayRow('clock',x.t.data.title,`Era para ${shortDate(x.d)} · há ${plural(Math.round((new Date(today())-new Date(x.d))/864e5),'dia','dias')}`,'o-tasks','late'));
 for(const t of pl.slice(0,Math.max(0,5-rows.length)))rows.push(dayRow('clock',t.data.title,`Prazo vencido em ${shortDate(t.data.due)}`,'o-tasks','late'));
 const n=late.length+pl.length;if(n>rows.length)rows.push(dayRow('tasks',`E mais ${plural(n-rows.length,'atrasada','atrasadas')}`,'','o-tasks','late'));return {n,rows}}
function dayContent(){const d=today(),u=me(),parts=[],kpi=[];
 if(isManager()){const inbox=typeof homeInbox==='function'?homeInbox():[],people=officePeople().sort(byName);
  if(typeof admOf==='function'&&!admError){const at=tasksOn(d),done=at.filter(t=>doneOf(t.id,d)).length,late=lateTasks().length+pontualLate().length;kpi.push([`${done}/${at.length}`,'tarefas do adm. hoje'],[late,late===1?'atrasada':'atrasadas',late?'late':''])}
  kpi.push([inbox.length,inbox.length===1?'pendência':'pendências',inbox.length?'warn':'']);
  parts.push(daySection('Precisa de você',inbox.map(x=>dayRow(x.ic,x.title,[x.area,x.detail].filter(Boolean).join(' · '),x.action,x.tone,x.value)),inbox.length)||`<div class="inbox-empty">${icon('check')}<div><strong>Tudo em dia</strong>Nenhuma pendência nas áreas agora.</div></div>`);
  if(typeof admOf==='function'&&!admError){parts.push(daySection('Administrativo hoje',people.map(p=>{const s=personTasks(p.id,d);return s.list.length||s.late?dayRow('user',p.name,[s.list.length?`${s.list.length-s.pend} de ${plural(s.list.length,'tarefa feita','tarefas feitas')}`:'Sem tarefa hoje',s.late?plural(s.late,'atrasada','atrasadas'):''].filter(Boolean).join(' · '),'o-tasks',s.late?'late':s.pend?'':'ok'):''}).filter(Boolean)));
   const mine=dayTaskRows(authId);parts.push(daySection('Suas tarefas',mine.rows,mine.list.length))}
  const sent=SHIFTS.map(([k])=>k).map(k=>{const cd=countDay(),c=countOf(cd,k),p=progressOf(cd,k);return `${shiftLabel(k)}: ${c?'enviada':p?shortName(p.waiter_name)+' contando':'pendente'}`}).join(' · ');
  const all=allToday(),s=stats(all);parts.push(daySection('Salão e limpeza',[dayRow('cloche','Conferências do Bar hoje',sent,'g-counts'),dayRow('spray','Limpeza',s.total?`${s.total-s.pending} de ${plural(s.total,'tarefa','tarefas')} hoje`:'Nenhuma lista com tarefas hoje','g-records')]))}
 else if(isOffice()){if(admError)parts.push(`<p class="micro">${esc(admError)}</p>`);else{
  const mine=dayTaskRows(authId),late=dayLateRows(authId),pend=tasksPendingTo(authId).length+transfersPendingTo(authId).length,done=mine.list.filter(t=>doneOf(t.id,d)).length;
  kpi.push([`${done}/${mine.list.length}`,'tarefas hoje'],[late.n,late.n===1?'atrasada':'atrasadas',late.n?'late':''],[pend,'para aceitar',pend?'warn':'']);
  if(pend)parts.push(daySection('Para aceitar',[dayRow('swap',plural(pend,'tarefa esperando o seu aceite','tarefas esperando o seu aceite'),'Toque para ver e responder','o-tasks','warn')]));
  parts.push(daySection('Atrasadas',late.rows,late.n));
  parts.push(daySection('Suas tarefas de hoje',mine.rows,mine.list.length)||`<div class="inbox-empty">${icon('check')}<div><strong>Nenhuma tarefa para hoje</strong>Quando tiver, ela aparece aqui.</div></div>`);
  const mods=officeModules(),ex=[];
  if(mods.includes('contratos')){const n=admOf('contrato').filter(c=>!c.data.audit).length;if(n)ex.push(dayRow('file',plural(n,'contrato sem auditoria','contratos sem auditoria'),'','o-contracts','warn'))}
  if(mods.includes('chamados')){const n=ticketsOpen().length;if(n)ex.push(dayRow('ticket',plural(n,'chamado aberto','chamados abertos'),'','o-tickets'))}
  if(mods.includes('notas')){const n=pendingPartners().length;if(n)ex.push(dayRow('receipt',plural(n,'parceiro com nota pendente','parceiros com nota pendente'),'Neste mês','o-notes','warn'))}
  if(mods.includes('pedidos')){const n=openOrders().length;if(n)ex.push(dayRow('truck',plural(n,'pedido com pendência','pedidos com pendência'),'','o-orders','warn'))}
  parts.push(daySection('Nas suas áreas',ex))}}
 else if(isWaiter()){parts.push(daySection(SHIFTS.length<2?'Contagem de hoje':'Conferências do Bar hoje',SHIFTS.map(([k])=>k).map(k=>{const cd=countDay(),c=countOf(cd,k),p=progressOf(cd,k);return dayRow(c?'check':'clock',`Contagem ${shiftLabel(k).toLowerCase()}`,c?`Enviada${c.waiter_name?' por '+shortName(c.waiter_name):''}`:p?`${shortName(p.waiter_name)} está contando`:'Ainda não foi feita','',c?'ok':'')})))}
 else{const lists=asgLists(u),took=new Set(assumedLists(u.id).map(l=>l.id));
  parts.push(daySection(lists.length>1?'Listas que você pode assumir':'Sua lista de hoje',lists.map(l=>{const ts=tasksForList(l,today(),u.id),late=ts.filter(t=>t.overdue&&!resolved(t)).length,done=ts.filter(t=>resolved(t)).length;return dayRow('clipboard',l.name,[done?`${done} de ${plural(ts.length,'tarefa','tarefas')}`:plural(ts.length,'tarefa','tarefas'),late?plural(late,'atrasada','atrasadas'):'',lists.length>1&&took.has(l.id)?'assumida por você':''].filter(Boolean).join(' · '),'',late?'late':'')}))||`<div class="inbox-empty">${icon('clipboard')}<div><strong>Nenhuma lista liberada</strong>Fale com a gestão.</div></div>`)}
 return `<p class="eyebrow">${esc(longDate(d))}</p><h2 class="day-hello">${greet(u.name)}</h2>${kpi.length?`<div class="day-kpis">${kpi.map(([v,l,c])=>`<div class="${c||''}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>`:''}${parts.join('')}`}
function dayDue(){let v=null;try{v=localStorage.getItem(dayKey())}catch(e){}return v!==today()}
function canShowAutomaticDialog(){
 const initialPage=view.page===startPage()||(me()?.role==='asg'&&view.page==='choose');
 return initialPage&&!document.activeElement?.matches?.('input,textarea,select,[contenteditable=true]')&&!document.querySelector('#count-form[data-dirty="1"]');
}
function showDay(force){if(!me()||document.querySelector('.dialog')||document.querySelector('#login-form'))return false;if(!force&&(!canShowAutomaticDialog()||!dayDue()||(typeof tourKey==='function'&&TOURS[me().role]&&!readKey(tourKey()))))return false;
 try{localStorage.setItem(dayKey(),today())}catch(e){}
 openModal(`<div class="dialog-top"><span class="micro">Resumo do dia</span><button class="icon-btn" data-action="close-modal" aria-label="Fechar janela">${icon('close')}</button></div>${dayContent()}<div class="dialog-actions"><button class="button" data-action="close-modal">${isWaiter()||!(isManager()||isOffice())?'Começar':'Ok, vamos lá'}</button></div>`);
 document.querySelector('.dialog')?.classList.add('daily');return true}
function showStart(){if(!synced){admNewsTimer=setTimeout(showStart,500);return}if(!showDay())showAdmNews()}
// Ao fechar o resumo, mostra as novidades (tarefas para aceitar etc.).
{const c0=closeModal;closeModal=function(...a){const was=!!document.querySelector('.dialog.daily');const r=c0.apply(this,a);if(was)setTimeout(showAdmNews,300);return r}}
// Duas pessoas no mesmo registro: antes de salvar, junta comentários e histórico da versão mais nova do servidor.
const entryKey=e=>`${e?.at}|${e?.by}|${e?.text}`;
function mergeEntries(a=[],b=[]){const seen=new Set(),out=[];for(const e of [...a,...b]){const k=entryKey(e);if(!seen.has(k)){seen.add(k);out.push(e)}}return out.sort((x,y)=>String(x.at).localeCompare(String(y.at)))}
const sameValue=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
// Só vai para o servidor o que esta pessoa mudou; o resto fica como está lá (não desfaz a edição de outra pessoa).
function mergeChanges(base,data,fresh){const out={...fresh};for(const k of Object.keys(data))if(!sameValue(data[k],base?.[k]))out[k]=data[k];return out}
async function admSave(kind,data,id){if(id){const base=admById(id)?.data,mine=data;try{const {data:fresh}=await sb.from('adm_items').select().eq('id',id).maybeSingle();if(fresh?.data){if(base)data=mergeChanges(base,mine,fresh.data);for(const k of ['comments','log'])if(Array.isArray(fresh.data[k])||Array.isArray(mine[k]))data={...data,[k]:mergeEntries(fresh.data[k],mine[k])}}}catch(e){}}
 const q=id?sb.from('adm_items').update({data}).eq('id',id):sb.from('adm_items').insert({kind,data});
 const {data:row,error}=await q.select().maybeSingle();if(error||!row){toast(admErrText(error));return null}
 const i=adm.findIndex(x=>x.id===row.id);if(i>=0)adm[i]=row;else adm.push(row);admIdx=null;return row}
// Histórico: cada lançamento guarda quem fez o quê e quando.
const logEntry=text=>({at:new Date().toISOString(),by:me().name,text});
const withLog=(old,data,text)=>text?{...data,log:[...(old?.log||[]),logEntry(text)]}:{...data,log:old?.log||[]};
function historyDialog(x){const log=(x?.data.log||[]).slice().reverse();openModal(modalHead('Histórico')+`<p class="subtitle">Registrado por ${esc(x.created_by_name||'—')} em ${dateBR(x.created_at)} às ${timeOf(x.created_at)}.</p>${log.length?`<div class="history">${log.map(h=>`<p><span>${esc(h.text)}</span><small>${esc(h.by)} · ${dateBR(h.at)} às ${timeOf(h.at)}</small></p>`).join('')}</div>`:'<p class="micro">Sem alterações registradas.</p>'}`)}
async function admRemove(id){const {error}=await sb.from('adm_items').delete().eq('id',id);if(error){toast(admErrText(error));return false}adm=adm.filter(x=>x.id!==id);return true}

/* ---------- Formatos ---------- */
// Sinal de menos de verdade (−): com hífen, o valor negativo quebrava de linha entre o sinal e o R$.
const brl=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}).replace(/^-/,'−');
// Dia no horário de Brasília (as datas de criação vêm do servidor em UTC).
const spDay=iso=>iso?dateInSP(new Date(iso)):'';
const dateBR=d=>{if(!d)return '';const s=String(d);return (s.length>10?spDay(s):s.slice(0,10)).split('-').reverse().join('/')};
const monthLabel=m=>{const [y,mm]=m.split('-').map(Number);return new Date(y,mm-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'}).replace(/^./,c=>c.toUpperCase())};
const shiftMonth=(m,n)=>{const [y,mm]=m.split('-').map(Number),d=new Date(y,mm-1+n,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`};
// Valor em reais no campo: 1500 → 1.500,00 (ao sair do campo).
function moneyText(v){if(v==null||v==='')return '';const n=Number(v);return Number.isFinite(n)?n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):''}
document.addEventListener('focusout',e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||!i.hasAttribute('data-money'))return;const v=parseMoney(i.value);if(Number.isFinite(v))i.value=moneyText(v)});
// CPF (11 números) ou CNPJ (14) com pontos, barra e traço, enquanto digita. Texto que não é só número fica como está.
function docMask(v){const raw=String(v??'');if(/[^\d.\/\-\s]/.test(raw))return raw.trim();const d=raw.replace(/\D/g,'').slice(0,14);if(!d)return '';
 return d.length<=11?d.replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/,'$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/,'.$1-$2')
  :d.replace(/^(\d{2})(\d{3})(\d{3})(\d{1,4})(\d{0,2})$/,(m,a,b,c,e,f)=>`${a}.${b}.${c}/${e}${f?'-'+f:''}`)}
document.addEventListener('input',e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||!i.hasAttribute('data-doc'))return;const atEnd=i.selectionStart===i.value.length,m=docMask(i.value);if(m!==i.value){i.value=m;if(atEnd)i.setSelectionRange(m.length,m.length)}});
function parseMoney(s){let t=String(s??'').trim().replace(/[R$\s]/g,'');if(!t)return NaN;if(t.includes(','))t=t.replace(/\./g,'').replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'');const v=Number(t);return Number.isFinite(v)?Math.round(v*100)/100:NaN}
const moneyInput=(name,v,label,req=true)=>`<label class="field"><span>${label}</span><span class="money-in"><b>R$</b><input name="${name}" data-money inputmode="decimal" ${req?'required':''} placeholder="0,00" value="${esc(moneyText(v))}"></span></label>`;
const dateInput=(name,v,label,req=false)=>`<label class="field"><span>${label}</span><input name="${name}" type="date" ${req?'required':''} value="${esc(v||'')}"></label>`;
const daysAgo=d=>{const n=Math.round((parseDate(today())-parseDate(d))/864e5);return n<=0?'hoje':n===1?'ontem':`há ${n} dias`};
function monthNav(m,action){return `<div class="month-nav"><button class="icon-btn" data-action="${action}" data-step="-1" aria-label="Mês anterior">${icon('back')}</button><strong>${monthLabel(m)}</strong><button class="icon-btn" data-action="${action}" data-step="1" aria-label="Próximo mês">${icon('chevron')}</button></div>`}
const admNotice=()=>admError?`<div class="notice">${icon('info')}<div><strong>Área administrativa indisponível</strong>${esc(admError)}</div></div>`:'';
const stampLine=x=>`<p class="micro">Registrado por ${esc(x.created_by_name||'—')} em ${dateBR(x.created_at)}${x.updated_at&&x.updated_at!==x.created_at&&x.updated_by_name?` · última alteração: ${esc(x.updated_by_name)}, ${dateBR(x.updated_at)} às ${timeOf(x.updated_at)}`:''}.</p>`;
// Valor por extenso para o recibo.
function extenso(v){const u=['','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','catorze','quinze','dezesseis','dezessete','dezoito','dezenove'],d=['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'],c=['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
 const tri=n=>{if(n===100)return 'cem';const p=[];if(n>=100){p.push(c[Math.floor(n/100)]);n%=100}if(n>=20){p.push(d[Math.floor(n/10)]);n%=10}if(n)p.push(u[n]);return p.join(' e ')};
 const num=n=>{if(!n)return 'zero';const parts=[],mi=Math.floor(n/1e6),mil=Math.floor(n%1e6/1000),r=n%1000;if(mi)parts.push(tri(mi)+(mi>1?' milhões':' milhão'));if(mil)parts.push(mil===1?'mil':tri(mil)+' mil');if(r)parts.push(tri(r));return parts.length>1&&(r<=100||r%100===0)&&r?parts.slice(0,-1).join(', ')+' e '+parts.at(-1):parts.join(r&&parts.length>1?', ':' e ')};
 const cents=Math.round(v*100),reais=Math.floor(cents/100),cent=cents%100,out=[];
 if(reais)out.push(num(reais)+(reais%1e6===0?' de':'')+(reais===1?' real':' reais'));if(cent)out.push(num(cent)+(cent===1?' centavo':' centavos'));return out.join(' e ')||'zero real'}

/* ---------- Navegação, perfis e páginas ---------- */
const OFFICE_PAGES={'o-hub':oHub,'o-tasks':oTasks,'o-tickets':oTickets,'o-notes':oNotes,'o-partners':oPartners,'o-orders':oOrders,'o-order':oOrder,'o-cash':oCash,'o-cash-config':oCashConfig,'o-contracts':oContracts};
// Funções do administrativo. Cada função tem o padrão dela; a gestão pode liberar outras para cada pessoa.
const ADM_MODULES=[['contratos','Auditoria de contratos','file',['o-contracts']],['chamados','Chamados','ticket',['o-tickets']],['notas','Notas fiscais','receipt',['o-notes','o-partners']],['pedidos','Pedidos','truck',['o-orders','o-order']],['caixas','Caixas','wallet',['o-cash']]];
const DEFAULT_MODULES={analista:['notas','pedidos','caixas'],contratos:['contratos','chamados']};
const officeModules=(u=me())=>Array.isArray(u?.adm_modules)?u.adm_modules:DEFAULT_MODULES[u?.role]||[];
function officePages(){if(isManager())return OFFICE_PAGES;const mods=officeModules();return Object.fromEntries(['o-tasks',...ADM_MODULES.filter(([k])=>mods.includes(k)).flatMap(x=>x[3])].map(k=>[k,OFFICE_PAGES[k]]))}
function officeModulesField(u,role){const cur=Array.isArray(u?.adm_modules)?u.adm_modules:DEFAULT_MODULES[role]||[];return `<div class="field"><span>Funções liberadas</span><div class="check-list">${ADM_MODULES.map(([k,l])=>`<label class="check-row"><input type="checkbox" name="modules" value="${k}" ${cur.includes(k)?'checked':''}><span>${l}${(DEFAULT_MODULES[role]||[]).includes(k)?'<small>Padrão da função</small>':''}</span></label>`).join('')}</div><small class="muted">O cronograma é de todos. Marque o que esta pessoa também faz.</small></div>`}
Object.assign(PAGE_META,{'o-hub':['Administrativo','Visão geral'],'o-tasks':['Administrativo','Cronograma'],'o-tickets':['Administrativo','Chamados'],'o-notes':['Administrativo','Notas fiscais'],'o-partners':['Administrativo','Parceiros'],'o-orders':['Administrativo','Pedidos'],'o-order':['Administrativo','Pedido'],'o-cash':['Administrativo','Caixas'],'o-cash-config':['Administrativo','Configurar caixas'],'o-contracts':['Administrativo','Auditoria de contratos']});
ROOTS.push('o-hub','o-tasks','o-contracts','o-tickets','o-notes','o-orders','o-cash');
Object.assign(SECTOR_OF,Object.fromEntries(Object.keys(OFFICE_PAGES).map(k=>[k,'adm'])));
function officeNav(){const p=view.page,b=(pages,act,ic,label)=>`<button class="${pages.includes(p)?'active':''}"${pages.includes(p)?' aria-current="page"':''} data-action="${act}">${icon(ic)}${label}</button>`;
 const short={contratos:'Contratos',chamados:'Chamados',notas:'Notas',pedidos:'Pedidos',caixas:'Caixas'},mods=officeModules(),items=[[['o-tasks'],'o-tasks','tasks','Tarefas'],...ADM_MODULES.filter(([k])=>mods.includes(k)).map(([k,,ic,pages])=>[pages,pages[0],ic,short[k]])];
 return `<nav class="bottom-nav" aria-label="Navegação principal">${items.map(x=>b(...x)).join('')}${b(['profile'],'profile','user','Perfil')}</nav>`}
function officeSideGroups(){if(isManager())return ['Administrativo',[['o-hub','briefcase','Visão geral',['o-hub']],['o-tasks','tasks','Cronograma',['o-tasks']],['o-contracts','file','Contratos',['o-contracts'],newContractErrors().length||0],['o-tickets','ticket','Chamados',['o-tickets'],newTickets().length||0],['o-notes','receipt','Notas fiscais',['o-notes','o-partners']],['o-orders','truck','Pedidos',['o-orders','o-order'],openOrders().length||0],['o-cash','wallet','Caixas',['o-cash','o-cash-config']]]];
 const mods=officeModules();return [['',[['o-tasks','tasks','Tarefas',['o-tasks']],...ADM_MODULES.filter(([k])=>mods.includes(k)).map(([k,l,ic,pages])=>[pages[0],ic,l,pages,k==='contratos'?admOf('contrato').filter(c=>!c.data.audit).length||0:k==='notas'?pendingPartners().length||0:0])]]]}
TOURS.analista=[['briefcase','Bem-vindo(a) à GAV!','Aqui fica o seu dia no administrativo: tarefas, notas, pedidos e caixas.'],['tasks','Cronograma','Em Tarefas aparecem as tarefas do dia. Toque para marcar como feita.'],['receipt','Notas e pedidos','Registre cada etapa das notas (recebida, vouchers, Zeev, pagamento) e a chegada dos pedidos, com o que veio errado.'],['wallet','Caixas','Lance cada pagamento, imprima o recibo para assinar e acompanhe o saldo de cada equipe.']];
TOURS.contratos=[['briefcase','Bem-vindo(a) à GAV!','Aqui fica o seu dia no administrativo.'],['tasks','Cronograma','Em Tarefas aparecem as tarefas do dia. Toque para marcar como feita.'],['ticket','Chamados','Registre o número e a data de cada chamado aberto e marque como feito quando finalizar. O botão Copiar copia a lista para enviar.']];

/* ---------- Visão geral (gestão) ---------- */
function oHub(){const d=today(),m=d.slice(0,7),mm=monthLabel(m).split(' ')[0].toLowerCase(),cs=admOf('contrato').filter(c=>String(c.data.dataVenda||'').slice(0,7)===m),tasks=tasksOn(d),done=tasks.filter(t=>doneOf(t.id,d)).length,late=lateTasks().length+pontualLate().length,open=ticketsOpen().length,nt=newTickets().length,people=officePeople(),lv=k=>cs.filter(c=>contractLevel(c)===k).length,aud=cs.filter(c=>c.data.audit).length;
 const ns=NOTE_TYPES.map(([t])=>noteSummary(t,m)),pend=ns.reduce((a,x)=>a+x.pend+x.prob,0),launched=ns.reduce((a,x)=>a+x.launched,0),due=ns.reduce((a,x)=>a+x.due,0);
 const ords=orders().filter(o=>orderMonth(o)===m&&o.data.arrivedAt),oo=openOrders().length,cx=cashes().filter(c=>c.data.active!==false);
 const row=(act,ic,title,big,sub,tone='')=>`<button class="hub-row ${tone}" data-action="${act}"><span class="hub-ic">${icon(ic)}</span><span class="grow"><strong>${title}</strong><small>${sub}</small></span><span class="hub-big">${big}</span>${icon('chevron','chevron')}</button>`;
 return sectorTabs('adm')+pageHead('Administrativo','Visão geral',`Resumo de hoje e de ${mm}.`)+admNotice()+`
 ${people.length?'':`<button class="tile pending-tile" data-action="g-asgs"><span class="tile-icon">${icon('users')}</span><span class="grow"><strong>Ninguém do administrativo cadastrado</strong><span class="muted">Cadastre assistentes de contratos e analistas em Pessoas → Administrativo.</span></span>${icon('chevron','chevron')}</button>`}
 <div class="hub-list">
  ${row('o-tasks','tasks','Cronograma',`${done}<em>/${tasks.length}</em>`,`feitas hoje${late?` · <b class="late-text">${plural(late,'atrasada','atrasadas')}</b>`:''}`,late?'late':'')}
  ${row('o-contracts','file','Contratos',`${aud}<em>/${cs.length}</em>`,`auditados em ${mm} · <span class="lv-inline">${levelDot('grave')}${lv('grave')} ${levelDot('medio')}${lv('medio')} ${levelDot('ok')}${lv('ok')}</span>`,lv('grave')?'late':'')}
  ${row('o-tickets','ticket','Chamados',`${open}`,`em aberto${nt?` · <b>${plural(nt,'novo','novos')}</b>`:''}`)}
  ${row('o-notes','receipt','Notas fiscais',`${launched}<em>/${due}</em>`,`lançadas no Zeev em ${mm}${pend?` · <b class="late-text">${plural(pend,'pendente','pendentes')}</b>`:''}`,pend?'warn':'')}
  ${row('o-orders','truck','Pedidos',`${ords.length}`,`${ords.length===1?'chegou':'chegaram'} em ${mm}${oo?` · <b class="late-text">${plural(oo,'com pendência','com pendência')}</b>`:''}`,oo?'warn':'')}
  ${cx.length?cx.map(c=>{const sm=cashSummary(c,m),wait=sm.ps.filter(p=>!payPaid(p)).length;return row('o-cash','wallet',esc(c.data.name),`<span class="hub-money">${brl(sm.left)}</span>`,`saldo de ${mm}${wait?` · <b class="late-text">${plural(wait,'aguardando pagamento','aguardando pagamento')}</b>`:''}`,sm.left<0||wait?'warn':'')}).join(''):row('o-cash','wallet','Caixas','—','nenhum caixa configurado')}
 </div>`}

/* ---------- Cronograma ---------- */
const taskActive=t=>t.data.active!==false;
const taskStart=t=>{const s=t.data.start||today(),c=spDay(t.created_at);return c&&c>s?c:s};
// Tarefa pontual: sem data fixa, fica na lista de hoje até alguém concluir (com prazo opcional).
const isPontual=t=>t.data.mode==='pontual';
function pontualOn(t,d){if(d<spDay(t.created_at))return false;const f=doneOf(t.id,d);return f?f.data.date===d:d===today()}
function taskDesc(t){
 const {start,end,repeat,due}=t.data;
 if(isPontual(t))return `Pontual, até concluir${due?` · prazo ${dateBR(due)}`:''}`;
 if(repeat?.type==='dates')return `${monthLabel(start.slice(0,7))} · dias ${listJoin(repeat.dates.map(d=>String(Number(d.slice(-2)))))}`;
 return describeRepeat({start,end,repeat});
}
// Pontual concluída some das listas de tarefas cadastradas (fica no dia em que foi feita e no histórico).
const pontualDone=t=>isPontual(t)&&!!doneOf(t.id,today());
// Tarefa encerrada: pontual concluída ou de uma vez só já feita. Sai das listas de tarefas cadastradas; continua no dia em que foi feita (histórico).
const onceDone=t=>!isPontual(t)&&t.data.repeat?.type==='once'&&!!doneOf(t.id,t.data.start||spDay(t.created_at));
const taskFinished=t=>pontualDone(t)||onceDone(t);
const lateP=(t,d)=>isPontual(t)&&t.data.due&&t.data.due<d&&!doneOf(t.id,d);
// Transferência: a tarefa daquele dia passa de uma pessoa para outra (pontual: até ser concluída). O cadastro não muda.
const transfersOf=task=>admOf('tarefa_transf').filter(x=>x.data.task===task).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
// Transferência para outra pessoa fica pendente até ela aceitar; só depois a tarefa muda de dono.
const transferOk=x=>!x.data.status||x.data.status==='aceita';
const transferApplies=(t,x,d)=>transferOk(x)&&(isPontual(t)?x.data.date<=d:x.data.date===d);
const transferOpen=x=>{const t=admById(x.data.task);return x.data.status==='pendente'&&t&&taskActive(t)&&(isPontual(t)?!doneOf(t.id,today()):x.data.date>=today())};
const transfersPendingTo=who=>admOf('tarefa_transf').filter(x=>x.data.to===who&&transferOpen(x));
const transferPendingFrom=(t,d,from)=>admOf('tarefa_transf').find(x=>x.data.task===t.id&&x.data.from===from&&transferOpen(x)&&(isPontual(t)||x.data.date===d));
const taskPendingIds=t=>Array.isArray(t.data.pending)?t.data.pending:[];
function assigneesOn(t,d){const pend=taskPendingIds(t);let a=(t.data.assignees||[]).filter(i=>!pend.includes(i));for(const x of transfersOf(t.id))if(transferApplies(t,x,d)&&a.includes(x.data.from)){a=a.filter(i=>i!==x.data.from);if(!a.includes(x.data.to))a.push(x.data.to)}return a}
const transferInto=(t,d,who)=>transfersOf(t.id).filter(x=>transferApplies(t,x,d)&&x.data.to===who).at(-1);
const pontualLate=who=>admOf('tarefa').filter(t=>taskActive(t)&&isPontual(t)&&t.data.due&&t.data.due<today()&&!doneOf(t.id,today())&&(!who||assigneesOn(t,today()).includes(who)));
const tasksOn=(d,who)=>admOf('tarefa').filter(t=>taskActive(t)&&(isPontual(t)?pontualOn(t,d):occursOn({start:t.data.start||today(),end:t.data.end,repeat:t.data.repeat},d)&&d>=taskStart(t))&&(!who||assigneesOn(t,d).includes(who))).sort((a,b)=>String(a.data.title).localeCompare(b.data.title,'pt-BR'));
const doneOf=(task,d)=>{const t=admById(task);return (admIndex().done.get(task)||[]).find(x=>t&&isPontual(t)||x.data.date===d)};
function lateTasks(who){const out=[];for(let i=1;i<=14;i++){const d=addDays(today(),-i);for(const t of tasksOn(d,who))if(!doneOf(t.id,d))out.push({t,d})}return out}
const assigneeNames=t=>(t.data.assignees||[]).map(id=>{const u=userById(id);return u?shortName(u.name)+(taskPendingIds(t).includes(id)?' (aguardando aceitar)':''):''}).filter(Boolean).join(', ')||'Sem responsável';
function admTaskRow(t,d,showWho,person){const f=doneOf(t.id,d),canUndo=f&&(isManager()||f.created_by===authId),tr=person&&transferInto(t,d,person),wait=person&&!f&&transferPendingFrom(t,d,person),canMove=person&&!f&&!wait&&d>=today()&&(isManager()||isOffice());return `<div class="adm-task${f?' done':''}"><button class="adm-check" data-action="adm-done" data-task="${t.id}" data-date="${d}" ${f&&!canUndo?'disabled':''} aria-pressed="${!!f}" aria-label="${f?'Desmarcar':'Marcar como feita'}: ${esc(t.data.title)}">${icon('check')}</button><div class="grow"><strong>${esc(t.data.title)}</strong>${t.data.notes?`<p>${esc(t.data.notes)}</p>`:''}<small>${f?`Feita por ${esc(shortName(f.created_by_name))} às ${timeOf(f.created_at)}${f.data.date!==spDay(f.created_at)?` de ${dateBR(f.created_at)}`:''}`:isPontual(t)?`${t.data.due&&t.data.due<today()?'<b class="late-text">':''}${esc(taskDesc(t))}${t.data.due&&t.data.due<today()?' · prazo vencido</b>':''}`:d<today()?`Era para ${dateBR(d)} · ${daysAgo(d)}`:esc(taskDesc(t))}${showWho?` · ${esc(assigneeNames(t))}`:''}</small>${tr?`<small class="transf-note">${icon('swap')}Transferida de ${esc(shortName(userById(tr.data.from)?.name||'—'))} por ${esc(shortName(tr.created_by_name))}${isManager()||tr.created_by===authId?` · <button class="link-btn" data-action="adm-transfer-undo" data-id="${tr.id}">desfazer</button>`:''}</small>`:''}${wait?`<small class="transf-note wait">${icon('clock')}Aguardando ${esc(shortName(userById(wait.data.to)?.name||'—'))} aceitar${isManager()||wait.created_by===authId?` · <button class="link-btn" data-action="adm-transfer-undo" data-id="${wait.id}">cancelar</button>`:''}</small>`:''}</div>${canMove?`<button class="transf-btn" data-action="adm-task-transfer" data-task="${t.id}" data-date="${d}" data-from="${person}" aria-label="Transferir: ${esc(t.data.title)}">${icon('swap')}<span>Transferir</span></button>`:''}</div>`}
// Equipe hoje: as tarefas do dia das colegas do administrativo (para cobrir atestado e folga).
function teamToday(d){const others=officePeople().filter(p=>p.id!==authId).sort(byName).map(p=>({p,list:admTasksFor(d,p.id)})).filter(x=>x.list.length);if(!others.length)return '';
 return `<div class="section-title"><h2>Equipe hoje</h2><small>pode concluir ou transferir</small></div>${others.map(x=>{const done=x.list.filter(t=>doneOf(t.id,d)).length;return `<details class="team-day"${done<x.list.length?' open':''}><summary><span class="pick-avatar sm">${esc(initials(x.p.name))}</span><strong>${esc(shortName(x.p.name))}</strong><small>${done} de ${x.list.length} feitas</small></summary><div class="adm-list">${x.list.map(t=>admTaskRow(t,d,false,x.p.id)).join('')}</div></details>`}).join('')}`}
function transferDialog(taskId,d,from){const t=admById(taskId);if(!t)return;const now=assigneesOn(t,d),opts=(isManager()?taskPeople():officePeople()).filter(p=>p.id!==from&&!now.includes(p.id)).sort(byName);
 openModal(modalHead('Transferir tarefa')+`<p class="subtitle"><b>${esc(t.data.title)}</b><br>De ${esc(shortName(userById(from)?.name||'—'))} · ${isPontual(t)?'até ser concluída':d===today()?'só hoje':'só em '+dateBR(d)}. ${isPontual(t)?'':'Nos outros dias continua como está no cronograma.'}</p><form id="adm-form" data-kind="tarefa_transf" data-task="${t.id}" data-date="${d}" data-from="${from}" autocomplete="off">${opts.length?`<div class="field"><span>Para quem?</span><div class="who-pick">${opts.map(p=>`<label class="who-chip"><input type="radio" name="to" value="${p.id}" required><span>${icon('check')}${esc(shortName(p.name))}</span></label>`).join('')}</div></div>`:'<p class="micro">Não há outra pessoa disponível.</p>'}<p class="micro">A pessoa precisa aceitar. Até lá, a tarefa continua com ${esc(shortName(userById(from)?.name||'quem está'))}.</p><p class="form-error" role="alert"></p><button class="button" type="submit" ${opts.length?'':'disabled'}>Transferir</button></form>`)}
function incomingCard(x){const t=admById(x.data.task);return `<div class="incoming"><div class="grow"><strong>${esc(t?.data.title||x.data.title||'Tarefa')}</strong><small>De ${esc(shortName(userById(x.data.from)?.name||'—'))}${x.created_by!==x.data.from?`, enviada por ${esc(shortName(x.created_by_name))}`:''} · ${t&&isPontual(t)?'até concluir':x.data.date===today()?'só hoje':'só em '+dateBR(x.data.date)}</small></div><div class="incoming-actions"><button class="button compact" data-action="adm-transfer-accept" data-id="${x.id}">${icon('check')}Aceitar</button><button class="button compact outline" data-action="adm-transfer-decline" data-id="${x.id}">Recusar</button></div></div>`}
const tasksPendingTo=who=>admOf('tarefa').filter(t=>taskActive(t)&&taskPendingIds(t).includes(who));
const answerBtns=(act,id)=>`<div class="incoming-actions"><button class="button compact" data-action="${act}-accept" data-id="${id}">${icon('check')}Aceitar</button><button class="button compact outline" data-action="${act}-decline" data-id="${id}">Recusar</button></div>`;
function incomingTaskCard(t){return `<div class="incoming"><div class="grow"><strong>${esc(t.data.title)}</strong><small>Nova tarefa de ${esc(shortName(t.created_by_name))} · ${esc(taskDesc(t))}</small></div>${answerBtns('adm-ptask',t.id)}</div>`}
function incomingHtml(){const xs=transfersPendingTo(authId),ts=tasksPendingTo(authId),n=xs.length+ts.length;return n?`<div class="section-title"><h2>Para aceitar</h2><small>${n}</small></div><div class="incoming-list">${ts.map(incomingTaskCard).join('')}${xs.map(incomingCard).join('')}</div>`:''}
async function answerTask(t,ok){if(!t||!taskPendingIds(t).includes(authId))return;const {error}=await sb.rpc('gav_adm_task_answer',{p_task:t.id,p_accept:ok});if(error){toast(/gav_adm_task_answer|PGRST202/.test(error.message+error.code)?'Falta atualizar o banco: execute supabase/administrativo.sql.':'Não foi possível responder. Tente de novo.');return}
 await loadAdm();if(document.querySelector('.dialog.news'))closeModal();render();toast(ok?'Tarefa aceita. Já está na sua lista.':'Tarefa recusada.')}
async function answerTransfer(x,ok){if(!x||x.data.to!==authId||x.data.status!=='pendente')return;const r=await admSave('tarefa_transf',{...x.data,status:ok?'aceita':'recusada',answeredAt:new Date().toISOString(),answeredBy:me().name},x.id);if(r){if(document.querySelector('.dialog.news'))closeModal();render();toast(ok?'Tarefa aceita. Já está na sua lista.':'Transferência recusada.')}}
function oTasks(){if(isManager())return oTasksManager();const u=me(),d=today(),list=admTasksFor(d,u.id),late=[...lateTasks(u.id),...pontualLate(u.id).map(t=>({t,d:today()}))],done=list.filter(t=>doneOf(t.id,d)).length,pc=list.length?Math.round(done/list.length*100):100,own=admOf('tarefa').filter(t=>t.created_by===authId&&!taskFinished(t)).sort((a,b)=>String(a.data.title).localeCompare(b.data.title,'pt-BR'));
 const next=[];for(let i=1;i<=6;i++){const dd=addDays(d,i);for(const t of tasksOn(dd,u.id))next.push({t,dd})}
 return `<p class="eyebrow">${esc(longDate(d))}</p><h1>${greet(u.name)}</h1><p class="subtitle">Seu cronograma de hoje. Toque na tarefa quando terminar.</p>${admNotice()}<button class="button outline compact self-task" data-action="adm-task-new">${icon('plus')}Criar tarefa</button>
 ${incomingHtml()}
 ${list.length?`<div class="progress-block"><div class="progress-top"><strong>${done} de ${list.length} feitas</strong><span>${pc}%</span></div><div class="track"><i style="width:${pc}%"></i></div></div>`:''}
 ${late.length?`<div class="section-title"><h2>Atrasadas</h2><small>${late.length}</small></div><div class="adm-list">${late.map(x=>admTaskRow(x.t,x.d,false,u.id)).join('')}</div>`:''}
 <div class="section-title"><h2>Hoje</h2><small>${list.filter(t=>!lateP(t,d)).length}</small></div>${list.filter(t=>!lateP(t,d)).length?`<div class="adm-list">${list.filter(t=>!lateP(t,d)).map(t=>admTaskRow(t,d,false,u.id)).join('')}</div>`:`<div class="empty">${icon('sparkles')}Nenhuma tarefa para hoje.</div>`}
 ${teamToday(d)}
 ${next.length?`<div class="section-title"><h2>Próximos dias</h2></div><div class="adm-next">${next.slice(0,12).map(x=>`<p><span>${esc(x.t.data.title)}</span><small>${x.dd===addDays(d,1)?'amanhã':esc(longDate(x.dd).split(',')[0])+' '+shortDate(x.dd)}</small></p>`).join('')}</div>`:''}
 ${own.length?`<div class="section-title"><h2>Tarefas que eu criei</h2><small>${own.length}</small></div><div class="card-grid">${own.map(t=>`<article class="assign-card${taskActive(t)?'':' paused'}"><h3>${esc(t.data.title)}</h3><p class="assign-repeat">${icon(isPontual(t)?'clock':'repeat')}${esc(taskDesc(t))}</p><p class="assign-text">${icon('users')} ${esc(assigneeNames(t))}</p>${(t.data.answers||[]).filter(r=>!r.ok).length?`<p class="assign-text late-text">Recusou: ${esc((t.data.answers||[]).filter(r=>!r.ok).map(r=>shortName(r.name)).join(', '))}</p>`:''}<div class="assign-actions"><button class="text-btn" data-action="adm-task-edit" data-id="${t.id}">Editar</button><button class="text-btn" data-action="adm-task-pause" data-id="${t.id}">${taskActive(t)?'Pausar':'Retomar'}</button><button class="text-btn danger-text" data-action="adm-task-del" data-id="${t.id}">Excluir</button></div></article>`).join('')}</div>`:''}`}
// Gestão: vê o cronograma de todos, com o resumo de cada pessoa (feitas, pendentes e atrasadas) e filtro por pessoa.
// Tarefa de VÁRIAS pessoas: depois de concluída, fica só com quem concluiu (some da lista dos outros),
// mesmo que quem concluiu não estivesse na tarefa. Tarefa de UMA pessoa concluída por um colega continua com o dono.
function tasksDoneBy(d,who){return admOf('tarefa_feita').filter(x=>x.created_by===who&&(x.data.date===d||(admById(x.data.task)&&isPontual(admById(x.data.task))&&spDay(x.created_at)===d))).map(x=>admById(x.data.task)).filter(Boolean)}
function admTasksFor(d,who){const shared=t=>assigneesOn(t,d).length>1;const mine=tasksOn(d,who).filter(t=>{const f=doneOf(t.id,d);return !f||f.created_by===who||!shared(t)});const extra=tasksDoneBy(d,who).filter(t=>shared(t)&&!mine.some(x=>x.id===t.id));return [...mine,...extra].sort((a,b)=>String(a.data.title).localeCompare(b.data.title,'pt-BR'))}
function personTasks(id,d){const list=admTasksFor(d,id).filter(t=>!lateP(t,d)),done=list.filter(t=>doneOf(t.id,d)).length,late=d===today()?lateTasks(id).length+pontualLate(id).length:0;return {list,done,pend:list.length-done,late}}
function oTasksManager(){const d=view.admDay||today(),all=admOf('tarefa').filter(t=>!taskFinished(t)).sort((a,b)=>String(a.data.title).localeCompare(b.data.title,'pt-BR')),people=taskPeople().filter(p=>p.role!=='gestor'||admOf('tarefa').some(t=>(t.data.assignees||[]).includes(p.id))||tasksDoneBy(d,p.id).some(t=>assigneesOn(t,d).length>1)),who=view.taskPerson&&people.some(p=>p.id===view.taskPerson)?view.taskPerson:null,shown=who?people.filter(p=>p.id===who):people,orphan=tasksOn(d).filter(t=>!(t.data.assignees||[]).some(id=>people.some(p=>p.id===id)));
 const stats=[...people].sort((a,b)=>(b.id===authId)-(a.id===authId)).map(p=>({p,...personTasks(p.id,d)})),lateRows=d===today()?[...new Map(shown.flatMap(p=>[...lateTasks(p.id).map(x=>({...x,p})),...pontualLate(p.id).map(t=>({t,d:t.data.due,p}))]).map(x=>[`${x.t.id}|${isPontual(x.t)?'p':x.d}`,x])).values()]:[];
 return sectorTabs('adm')+pageHead('Administrativo','Cronograma','Toque no nome para ver as tarefas da pessoa.',headBtn('adm-task-new','Nova tarefa'))+admNotice()+`
 <div class="day-switch"><button class="icon-btn" data-action="adm-day" data-step="-1" aria-label="Dia anterior">${icon('back')}</button><strong>${d===today()?'Hoje':esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</strong><button class="icon-btn" data-action="adm-day" data-step="1" aria-label="Próximo dia">${icon('chevron')}</button></div>
 ${people.length?`<div class="crono-people">${stats.map(x=>{const open=who===x.p.id,pc=x.list.length?Math.round(x.done/x.list.length*100):0,late=open&&d===today()?[...lateTasks(x.p.id).map(y=>({...y})),...pontualLate(x.p.id).map(t=>({t,d:t.data.due}))]:[];
  return `<section class="crono-person${open?' open':''}${x.late?' late':''}"><button class="crono-row" data-action="adm-task-person" data-id="${x.p.id}" aria-expanded="${open}"><span class="pick-avatar sm">${esc(initials(x.p.name))}</span><span class="crono-who"><strong>${esc(shortName(x.p.name))}${x.p.id===authId?' <em>(você)</em>':''}</strong><small>${esc(ROLE_NAMES[x.p.role]||'')}${x.late?` · <b class="st-crit">${x.late} ${x.late===1?'atrasada':'atrasadas'}</b>`:''}</small></span><span class="crono-num"><b>${x.done}/${x.list.length}</b><i class="crono-bar"><i style="width:${pc}%"></i></i></span>${icon('chevron','chevron')}</button>${open?`<div class="crono-body">${late.length?`<p class="crono-sub">Atrasadas</p><div class="adm-list">${late.map(y=>admTaskRow(y.t,isPontual(y.t)?today():y.d,false)).join('')}</div>`:''}${x.list.length?`<p class="crono-sub">${d===today()?'Hoje':'Neste dia'}</p><div class="adm-list">${x.list.map(t=>admTaskRow(t,d,false,x.p.id)).join('')}</div>`:`<p class="micro">Nada ${d===today()?'para hoje':'neste dia'}.</p>`}</div>`:''}</section>`}).join('')}</div>`:`<div class="empty">${icon('users')}Ninguém do administrativo cadastrado.</div>`}


 ${!who&&orphan.length?`<div class="section-title"><h2>Sem responsável</h2></div><div class="adm-list">${orphan.map(t=>admTaskRow(t,d)).join('')}</div>`:''}
 ${!people.some(p=>tasksOn(d,p.id).length)?`<div class="empty">${icon('sparkles')}Nenhuma tarefa ${d===today()?'para hoje':'neste dia'}.</div>`:''}
 <details class="crono-all"><summary>Tarefas cadastradas <small>${all.length}</small></summary>${all.length?`<div class="card-grid">${all.map(t=>`<article class="assign-card${taskActive(t)?'':' paused'}"><h3>${esc(t.data.title)}</h3><p class="assign-repeat">${icon(isPontual(t)?'clock':'repeat')}${esc(taskDesc(t))}${isPontual(t)&&doneOf(t.id,today())?' · concluída':''}</p><p class="assign-text">${icon('users')} ${esc(assigneeNames(t))}${officePeople().some(p=>p.id===t.created_by)?` · criada por ${esc(shortName(t.created_by_name))}`:''}</p>${t.data.notes?`<p class="assign-text">${esc(t.data.notes)}</p>`:''}${taskActive(t)?'':'<div class="chip-row"><span class="chip warn">Pausada</span></div>'}<div class="assign-actions"><button class="text-btn" data-action="adm-task-edit" data-id="${t.id}">Editar</button><button class="text-btn" data-action="adm-task-pause" data-id="${t.id}">${taskActive(t)?'Pausar':'Retomar'}</button><button class="text-btn danger-text" data-action="adm-task-del" data-id="${t.id}">Excluir</button></div></article>`).join('')}</div>`:`<div class="empty">${icon('tasks')}Crie a primeira tarefa em “Nova tarefa”: checklist da sala, rasgar caixas, conferências…</div>`}</details>`}
function taskMonthDays(month){
 const first=month+'-01',days=diffDays(first,shiftMonth(month,1)+'-01');
 return Array.from({length:days},(_,i)=>addDays(first,i));
}
function taskMonthCalendar(month,dates){
 const first=month+'-01',now=today(),pad=Array(parseDate(first).getDay()).fill('<span aria-hidden="true"></span>').join('');
 return `<div class="cal-head"><button type="button" class="icon-btn" data-action="adm-task-month" data-step="-1" aria-label="Mês anterior">${icon('back')}</button><strong id="task-month-label" aria-live="polite">${esc(monthLabel(month))}</strong><button type="button" class="icon-btn" data-action="adm-task-month" data-step="1" aria-label="Próximo mês">${icon('chevron')}</button></div>
 <div class="task-month-grid" role="group" aria-labelledby="task-month-label">${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(c=>`<small aria-hidden="true">${c}</small>`).join('')}${pad}${taskMonthDays(month).map(d=>{const on=dates.includes(d);return `<label class="task-month-day"><input type="checkbox" name="taskDates" value="${d}" aria-label="${esc(longDate(d))}" ${on?'checked':d<now?'disabled':''}><span>${Number(d.slice(-2))}</span></label>`}).join('')}</div>
 <input type="hidden" name="taskMonth" value="${month}"><p class="micro">Marque os dias em que a atividade deve aparecer neste mês.</p>`;
}
const taskAssigneeCount=n=>n?plural(n,'pessoa selecionada','pessoas selecionadas'):'Escolher pessoas';
function taskAssigneePicker(x,self){
 const people=self?officePeople().sort((a,b)=>(b.id===authId)-(a.id===authId)||byName(a,b)):taskPeople();
 const selected=new Set(x.assignees||[]),pending=new Set(taskPendingIds({data:x}));
 const count=people.filter(p=>selected.has(p.id)).length;
 const person=p=>`<label class="task-assignee"><input type="checkbox" name="assignees" value="${esc(p.id)}" ${selected.has(p.id)?'checked':''}><span>${esc(self&&p.id===authId?'Eu':personName(p.name))}${pending.has(p.id)?'<small>Aguardando aceite</small>':''}</span></label>`;
 const groups=[['contratos','Assistentes de contratos'],['analista','Analistas'],['gestor','Gestão']];
 return `<details class="task-assignees"><summary><strong>Responsáveis</strong><span data-task-assignee-count aria-live="polite">${taskAssigneeCount(count)}</span>${icon('chevron','task-assignees-chevron')}</summary>
 <div class="task-assignees-body">${people.length?`
 ${self?`<div class="task-assignees-grid">${people.map(person).join('')}</div>`:`
 <div class="task-assignees-tools"><button type="button" class="text-btn" data-action="adm-assign-all">${count===people.length?'Desmarcar todos':'Marcar todos'}</button></div>
 ${groups.map(([role,label])=>{const group=people.filter(p=>p.role===role);return group.length?`<section class="task-assignees-group"><h3>${label}</h3><div class="task-assignees-grid">${group.map(person).join('')}</div></section>`:''}).join('')}`}
 <p class="micro">${self?'Colegas precisam aceitar a tarefa para ela aparecer no cronograma.':'Uma conclusão vale para todos os responsáveis.'}</p>`:'<p class="micro">Cadastre os responsáveis em Pessoas.</p>'}</div></details>`;
}
function updateTaskAssignees(picker){
 const choices=[...picker.querySelectorAll('[name=assignees]')],count=choices.filter(input=>input.checked).length;
 picker.querySelector('[data-task-assignee-count]').textContent=taskAssigneeCount(count);
 const toggle=picker.querySelector('[data-action=adm-assign-all]');
 if(toggle)toggle.textContent=count===choices.length?'Desmarcar todos':'Marcar todos';
}
function admTaskDialog(t){
 const self=!isManager(),x=t?.data||{repeat:{type:'daily',every:1},start:today(),assignees:self?[authId]:[]};
 const mode=x.mode==='pontual'?'pontual':x.repeat?.type==='dates'?'dates':'agenda';
 const month=(mode==='dates'?x.start:today()).slice(0,7);
 const modes=[['agenda','Com data'],['dates','Dias do mês'],['pontual','Pontual']];
 openModal(modalHead(t?'Editar tarefa':'Nova tarefa')+`<form id="adm-form" class="task-editor" data-kind="tarefa" data-id="${esc(t?.id||'')}" autocomplete="off">
 <div class="task-editor-body">
  <label class="field"><span>Nome da tarefa</span><input name="title" required maxlength="120" value="${esc(x.title||'')}" placeholder="Ex.: Enviar o checklist da sala"></label>
  <fieldset class="task-editor-schedule plain"><legend>Agendamento</legend>
   <div class="task-editor-modes">${modes.map(([value,label])=>`<label><input type="radio" name="tmode" value="${value}" ${mode===value?'checked':''}><span>${label}</span></label>`).join('')}</div>
   <fieldset id="t-agenda" class="plain" ${mode==='agenda'?'':'hidden disabled'}>${repeatWrap(mode==='dates'?{type:'once'}:x.repeat||{type:'daily',every:1},x.start||today(),mode==='dates'?null:x.end,true)}</fieldset>
   <fieldset id="t-dates" class="plain task-month-picker" ${mode==='dates'?'':'hidden disabled'}>${taskMonthCalendar(month,mode==='dates'?x.repeat.dates:[])}</fieldset>
   <fieldset id="t-pontual" class="plain" ${mode==='pontual'?'':'hidden disabled'}><p class="micro">Fica no cronograma até alguém concluir.</p>${dateInput('due',x.due,'Prazo <em>(opcional)</em>')}</fieldset>
  </fieldset>
  ${taskAssigneePicker(x,self)}
  <label class="field task-editor-notes"><span>Como fazer <em>(opcional)</em></span><textarea name="notes" rows="2" maxlength="500">${esc(x.notes||'')}</textarea></label>
 </div>
 <div class="task-editor-footer"><p class="form-error" role="alert"></p><button class="button" type="submit">${t?'Salvar alterações':'Criar tarefa'}</button></div></form>`);
}
async function toggleDone(task,d){const f=doneOf(task,d);if(f){if(!(isManager()||f.created_by===authId))return;if(await admRemove(f.id))render();return}const t=admById(task);if(!t)return;const r=await admSave('tarefa_feita',{task,date:isPontual(t)?today():d,title:t.data.title});if(r){navigator.vibrate?.(15);render();toast('Tarefa feita ✓')}}

/* ---------- Chamados ---------- */
const ticketsOpen=()=>admOf('chamado').filter(x=>x.data.status!=='feito').sort((a,b)=>String(a.data.openedAt).localeCompare(String(b.data.openedAt)));
const ticketsDone=()=>admOf('chamado').filter(x=>x.data.status==='feito').sort((a,b)=>String(b.data.doneAt||'').localeCompare(String(a.data.doneAt||'')));
function oTickets(){const tab=view.ticketTab||'open',open=ticketsOpen(),done=ticketsDone(),list=tab==='open'?open:done.slice(0,60);
 return (isManager()?sectorTabs('adm'):'')+pageHead('Administrativo','Chamados','Registre o número e a data de cada chamado aberto e acompanhe até finalizar.',`<div class="head-actions"><button class="button compact outline head-action" data-action="adm-ticket-copy">${icon('copy')}Copiar</button>${headBtn('adm-ticket-new','Registrar chamado')}</div>`)+admNotice()+`
 <div class="area-tabs" role="tablist"><button role="tab" aria-selected="${tab==='open'}" class="${tab==='open'?'active':''}" data-action="adm-ticket-tab" data-tab="open">Em aberto <small>${open.length}</small></button><button role="tab" aria-selected="${tab==='done'}" class="${tab==='done'?'active':''}" data-action="adm-ticket-tab" data-tab="done">Finalizados <small>${done.length}</small></button></div>
 ${list.length?`<div class="card-grid">${list.map(x=>`<article class="assign-card ticket${x.data.status==='feito'?' done':''}"><div class="ticket-top"><strong>Nº ${esc(x.data.number)}</strong>${x.data.status==='feito'?`<span class="chip done">Feito ${dateBR(x.data.doneAt)}</span>`:`<span class="chip warn">Aberto ${daysAgo(x.data.openedAt)}</span>`}</div><p class="assign-text">${esc(x.data.description||'')}</p><p class="micro">Aberto em ${dateBR(x.data.openedAt)} · registrado por ${esc(shortName(x.created_by_name))}${x.data.status==='feito'&&x.data.doneBy?` · finalizado por ${esc(shortName(x.data.doneBy))}`:''}</p>${doneCheck(x)}<div class="assign-actions"><button class="text-btn" data-action="adm-ticket-edit" data-id="${x.id}">Editar</button><button class="text-btn" data-action="adm-history" data-id="${x.id}">Histórico</button><button class="text-btn danger-text" data-action="adm-ticket-del" data-id="${x.id}">Excluir</button></div></article>`).join('')}</div>`:`<div class="empty">${icon('ticket')}${tab==='open'?'Nenhum chamado em aberto.':'Nenhum chamado finalizado ainda.'}</div>`}`}
// Botão grande de concluir: caixa que marca com animação; feito, mostra quem e quando e permite reabrir.
function doneCheck(x){const on=x.data.status==='feito';return `<button class="done-check${on?' is-on':''}" data-action="adm-ticket-toggle" data-id="${x.id}" role="checkbox" aria-checked="${on}"><span class="dc-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="dc-text"><strong>${on?'Feito':'Marcar como feito'}</strong>${on?'<small>Toque para reabrir</small>':''}</span></button>`}
function ticketDialog(x){const d=x?.data||{openedAt:today()};openModal(modalHead(x?'Editar chamado':'Registrar chamado')+`<form id="adm-form" data-kind="chamado" data-id="${x?.id||''}" autocomplete="off"><div class="field-grid"><label class="field"><span>Número do chamado</span><input name="number" required maxlength="40" value="${esc(d.number||'')}" placeholder="Ex.: 123456"></label>${dateInput('openedAt',d.openedAt,'Aberto em',true)}</div><label class="field"><span>Descrição</span><textarea name="description" rows="3" required maxlength="800" placeholder="O que foi pedido no chamado">${esc(d.description||'')}</textarea></label><p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button></form>`)}
// Modelo da sala: descrição e, embaixo, "(Chamado aberto #número aberto dia dd/mm/aaaa)", um bloco por chamado em aberto.
function ticketCopyText(){return ticketsOpen().map(x=>`${String(x.data.description||'').trim()}\n(Chamado aberto #${String(x.data.number).replace(/^#/,'')} aberto dia ${dateBR(x.data.openedAt)})`).join('\n\n')}
async function copyText(text){try{await navigator.clipboard.writeText(text);return true}catch(e){const t=document.createElement('textarea');t.value=text;t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();let ok=false;try{ok=document.execCommand('copy')}catch(x){}t.remove();return ok}}

/* ---------- Notas fiscais (parceiros e alimentação PJ) ---------- */
const NOTE_TYPES=[['parceiro','Parceiros'],['alimentacao','Alimentação PJ']];
const NOTE_STEPS=[['recebida','Nota recebida'],['vouchers','Baixa nos vouchers'],['zeev','Lançada no Zeev'],['pagamento','Pagamento']];
// Um parceiro pode ser dos dois tipos (parceiro e alimentação PJ): cada tipo tem a própria nota no mês.
const partnerTypes=p=>Array.isArray(p?.data.types)&&p.data.types.length?p.data.types:[p?.data.type||'parceiro'];
const noteType=n=>n.data.type||partnerTypes(admById(n.data.partner))[0];
const partnersOf=t=>admOf('parceiro').filter(p=>partnerTypes(p).includes(t)).sort((a,b)=>String(a.data.name).localeCompare(b.data.name,'pt-BR'));
// Um parceiro pode mandar mais de uma nota no mês: cada nota é um registro com as próprias etapas.
const notesOf=(partner,m,t)=>admOf('nota').filter(n=>n.data.partner===partner&&n.data.month===m&&(!t||noteType(n)===t)).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
const noteOf=(partner,m,t)=>notesOf(partner,m,t)[0];
// Parceiro vale a partir do mês em que foi cadastrado até o mês em que saiu da lista (o histórico anterior fica).
const partnerFrom=p=>p.data.since||spDay(p.created_at).slice(0,7)||'0000-00';
const partnerInMonth=(p,m)=>m>=partnerFrom(p)&&(!p.data.inactiveFrom||m<p.data.inactiveFrom);
const partnersIn=(t,m)=>partnersOf(t).filter(p=>partnerInMonth(p,m)||noteOf(p.id,m,t));
// Nota: recebida (data) ou "sem nota este mês" (decidido). Vouchers chegam todo mês: baixa ou "não entregou" (vira cobrança).
const voucherMissing=n=>!!n?.data.steps?.vouchers?.missing;
const noteNone=n=>!!n?.data.steps?.recebida?.none;
const notePending=n=>!n?.data.steps?.recebida?.date&&!noteNone(n);
// Nota recebida com problema (valor errado, dados errados…): continua pendente até ser resolvida.
const noteProblem=n=>!!n?.data.problem&&!n.data.problem.resolved;
const noteLaunched=n=>!!n?.data.steps?.zeev?.date;
// Situação do parceiro no mês somando as notas: pendente até chegar a primeira (ou se alguma registrada ainda não chegou).
function partnerMonth(p,m,t){const ns=notesOf(p.id,m,t),real=ns.filter(n=>!noteNone(n)),none=!real.length&&ns.some(noteNone);
 return {ns,real,none,pending:!none&&(!real.length||real.some(notePending)),problem:real.some(noteProblem),launched:real.length>0&&real.every(noteLaunched),received:real.filter(n=>n.data.steps?.recebida?.date).length}}
const noteLabel=(n,i,total)=>total>1?(n.data.number?`nota nº ${n.data.number}`:`${i+1}ª nota`):'nota';
const pendingPartners=(m=today().slice(0,7))=>NOTE_TYPES.flatMap(([t])=>partnersIn(t,m).filter(p=>{const x=partnerMonth(p,m,t);return x.pending||x.problem}));
function noteStatus(n){const s=n?.data.steps||{},pill=(ok,cls,txt)=>`<span class="step-pill${cls}">${ok?icon('check'):''}${txt}</span>`,d=x=>x?' '+shortDate(x):'';
 if(noteNone(n))return pill(false,' muted-pill','Sem nota no mês');
 return [noteNone(n)?pill(false,' muted-pill','Sem nota no mês'):noteProblem(n)?pill(false,' warn-pill','Nota com problema'):pill(!!s.recebida?.date,s.recebida?.date?' ok':' bad',s.recebida?.date?`Nota${d(s.recebida.date)}`:'Pendente de receber'),voucherMissing(n)?pill(false,' bad','Voucher não entregue'):pill(!!s.vouchers?.date,s.vouchers?.date?' ok':'',`Vouchers${d(s.vouchers?.date)}${s.vouchers?.file?' · PDF':''}`),pill(!!s.zeev?.date,s.zeev?.date?' ok':'',s.zeev?.date?`Lançada${d(s.zeev.date)}`:'Lançamento no Zeev'),s.pagamento?.date?pill(!!s.pagamento.done,s.pagamento.done?' ok':'',s.pagamento.done?`Pago${d(s.pagamento.date)}`:`Pagar${d(s.pagamento.date)}`):''].join('')}
// O que falta cobrar no mês: nota ainda pendente ou voucher sem baixa (inclusive o marcado como não entregue).
function noteCharges(t,m){return partnersIn(t,m).filter(p=>partnerInMonth(p,m)).map(p=>{const x=partnerMonth(p,m,t),miss=[];if(x.none)return {p,miss};if(!x.real.length){miss.push('nota fiscal');miss.push('voucher');return {p,miss}}
 x.real.forEach((n,i)=>{const s=n.data.steps||{},lb=noteLabel(n,i,x.real.length),of=x.real.length>1?` (${lb})`:'';if(notePending(n))miss.push('nota fiscal'+of);if(noteProblem(n))miss.push(`correção da ${lb} (${n.data.problem.text||'problema na nota'})`);if(voucherMissing(n))miss.push(`voucher${of} (não entregou${s.vouchers.reason?': '+s.vouchers.reason:''})`);else if(!s.vouchers?.date)miss.push('voucher'+of)});return {p,miss}}).filter(x=>x.miss.length)}
const chargeText=(t,m)=>[`*Cobrança — ${t==='alimentacao'?'Alimentação PJ':'Parceiros'} — ${monthLabel(m)}*`,'',...noteCharges(t,m).map(x=>`• ${x.p.data.name}: falta ${x.miss.join(' e ')}`)].join('\n');
// Resumo do mês (gestão e analista): notas recebidas, lançadas, pagas, valores.
function noteSummary(t,m){const ps=partnersIn(t,m),xs=ps.map(p=>partnerMonth(p,m,t)),c=f=>xs.filter(f).length;return {total:ps.length,due:ps.length-c(x=>x.none),pend:c(x=>x.pending),prob:c(x=>x.problem),launched:c(x=>x.launched),none:c(x=>x.none),noVoucher:c(x=>x.real.some(voucherMissing)),notes:xs.reduce((a,x)=>a+x.received,0)}}
function noteSummaryHtml(m){const pct=(a,b)=>b?Math.round(a/b*100):0;return `<div class="note-sum">${NOTE_TYPES.map(([t,l])=>{const x=noteSummary(t,m);if(!x.total)return '';return `<div class="note-sum-card"><strong>${l}</strong><div class="note-sum-row">${[['Pendentes de receber',x.pend,x.due,'bad'],['Pendentes com problema',x.prob,x.due,'warn'],['Lançadas no Zeev',x.launched,x.due,'ok']].map(([lb,a,b,cls])=>`<div class="ns-${cls}"><small>${lb}</small><b>${a}<em>/${b}</em></b><span class="dash-bar"><i style="width:${pct(a,b)}%"></i></span><span class="pct">${pct(a,b)}%</span></div>`).join('')}</div>${x.noVoucher||x.none?`<p class="note-sum-foot">${x.noVoucher?`<span class="late-text">${plural(x.noVoucher,'voucher não entregue','vouchers não entregues')}</span>`:''}${x.none?`<span>${plural(x.none,'parceiro sem nota no mês','parceiros sem nota no mês')}</span>`:''}</p>`:''}</div>`}).join('')}</div>`}
// Linha do parceiro: uma linha por nota do mês e, depois da primeira recebida, o botão para lançar outra.
function noteLine(p,t,m,n,i,total){const name=`${esc(p.data.name)}${total>1?` <small class="note-no">· ${esc(noteLabel(n,i,total))}</small>`:''}${partnerInMonth(p,m)?'':' <small class="muted">· saiu da lista</small>'}`;
 return `<button class="note-row" data-action="adm-note" data-partner="${p.id}" data-type="${t}" data-note="${n?.id||''}"><span class="grow"><strong>${name}</strong><span class="step-row">${noteStatus(n)}</span>${noteProblem(n)&&n.data.problem?.text?`<small class="late-text">${esc(n.data.problem.text)}</small>`:''}${n?.data.number||n?.data.value||n?.data.log?.length?`<small>${[total<2&&n.data.number?'Nota '+esc(n.data.number):'',n.data.value?brl(n.data.value):'',n.data.log?.length?`última ação: ${esc(shortName(n.data.log.at(-1).by))}, ${dateBR(n.data.log.at(-1).at)}`:''].filter(Boolean).join(' · ')}</small>`:''}</span>${icon('chevron','chevron')}</button>`}
function noteGroup(p,t,m){const x=partnerMonth(p,m,t),ns=x.ns.length?x.ns:[null];return `<div class="note-group${ns.length>1?' multi':''}">${ns.map((n,i)=>noteLine(p,t,m,n,i,ns.length)).join('')}${x.received&&!x.none?`<button class="note-add" data-action="adm-note-new" data-partner="${p.id}" data-type="${t}">${icon('plus')}Outra nota deste parceiro</button>`:''}</div>`}
function oNotes(){const t=view.noteType||'parceiro',m=view.noteMonth||today().slice(0,7),ps=partnersIn(t,m),ch=noteCharges(t,m);
 return (isManager()?sectorTabs('adm'):'')+pageHead('Administrativo','Notas fiscais','Uma linha por parceiro em cada mês: nota recebida (ou com problema), baixa nos vouchers e lançamento no Zeev.',`<button class="button compact outline head-action" data-action="o-partners">${icon('users')}Parceiros</button>`)+admNotice()+`
 ${monthNav(m,'adm-note-month')}
 ${ps.length?`<div class="charge-bar${ch.length?'':' ok'}">${icon(ch.length?'info':'check')}<span class="grow">${ch.length?`<strong>Pendentes em ${monthLabel(m).split(' ')[0].toLowerCase()}</strong> · ${plural(ch.length,'parceiro','parceiros')}`:'<strong>Nada pendente</strong> neste mês'}</span>${ch.length?`<button class="button compact outline" data-action="adm-note-charge">${icon('copy')}Copiar cobrança</button>`:''}</div>`:''}
 ${noteSummaryHtml(m)}
 <div class="area-tabs" role="tablist">${NOTE_TYPES.map(([k,l])=>`<button role="tab" aria-selected="${t===k}" class="${t===k?'active':''}" data-action="adm-note-type" data-type="${k}">${l} <small>${partnersIn(k,m).length}</small></button>`).join('')}</div>
 ${ps.length?`
 <div class="adm-list">${ps.map(p=>noteGroup(p,t,m)).join('')}</div>`
 :`<div class="empty">${icon('users')}Nenhum ${t==='parceiro'?'parceiro':'fornecedor de alimentação PJ'} neste mês. Toque em “Parceiros” para cadastrar.</div>`}`}
// Etapa da nota: marca com um toque; a data (hoje) aparece só depois de marcar e pode ser trocada.
const nStep=(k,label,date,extra='')=>`<div class="nstep${date?' on':''}"><label class="nstep-head"><input type="checkbox" data-step="${k}" ${date?'checked':''}><span class="dc-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><strong>${label}</strong></label><input type="date" name="${k}" value="${esc(date||'')}" aria-label="Data: ${label}" ${date?'':'hidden'}>${extra}</div>`;
// Arquivo da baixa dos vouchers (PDF ou foto): vai para o armazenamento privado "vouchers" assim que é escolhido.
const VFILE_MAX=10*1024*1024,VFILE_TYPES=['application/pdf','image/jpeg','image/png','image/webp'];
const VFILE_KINDS={voucherFile:['Anexar PDF da baixa','Baixa dos vouchers'],notaFile:['Anexar nota (opcional)','Nota']};
const vfileHtml=(f,field='voucherFile')=>{const [lab,def]=VFILE_KINDS[field]||VFILE_KINDS.voucherFile;return `<div class="vfile" data-field="${field}"><input type="hidden" name="${field}" value="${esc(f?JSON.stringify(f):'')}">${f?`<button type="button" class="vfile-chip" data-action="adm-vfile-open" data-path="${esc(f.path)}">${icon('note')}<span>${esc(f.name||def)}</span></button><button type="button" class="text-btn" data-action="adm-vfile-download" data-path="${esc(f.path)}" data-name="${esc(f.name||'')}">${icon('download')}Baixar</button><button type="button" class="link-btn" data-action="adm-vfile-clear">remover</button><a class="link-btn" data-vfile-ready target="_blank" rel="noopener" hidden>Abrir arquivo</a>`:`<label class="vfile-add">${icon('upload')}<span>${lab}</span><input type="file" accept="application/pdf,image/*" data-vfile-input hidden></label>`}</div>`};
// Envio de arquivo (PDF ou foto) para um armazenamento privado; devolve {path,name,size,at,by} ou null.
async function uploadAdmFile(bucket,prefix,file){if(!VFILE_TYPES.includes(file.type)){toast('Envie um PDF ou uma foto.');return null}if(file.size>VFILE_MAX){toast('Arquivo muito grande (máximo 10 MB).');return null}
 const ext=file.type==='application/pdf'?'pdf':file.type.split('/')[1].replace('jpeg','jpg'),path=`${prefix}/${crypto.randomUUID()}.${ext}`;
 const {error}=await sb.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
 if(error){toast(/bucket|not found|row-level/i.test(error.message)?'Falta atualizar o banco: execute supabase/administrativo.sql.':'Não foi possível enviar o arquivo. Tente de novo.');return null}
 return {path,name:file.name.slice(0,120),size:file.size,at:new Date().toISOString(),by:me().name}}
// Apaga o arquivo antigo sem travar a tela se falhar.
function dropAdmFile(bucket,path){if(!path)return;try{Promise.resolve(sb.storage.from(bucket).remove([path])).catch(()=>{})}catch(e){}}
async function openAdmFile(bucket,path){const w=window.open('','_blank');const {data,error}=await sb.storage.from(bucket).createSignedUrl(path,300);if(error||!data?.signedUrl){w?.close();toast('Não foi possível abrir o arquivo.');return}if(w)w.location.href=data.signedUrl;else location.href=data.signedUrl}
async function uploadVoucher(input){
 const file=input.files?.[0],box=input.closest('.vfile'),form=input.closest('form');
 if(!file||!box||!form||form.dataset.voucherUploading)return;
 const label=box.querySelector('.vfile-add span'),text=label?.textContent;
 form.dataset.voucherUploading='1';
 input.disabled=true;
 if(label)label.textContent='Enviando…';
 try{
  const result=await uploadAdmFile('vouchers',`${form.dataset.partner}/${form.dataset.month}`,file);
  if(result){const field=box.dataset.field;box.outerHTML=vfileHtml(result,field);const cb=form.querySelector(`.nstep input[data-step="${field==='notaFile'?'recebida':'vouchers'}"]`);if(cb&&!cb.checked){cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}))}}
 }catch(e){toast('Não foi possível enviar o arquivo. Tente novamente.')}
 finally{
  delete form.dataset.voucherUploading;
  input.disabled=false;
  input.value='';
  if(label)label.textContent=text;
 }
}
async function accessVoucher(button,download){
 const {path,name}=button.dataset;
 if(!path){toast('O caminho do anexo não foi registrado. Anexe o arquivo novamente.');return}
 const link=button.closest('.vfile')?.querySelector('[data-vfile-ready]');
 let tab=null,url='';
 button.disabled=true;
 try{
  if(!download){try{tab=window.open('','_blank');if(tab)tab.opener=null}catch(e){}}
  const {data,error}=await sb.storage.from('vouchers').download(path);
  if(error||!data?.size){
   const missing=!error||Number(error.statusCode||error.status)===404||/not found|does not exist/i.test(error.message||'');
   toast(missing?'Anexo indisponível no armazenamento. Confira seu acesso ou anexe o arquivo novamente.':'Não foi possível carregar o anexo. Confira sua conexão e seu acesso às notas.');
   return;
  }
  const ext=path.split('.').pop()?.toLowerCase();
  const type=VFILE_TYPES.find(mime=>mime.endsWith('/'+(ext==='jpg'?'jpeg':ext)));
  const file=new Blob([data],{type:type||'application/octet-stream'});
  url=URL.createObjectURL(file);
  if(download||!type){
   const a=document.createElement('a');
   a.href=url;
   a.download=name||path.split('/').pop()||'baixa-vouchers';
   document.body.appendChild(a);
   a.click();
   a.remove();
  }else if(tab&&!tab.closed){
   tab.location.replace(url);
   tab=null;
  }else if(link){
   link.href=url;
   link.hidden=false;
   link.focus();
   toast('Toque em Abrir arquivo para visualizar.');
  }
 }catch(e){toast('Não foi possível carregar o anexo. Tente novamente.')}
 finally{
  tab?.close();
  button.disabled=false;
  if(url)setTimeout(()=>{
   URL.revokeObjectURL(url);
   if(link?.href===url){link.removeAttribute('href');link.hidden=true}
  },300000);
 }
}
// Nota fiscal do pedido: anexada na página do pedido; ao anexar, a etapa "Nota fiscal chegou" é marcada se ainda não estiver.
function orderInvoiceHtml(o){const f=o.data.invoiceFile;return `<div class="section-title"><h2>Nota fiscal</h2></div><div class="inv-card${f?' has':''}">${f?`<button type="button" class="inv-file" data-action="adm-ofile-open" data-path="${esc(f.path)}">${icon('note')}<span class="grow"><strong>${esc(f.name||'nota-fiscal.pdf')}</strong><small>Anexada por ${esc(shortName(f.by||'—'))} em ${dateBR(f.at)} · toque para abrir</small></span>${icon('download')}</button><div class="inv-actions"><label class="text-btn">${icon('upload')}Trocar arquivo<input type="file" accept="application/pdf,image/*" data-ofile-input data-id="${o.id}" hidden></label><button type="button" class="text-btn danger-text" data-action="adm-ofile-del" data-id="${o.id}">${icon('trash')}Remover</button></div>`:`<label class="inv-add">${icon('upload')}<span><strong>Anexar nota fiscal</strong><small>PDF ou foto da nota escaneada · até 10 MB</small></span><input type="file" accept="application/pdf,image/*" data-ofile-input data-id="${o.id}" hidden></label>`}</div>`}
async function attachOrderInvoice(input){const o=admById(input.dataset.id),file=input.files?.[0];if(!o||!file)return;const box=input.closest('.inv-card');box?.classList.add('busy');
 const f=await uploadAdmFile('pedidos',o.id,file);input.value='';if(!f){box?.classList.remove('busy');return}const old=o.data.invoiceFile?.path,who=me().name,at=new Date().toISOString();
 const ok=await admSave('pedido',{...o.data,invoiceFile:f,invoiceAt:o.data.invoiceAt||today(),comments:[...(o.data.comments||[]),{at,by:who,text:old?'trocou o arquivo da nota fiscal':'anexou a nota fiscal'+(o.data.invoiceAt?'':' (nota fiscal chegou)'),sys:true}]},o.id);
 if(ok){if(old)dropAdmFile('pedidos',old);render();toast('Nota fiscal anexada.')}else box?.classList.remove('busy')}
document.addEventListener('change',e=>{const c=e.target;if(c instanceof HTMLInputElement&&c.hasAttribute('data-refill-team')){const v=Number(c.dataset.due||0),i=c.form?.querySelector('[name=value]');if(i)i.value=v>0?moneyText(v):'';return}if(!(c instanceof HTMLInputElement))return;
 if(c.hasAttribute('data-vfile-input')){uploadVoucher(c);return}
 if(c.hasAttribute('data-ofile-input')){attachOrderInvoice(c);return}
 if(c.hasAttribute('data-payfile-input')){attachPayDoc(c);return}
 if(c.hasAttribute('data-att-pick')){const box=c.closest('.att'),f=c.files?.[0];if(box&&f){box.classList.add('ok');box.querySelector('[data-att-name]').textContent=f.name;box.querySelector('small').textContent=`${fileSize(f.size)} · será enviado ao salvar`}return}
 if(c.hasAttribute('data-none')){const f=c.closest('form');f.querySelector('.note-body').hidden=c.checked;const r=f.querySelector('.none-reason');if(r)r.hidden=!c.checked}
 if(c.dataset.step){const box=c.closest('.nstep'),d=box.querySelector('input[type=date]');box.classList.toggle('on',c.checked);d.hidden=!c.checked;d.value=c.checked?(d.value||today()):''}
 if(c.dataset.reveal){const el=document.getElementById(c.dataset.reveal);if(el)el.hidden=!c.checked}});
function noteDialog(partnerId,t,noteId,isNew){const p=admById(partnerId);t=t||partnerTypes(p)[0];const m=view.noteMonth||today().slice(0,7),all=notesOf(partnerId,m,t),n=isNew?null:(noteId&&admById(noteId))||all[0],pos=n?all.indexOf(n):all.length,total=Math.max(all.length,pos+1),others=all.filter(x=>x!==n),d=n?.data||{steps:{}},s=d.steps||{},log=(d.log||[]).slice().reverse();
 openModal(modalHead(esc(p?.data.name||'Nota'))+`<p class="subtitle">${monthLabel(m)} · ${t==='alimentacao'?'Alimentação PJ':'Parceiro'}${total>1?` · ${pos+1}ª nota do mês`:''}</p><form id="adm-form" data-kind="nota" data-id="${n?.id||''}" data-partner="${partnerId}" data-type="${t}" data-month="${m}" autocomplete="off">
 ${others.length?'':`<label class="none-switch"><input type="checkbox" name="noteNone" data-none ${s.recebida?.none?'checked':''}><span class="sw" aria-hidden="true"></span><span class="grow"><strong>Sem nota este mês</strong><small>O parceiro não manda nota neste mês. Sai dos pendentes e da cobrança.</small></span></label>
 <label class="field none-reason" ${s.recebida?.none?'':'hidden'}><span>Motivo <em>(opcional)</em></span><input name="voucherReason" maxlength="200" value="${esc(s.recebida?.reason||'')}" placeholder="Ex.: sem movimento no mês"></label>`}
 <div class="note-body" ${s.recebida?.none?'hidden':''}>
 <div class="nsteps">${nStep('recebida','Nota recebida',s.recebida?.date,vfileHtml(s.recebida?.file,'notaFile'))}${nStep('vouchers','Baixa nos vouchers',s.vouchers?.date,vfileHtml(s.vouchers?.file))}${nStep('zeev','Lançada no Zeev',s.zeev?.date)}</div>
 <details class="nmore"${noteProblem(n)?' open':''}><summary>Algum problema?<small>nota com problema</small></summary>
  <label class="check-row"><input type="checkbox" name="problem" data-reveal="problemBox" ${noteProblem(n)?'checked':''}><span>Nota com problema<small>Fica pendente até desmarcar.</small></span></label>
  <label class="field" id="problemBox" ${noteProblem(n)?'':'hidden'}><span>Qual o problema?</span><input name="problemText" maxlength="300" value="${esc(d.problem?.text||'')}" placeholder="Ex.: valor errado"></label>
  </details>
 <details class="nmore"${d.number||d.value||s.pagamento?.date||d.obs?' open':''}><summary>Mais detalhes<small>nº, valor, pagamento, observação</small></summary>
  <div class="field-grid"><label class="field"><span>Nº da nota</span><input name="number" maxlength="40" value="${esc(d.number||'')}"></label>${moneyInput('value',d.value,'Valor',false)}</div>
  <div class="field-grid">${dateInput('pagamento',s.pagamento?.date,'Pagamento previsto')}<label class="check-row nm-paid"><input type="checkbox" name="paid" ${s.pagamento?.done?'checked':''}><span>Pagamento efetivado</span></label></div>
  <label class="field"><span>Observação</span><textarea name="obs" rows="2" maxlength="500">${esc(d.obs||'')}</textarea></label>
 </details>
 </div>
 <p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button></form>
 ${log.length?`<div class="section-title"><h2>Histórico</h2><small>${log.length}</small></div><div class="history">${log.map(h=>`<p><span>${esc(h.text)}</span><small>${esc(h.by)} · ${dateBR(h.at)} às ${timeOf(h.at)}</small></p>`).join('')}</div>`:''}
 ${n&&(isManager()||n.created_by===authId)?`<button class="small-link danger-text" data-action="adm-note-del" data-id="${n.id}">${total>1?'Apagar esta nota':'Apagar o registro deste mês'}</button>`:''}`)}
function oPartners(){const t=view.noteType||'parceiro',m=today().slice(0,7);return `${backLabel('Notas fiscais')}`+pageHead('Administrativo','Parceiros','Cadastro dos parceiros e das empresas de alimentação PJ que mandam nota todo mês.',headBtn('adm-partner-new','Novo parceiro'))+admNotice()+`
 <div class="area-tabs" role="tablist">${NOTE_TYPES.map(([k,l])=>`<button role="tab" aria-selected="${t===k}" class="${t===k?'active':''}" data-action="adm-note-type" data-type="${k}">${l} <small>${partnersOf(k).filter(p=>partnerInMonth(p,m)).length}</small></button>`).join('')}</div>
 ${partnersOf(t).length?`<div class="item-list">${partnersOf(t).map(p=>`<div class="item-row"><strong>${esc(p.data.name)}${!partnerInMonth(p,m)?` <small class="muted">· ${p.data.inactiveFrom?'saiu da lista em '+monthLabel(p.data.inactiveFrom).toLowerCase():'a partir de '+monthLabel(partnerFrom(p)).toLowerCase()}</small>`:''}${p.data.info?`<small class="muted block">${esc(p.data.info)}</small>`:''}</strong><div class="item-actions"><button class="icon-btn" data-action="adm-partner-edit" data-id="${p.id}" aria-label="Editar ${esc(p.data.name)}">${icon('edit')}</button>${admOf('nota').some(n=>n.data.partner===p.id)?'':`<button class="icon-btn danger" data-action="adm-partner-del" data-id="${p.id}" aria-label="Excluir ${esc(p.data.name)}">${icon('trash')}</button>`}</div></div>`).join('')}</div><p class="bottom-note">Quem já tem notas registradas não é excluído: em Editar, tire da lista a partir de um mês. Os meses anteriores continuam com o histórico.</p>`:`<div class="empty">${icon('users')}Nenhum cadastrado ainda.</div>`}`}
function partnerDialog(x){const d=x?.data||{type:view.noteType||'parceiro'},m=today().slice(0,7);openModal(modalHead(x?'Editar parceiro':'Novo parceiro')+`<form id="adm-form" data-kind="parceiro" data-id="${x?.id||''}" autocomplete="off"><label class="field"><span>Nome</span><input name="name" required maxlength="100" value="${esc(d.name||'')}"></label><div class="field"><span>Tipo <em>(pode marcar os dois)</em></span><div class="who-chips">${NOTE_TYPES.map(([k,l])=>`<label class="who-chip"><input type="checkbox" name="types" value="${k}" ${(x?partnerTypes(x):[view.noteType||'parceiro']).includes(k)?'checked':''}><span>${icon('check')}${k==='parceiro'?'Parceiro':l}</span></label>`).join('')}</div></div><label class="field"><span>Contato ou observação <em>(opcional)</em></span><input name="info" maxlength="200" value="${esc(d.info||'')}"></label>
 <div class="field-grid"><label class="field"><span>Na lista a partir de</span><input name="since" type="month" required value="${esc(x?partnerFrom(x):m)}"></label><label class="field"><span>Sai da lista em <em>(opcional)</em></span><input name="inactiveFrom" type="month" value="${esc(d.inactiveFrom||'')}"></label></div><p class="micro">Ao sair da lista, o parceiro deixa de ser cobrado a partir daquele mês. Os meses anteriores ficam com o histórico.</p><p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button></form>`)}

/* ---------- Pedidos mensais ---------- */
const orders=()=>admOf('pedido').sort((a,b)=>String(b.data.month).localeCompare(a.data.month)||String(b.created_at).localeCompare(a.created_at));
const openOrders=()=>admOf('pedido').filter(o=>o.data.status==='nao_conforme'&&!o.data.resolved);
const orderChip=o=>o.data.resolved?'<span class="chip done">Resolvido</span>':o.data.status==='nao_conforme'?'<span class="chip late">Com pendência</span>':o.data.status==='conforme'?'<span class="chip done">Conforme</span>':'<span class="chip">Aguardando conferência</span>';
const orderName=o=>o.data.supplier?`${o.data.supplier}`:o.data.title||'Pedido de '+monthLabel(o.data.month).toLowerCase();
const orderSteps=o=>`<span class="step-row">${[['arrivedAt','Pedido'],['invoiceAt','Nota'],['zeevAt','Zeev']].map(([k,l])=>`<span class="step-pill${o.data[k]?' ok':''}">${o.data[k]?icon('check'):''}${l}${o.data[k]?' '+shortDate(o.data[k]):''}</span>`).join('')}</span>`;
// Pedidos entram no mês em que chegaram (ou no mês do pedido, enquanto não chegam).
const orderMonth=o=>String(o.data.arrivedAt||'').slice(0,7)||o.data.month;
function oOrders(){const m=view.orderMonth||today().slice(0,7),list=orders().filter(o=>orderMonth(o)===m),arrived=list.filter(o=>o.data.arrivedAt),c=f=>arrived.filter(f).length,nc=arrived.filter(o=>o.data.status==='nao_conforme');
 return (isManager()?sectorTabs('adm'):'')+pageHead('Administrativo','Pedidos','Pedido mensal ao setor de compras: quando chegaram o pedido e a nota, o lançamento no Zeev, o pagamento programado e a conferência.',headBtn('adm-order-new','Registrar pedido'))+admNotice()+`
 ${monthNav(m,'adm-order-month')}
 <div class="order-sum"><div><small>Chegaram no mês</small><b>${arrived.length}</b>${list.length>arrived.length?`<span>${plural(list.length-arrived.length,'ainda não chegou','ainda não chegaram')}</span>`:''}</div><div><small>Conformes</small><b class="ok-text">${c(o=>o.data.status==='conforme')}</b></div><div><small>Não conformes</small><b class="${nc.some(o=>!o.data.resolved)?'late-text':''}">${nc.length}</b><span>${nc.filter(o=>o.data.resolved).length} resolvidos · ${nc.filter(o=>!o.data.resolved).length} em aberto</span></div><div><small>Nota recebida</small><b>${c(o=>o.data.invoiceAt)}/${arrived.length}</b></div><div><small>Lançados no Zeev</small><b>${c(o=>o.data.zeevAt)}/${arrived.length}</b></div></div>
 ${list.length?`<div class="adm-list">${list.map(o=>`<button class="note-row" data-action="o-order" data-id="${o.id}"><span class="grow"><strong>${esc(orderName(o))}</strong>${orderSteps(o)}<small>${orderChip(o)}${o.data.invoiceFile?' · NF anexada':''}${(o.data.comments||[]).filter(x=>!x.sys).length?` · ${plural(o.data.comments.filter(x=>!x.sys).length,'comentário','comentários')}`:''}</small></span>${icon('chevron','chevron')}</button>`).join('')}</div>`:`<div class="empty">${icon('truck')}Nenhum pedido em ${monthLabel(m).toLowerCase()}. Quando o pedido chegar, toque em “Registrar pedido”.</div>`}`}
// Registro do pedido: só o que se sabe na chegada. Nota (se não veio junto), Zeev e pagamento entram depois, na tela do pedido.
function orderDialog(o){const d=o?.data||{month:today().slice(0,7),arrivedAt:today(),status:''},withInv=o?(d.invoiceAt&&d.invoiceAt===d.arrivedAt?'sim':d.invoiceWith||'nao'):'sim';openModal(modalHead(o?'Editar pedido':'Registrar pedido')+`<form id="adm-form" data-kind="pedido" data-id="${o?.id||''}" autocomplete="off">
 <label class="field"><span>Fornecedor (quem entregou)</span><input name="supplier" required maxlength="100" value="${esc(d.supplier||d.title||'')}" placeholder="Nome do fornecedor"></label>
 <div class="field-grid"><label class="field"><span>Mês do pedido</span><input name="month" type="month" required value="${esc(d.month)}"></label>${dateInput('arrivedAt',d.arrivedAt,'Pedido chegou em',true)}</div>
 <div class="field"><span>A nota fiscal chegou junto?</span><div class="role-pick"><label class="radio-card"><input type="radio" name="invoiceWith" value="sim" ${withInv==='sim'?'checked':''}><span><strong>Sim</strong><small>Fica registrada na data de chegada</small></span></label><label class="radio-card"><input type="radio" name="invoiceWith" value="nao" ${withInv!=='sim'?'checked':''}><span><strong>Não</strong><small>Registrar depois, quando chegar</small></span></label></div></div>
 <div class="field"><span>Conferência</span><div class="role-pick"><label class="radio-card"><input type="radio" name="status" value="conforme" required ${d.status==='conforme'?'checked':''}><span><strong>Tudo conforme</strong><small>Chegou certo</small></span></label><label class="radio-card"><input type="radio" name="status" value="nao_conforme" ${d.status==='nao_conforme'?'checked':''}><span><strong>Não conforme</strong><small>Faltou ou veio errado</small></span></label></div></div>
 <label class="field"><span>O que faltou ou veio errado <em>(obrigatório se não conforme)</em></span><textarea name="issues" rows="3" maxlength="1500" placeholder="Descreva o que faltou ou veio errado">${esc(d.issues||'')}</textarea></label>
 <p class="form-error" role="alert"></p><button class="button" type="submit">${o?'Salvar':'Registrar pedido'}</button></form>`)}
const lowerFirst=t=>t.charAt(0).toLowerCase()+t.slice(1);
// Lançar no Zeev já programa o pagamento: uma etapa só, com as duas datas.
const ORDER_STEPS=[['invoiceAt','Nota fiscal chegou','receipt'],['zeevAt','Lançado no Zeev','check']];
function orderStepDialog(o,k){const st=ORDER_STEPS.find(x=>x[0]===k);openModal(modalHead(st[1])+`<p class="subtitle">${esc(orderName(o))} · ${monthLabel(o.data.month)}</p><form id="adm-form" data-kind="pedido-etapa" data-id="${o.id}" data-step="${k}">${k==='zeevAt'?`<div class="field-grid">${dateInput('date',o.data.zeevAt||today(),'Lançado em',true)}${dateInput('pay',o.data.payAt||'','Pagamento programado para',true)}</div>`:dateInput('date',o.data[k]||today(),'Data',true)}<p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button>${o.data[k]?`<button type="button" class="small-link danger-text" data-action="adm-order-step-clear" data-id="${o.id}" data-step="${k}">Apagar esta data</button>`:''}</form>`)}
function oOrder(){const o=admById(view.order);if(!o)return backLabel('Pedidos')+'<p>Pedido não encontrado.</p>';const d=o.data,c=d.comments||[];
 return `${backLabel('Pedidos')}`+pageHead(`Pedido de ${monthLabel(d.month).toLowerCase()}`,esc(orderName(o)),'',`<div class="head-actions"><button class="text-btn" data-action="adm-order-edit" data-id="${o.id}">${icon('edit')}Editar</button><button class="text-btn danger-text" data-action="adm-order-del" data-id="${o.id}">${icon('trash')}Excluir</button></div>`)+`
 <div class="detail-panel ready order-panel${d.resolved?' resolved':''}"><div class="chip-row">${orderChip(o)}${d.resolved?`<span class="micro">por ${esc(d.resolvedBy||'—')} em ${dateBR(d.resolvedAt)}</span>`:''}</div>
 <div class="order-flow"><div class="of-step done"><span>${icon('truck')}</span><div><small>Pedido chegou</small><b>${dateBR(d.arrivedAt)||'—'}</b></div></div>${ORDER_STEPS.map(([k,l,ic])=>d[k]?`<button class="of-step done" data-action="adm-order-step" data-id="${o.id}" data-step="${k}"><span>${icon(ic)}</span><div><small>${l}</small><b>${dateBR(d[k])}</b>${k==='zeevAt'&&d.payAt?`<small class="of-sub">Pagamento ${dateBR(d.payAt)}</small>`:''}</div>${icon('edit','of-edit')}</button>`:`<button class="of-step todo" data-action="adm-order-step" data-id="${o.id}" data-step="${k}"><span>${icon(ic)}</span><div><small>${l}</small><b>Registrar</b></div>${icon('plus','of-edit')}</button>`).join('')}</div>
 ${d.issues?(d.resolved?`<p class="count-note done-note">${icon('check')}<span><b>Pendência resolvida.</b> Era: ${esc(d.issues)}</span></p>`:`<p class="count-note warn">${icon('info')}<span><b>Pendência em aberto:</b> ${esc(d.issues)}</span></p>`):''}${stampLine(o)}</div>
 ${d.status==='nao_conforme'?`<button class="button ${d.resolved?'outline':''}" data-action="adm-order-resolve" data-id="${o.id}">${icon(d.resolved?'history':'check')}${d.resolved?'Reabrir pendência':'Marcar como resolvido'}</button>`:''}
 ${orderInvoiceHtml(o)}
 <div class="section-title"><h2>Comentários</h2><small>${c.length}</small></div>
 ${c.length?`<div class="thread">${c.map(x=>x.sys?`<div class="thread-sys">${icon(x.resolved?'check':'history')}<span><b>${esc(shortName(x.by))}</b> ${esc(x.text)}</span><small>${dateBR(x.at)} às ${timeOf(x.at)}</small></div>`:`<div class="thread-item${x.resolved?' resolved':''}"><span class="pick-avatar sm">${esc(initials(x.by||'?'))}</span><div><p><strong>${esc(x.by)}</strong><small>${dateBR(x.at)} às ${timeOf(x.at)}</small>${x.resolved?'<span class="chip done">Resolveu</span>':''}</p><p>${esc(x.text)}</p></div></div>`).join('')}</div>`:'<p class="micro">Nenhum comentário ainda. Registre o andamento: o que faltou, o que foi cobrado, o que chegou depois.</p>'}
 ${d.resolved?`<p class="micro">Pedido fechado${d.resolvedBy?` por ${esc(d.resolvedBy)}`:''}${d.resolvedAt?` em ${dateBR(d.resolvedAt)}`:''}.</p>`:''}
 <form id="adm-form" data-kind="pedido-comentario" data-id="${o.id}" class="comment-form"><textarea name="text" rows="2" maxlength="1000" required placeholder="${d.resolved?'Comentar (o pedido está fechado)':'Ex.: copo chegou, mas a OC estava errada; corrigindo com compras'}"></textarea>${d.resolved?'':`<label class="check-row"><input type="checkbox" name="resolve"><span>Resolvido: fechar o pedido com este comentário</span></label>`}<button class="button compact" type="submit">${icon('plus')}Comentar</button></form>`}

/* ---------- Caixas ---------- */
// Caixa aberto na tela: o escolhido ou o primeiro que a pessoa enxerga (desativado só aparece para a gestão).
const currentCash=()=>{const list=cashes().filter(c=>c.data.active!==false||isManager());return list.find(c=>c.id===view.cash)||list[0]};
const cashes=()=>admOf('caixa').sort((a,b)=>String(a.data.name).localeCompare(b.data.name,'pt-BR'));
// Situação do pagamento: pendente de lançamento → lançado no sistema → pago.
// Duas marcações independentes: Lançado (a equipe lançou no sistema de prestação de contas)
// e Pago (a gestão fez a transferência). Registros antigos com "status" continuam valendo.
const payLaunched=p=>p.data.launched||(p.data.launched===undefined&&['lancado','pago'].includes(p.data.status)?{}:null);
const payPaid=p=>p.data.paid||(p.data.paid===undefined&&p.data.status==='pago'?{}:null);
const markInfo=x=>x?.date?` em ${dateBR(x.date)}${x.by?' por '+shortName(x.by):''}`:'';
const payBadges=p=>{const l=payLaunched(p),pd=payPaid(p);return `<b class="${l?'ok-text':'warn-text'}">${l?'Lançado':'Não lançado'}</b> · <b class="${pd?'ok-text':'warn-text'}">${pd?'Pago':'Aguardando pagamento'}</b>`};
// Cada pagamento tem um anexo: a nota fiscal ou o recibo assinado (qualquer um dos dois). Não trava nenhuma marcação.
const PAY_DOC='nota ou recibo';
const payNoDoc=()=>admOf('pagamento').filter(p=>!p.data.cancelled&&!p.data.docFile);
const fileSize=n=>n>=1048576?(n/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(n/1024))+' KB';
function payDocHtml(p){const f=p.data.docFile;return f?`<div class="att ok"><button type="button" class="att-open" data-action="adm-pfile-open" data-path="${esc(f.path)}"><span class="att-ic">${icon('note')}</span><span class="grow"><strong>${esc(f.name||'anexo')}</strong><small>Nota ou recibo · ${esc(shortName(f.by||'—'))}, ${dateBR(f.at)}${f.size?' · '+fileSize(f.size):''}</small></span></button><label class="att-swap">Trocar<input type="file" accept="application/pdf,image/*" data-payfile-input data-id="${p.id}" hidden></label></div>`
 :`<label class="att miss"><span class="att-ic">${icon('upload')}</span><span class="grow"><strong>Anexar nota ou recibo</strong><small>PDF ou foto</small></span><input type="file" accept="application/pdf,image/*" data-payfile-input data-id="${p.id}" hidden></label>`}
async function attachPayDoc(input){const p=admById(input.dataset.id),file=input.files?.[0];if(!p||!file)return;const box=input.closest('.att');box?.classList.add('busy');
 const f=await uploadAdmFile('caixas',`${p.data.caixa}/${p.id}`,file);input.value='';if(!f){box?.classList.remove('busy');return}const old=p.data.docFile?.path;
 const ok=await admSave('pagamento',withLog(p.data,{...p.data,docFile:f},`${old?'Trocou':'Anexou'} a nota/recibo (${f.name})`),p.id);if(ok){if(old)dropAdmFile('caixas',old);render();toast('Anexo salvo.')}else box?.classList.remove('busy')}
// O mês do pagamento é o da data do pagamento (mudar a data para dezembro leva o pagamento para dezembro).
const payMonth=p=>/^\d{4}-\d{2}/.test(p.data.date||'')?p.data.date.slice(0,7):p.data.month;
const unpaidPays=()=>admOf('pagamento').filter(p=>!p.data.cancelled&&!payPaid(p));
const paysOf=(caixa,m,all)=>admOf('pagamento').filter(p=>p.data.caixa===caixa&&payMonth(p)===m&&(all||!p.data.cancelled)).sort((a,b)=>String(b.data.date).localeCompare(a.data.date)||String(b.created_at).localeCompare(a.created_at));
// Caixa de valor fixo: a sobra de um mês passa para o seguinte e a gestão repõe a diferença (reposição) durante o mês.
// Saldo do mês = saldo anterior + reposições − pagamentos. No primeiro mês do caixa, o saldo anterior é o valor fixo.
const r2=v=>Math.round(v*100)/100,sumV=xs=>r2(xs.reduce((a,x)=>a+Number(x.data.value||0),0));
const refillMonth=r=>String(r.data.date||'').slice(0,7);
const refillsOf=(caixa,m)=>admOf('reposicao').filter(r=>r.data.caixa===caixa&&!r.data.cancelled&&refillMonth(r)===m).sort((a,b)=>String(a.data.date).localeCompare(String(b.data.date)));
function cashFirstMonth(c){const ms=[spDay(c.created_at).slice(0,7),...admOf('pagamento').filter(p=>p.data.caixa===c.id&&!p.data.cancelled).map(payMonth),...admOf('reposicao').filter(r=>r.data.caixa===c.id&&!r.data.cancelled).map(refillMonth)].filter(x=>/^\d{4}-\d{2}$/.test(x||''));return c.data.since||ms.sort()[0]||today().slice(0,7)}
function cashSummary(c,m){const teams=c.data.teams||[],first=cashFirstMonth(c),one=teams.length===1,inTeam=(x,t)=>one||x.data.team===t.id;
 const start=Object.fromEntries(teams.map(t=>[t.id,Number(t.opening??t.amount??0)]));
 if(m>first){let k=first,guard=0;while(k<m&&guard++<240){const ps=paysOf(c.id,k),rs=refillsOf(c.id,k);for(const t of teams)start[t.id]=r2(start[t.id]+sumV(rs.filter(x=>inTeam(x,t)))-sumV(ps.filter(x=>inTeam(x,t))));k=shiftMonth(k,1)}}
 const ps=paysOf(c.id,m),rs=refillsOf(c.id,m);
 const tt=teams.map(t=>{const st=start[t.id],rep=sumV(rs.filter(x=>inTeam(x,t))),sp=sumV(ps.filter(x=>inTeam(x,t)));return {...t,start:st,refill:rep,spent:sp,available:r2(st+rep),left:r2(st+rep-sp),due:Math.max(0,r2(Number(t.amount||0)-st-rep))}});
 const tot=k=>r2(tt.reduce((a,t)=>a+t[k],0));
 return {budget:tot('available'),start:tot('start'),refill:tot('refill'),spent:tot('spent'),left:tot('left'),due:tot('due'),fixed:r2(teams.reduce((a,t)=>a+Number(t.amount||0),0)),teams:tt,ps,rs}}
// Aviso da reposição do mês (quanto falta para voltar ao valor fixo) e a lista das reposições já registradas.
function refillCallout(c,s,m){const rows=s.rs.map(r=>{const t=(c.data.teams||[]).find(x=>x.id===r.data.team);return `<div class="refill-row">${icon('wallet')}<span class="grow"><b>${brl(r.data.value)}</b> reposto em ${dateBR(r.data.date)}${(c.data.teams||[]).length>1&&t?` · ${esc(t.name)}`:''}<small>por ${esc(shortName(r.created_by_name||''))}${r.data.note?' · '+esc(r.data.note):''}</small></span>${isManager()?`<button class="link-btn" data-action="adm-refill-del" data-id="${r.id}">desfazer</button>`:''}</div>`}).join('');
 const due=s.due>0?`<div class="refill-due"><div class="rd-top">${icon('info')}<span><b>Falta repor ${brl(s.due)}</b><small>para o caixa voltar a ${brl(s.fixed)} (saldo anterior ${brl(s.start)}${s.refill?` + reposto ${brl(s.refill)}`:''})</small></span></div>${isManager()?`<button class="button compact" data-action="adm-refill-new">${icon('plus')}Registrar reposição</button>`:''}</div>`:'';
 return due||rows?`<div class="refills">${due}${rows}</div>`:''}
function refillDialog(c){const m=view.cashMonth||today().slice(0,7),s=cashSummary(c,m),teams=c.data.teams||[],first=s.teams.find(t=>t.due>0)||s.teams[0];
 openModal(modalHead('Registrar reposição')+`<p class="subtitle">${esc(c.data.name)} · ${monthLabel(m)}${teams.length>1?` · falta repor ${brl(s.due)} no total`:''}</p><form id="adm-form" data-kind="reposicao" data-caixa="${c.id}" autocomplete="off">
 ${teams.length>1?`<div class="field"><span>Qual equipe?</span><div class="refill-teams">${s.teams.map(t=>{const fx=Number(t.amount||0),pc=fx>0?Math.max(0,Math.min(100,Math.round(t.available/fx*100))):0;return `<label class="rt-card${t.due>0?'':' full'}"><input type="radio" name="team" value="${t.id}" data-refill-team data-due="${t.due}" ${t.id===first?.id?'checked':''} required><span class="rt-body"><span class="rt-top"><strong>${esc(t.name)}</strong>${t.due>0?`<span class="rt-due">falta ${brl(t.due)}</span>`:`<span class="rt-ok">${icon('check')}completo</span>`}</span><span class="rt-bar"><i style="width:${pc}%"></i></span><small>saldo ${brl(t.available)} de ${brl(fx)}</small></span></label>`}).join('')}</div></div>`:`<input type="hidden" name="team" value="${teams[0]?.id||''}"><div class="refill-one"><span>Saldo atual <b>${brl(s.teams[0]?.available||0)}</b> de ${brl(s.fixed)}</span><span class="rt-bar"><i style="width:${s.fixed>0?Math.max(0,Math.min(100,Math.round((s.teams[0]?.available||0)/s.fixed*100))):0}%"></i></span></div>`}
 <div class="field-grid">${moneyInput('value',first?.due||'','Valor depositado')}${dateInput('date',today().slice(0,7)===m?today():`${m}-01`,'Data do depósito',true)}</div>
 <label class="field"><span>Observação <em>(opcional)</em></span><input name="note" maxlength="200" placeholder="Ex.: transferência do dia 05"></label>
 <p class="micro">O valor sugerido completa o valor fixo da equipe. Ajuste se o depósito foi outro valor.</p><p class="form-error" role="alert"></p><button class="button" type="submit">Salvar reposição</button></form>`)}
function oCash(){const list=cashes().filter(c=>c.data.active!==false||isManager()),m=view.cashMonth||today().slice(0,7);
 if(!list.length)return (isManager()?sectorTabs('adm'):'')+pageHead('Administrativo','Caixas','Prestação de contas dos caixas, com saldo por equipe e recibo para assinar.')+admNotice()+(isManager()?`<div class="empty">${icon('wallet')}Nenhum caixa configurado ainda.<br>Crie um caixa com as equipes (ou uma só) e o valor que cada uma recebe por mês.</div><button class="button" data-action="adm-cash-new">${icon('plus')}Criar caixa</button>`:`<div class="empty">${icon('wallet')}A gestão ainda não configurou os caixas.</div>`);
 const c=list.find(x=>x.id===view.cash)||list[0],s=cashSummary(c,m),teams=s.teams,multi=teams.length>1,pc=s.budget>0?Math.min(100,Math.round(s.spent/s.budget*100)):0,tf=multi&&teams.some(t=>t.id===view.cashTeam)?view.cashTeam:'',shown=tf?s.ps.filter(p=>p.data.team===tf):s.ps,tSel=teams.find(t=>t.id===tf);
 return (isManager()?sectorTabs('adm'):'')+pageHead('Administrativo','Caixas','Lance cada pagamento, imprima o recibo para assinar e acompanhe o saldo do mês.',`<div class="head-actions">${isManager()?`<button class="text-btn" data-action="o-cash-config">${icon('settings')}Configurar</button><button class="text-btn" data-action="adm-refill-new">${icon('wallet')}Registrar reposição</button>`:''}${headBtn('adm-pay-new','Lançar pagamento')}</div>`)+admNotice()+`
 ${list.length>1?`<div class="area-tabs" role="tablist">${list.map(x=>`<button role="tab" aria-selected="${x.id===c.id}" class="${x.id===c.id?'active':''}" data-action="adm-cash-tab" data-id="${x.id}">${esc(x.data.name)}</button>`).join('')}</div>`:''}
 ${monthNav(m,'adm-cash-month')}
 <div class="cash-sum cash-sum4"><div><small>Saldo anterior</small><strong>${brl(s.start)}</strong></div><div><small>Reposto no mês</small><strong>${brl(s.refill)}</strong></div><div><small>Usado</small><strong>${brl(s.spent)}</strong></div><div class="${s.left<0?'neg':''}"><small>Saldo</small><strong>${brl(s.left)}</strong></div><span class="dash-bar"><i style="width:${pc}%"></i></span></div>
 ${refillCallout(c,s,m)}
 ${multi?`<div class="team-grid">${teams.map(t=>{const fx=Number(t.amount||0),p=fx>0?Math.max(0,Math.min(100,Math.round(t.left/fx*100))):0;return `<button class="team-card tc2${t.left<0?' neg':''}${tf===t.id?' on':''}" data-action="adm-cash-team" data-id="${t.id}" aria-pressed="${tf===t.id}"><span class="tc-top"><strong>${esc(t.name)}</strong>${t.due>0?`<span class="rt-due">repor ${brl(t.due)}</span>`:`<span class="rt-ok">${icon('check')}completo</span>`}</span><span class="team-left">${brl(t.left)}</span><span class="rt-bar${t.due>0?' low':''}"><i style="width:${p}%"></i></span><small>de ${brl(fx)} · usado ${brl(t.spent)}</small></button>`}).join('')}</div>
 <div class="team-filter" role="group" aria-label="Filtrar por equipe"><button class="${!tf?'on':''}" data-action="adm-cash-team" data-id="" aria-pressed="${!tf}">Todas</button>${teams.map(t=>`<button class="${tf===t.id?'on':''}" data-action="adm-cash-team" data-id="${t.id}" aria-pressed="${tf===t.id}">${esc(t.name)}</button>`).join('')}</div>`:''}
 <div class="section-title"><h2>Pagamentos${tSel?' · '+esc(tSel.name):''}</h2><button class="text-btn" data-action="adm-cash-report">${icon('download')}Baixar relatório</button></div>${tSel?`<p class="micro">${esc(tSel.name)}: ${plural(shown.length,'pagamento','pagamentos')} · saldo anterior ${brl(tSel.start)} · reposto ${brl(tSel.refill)} · usado ${brl(tSel.spent)} · saldo ${brl(tSel.left)}</p>`:''}${(()=>{const cx=paysOf(c.id,m,true).filter(p=>p.data.cancelled);return cx.length?`<p class="micro">${plural(cx.length,'pagamento cancelado','pagamentos cancelados')} no mês: ${cx.map(p=>`${esc(p.data.recipient)} (${brl(p.data.value)}) por ${esc(shortName(p.data.cancelled.by))} <button class="text-btn" data-action="adm-history" data-id="${p.id}">ver</button>`).join(' · ')}</p>`:''})()}
 ${shown.length?`<div class="adm-list">${shown.map(p=>{const d=p.data,team=teams.find(t=>t.id===d.team);return `<article class="pay-row"><div class="pay-main"><strong>${esc(d.recipient)}</strong><span class="pay-value">${brl(d.value)}</span></div><p>${esc(d.action||'')}</p>${d.obs?`<p class="pay-obs">${icon('note')}${esc(d.obs)}</p>`:''}<small>${dateBR(d.date)}${multi&&team?` · ${esc(team.name)}`:''} · ${payBadges(p)} · por ${esc(shortName(p.created_by_name))}</small>${payDocHtml(p)}<div class="assign-actions"><button class="text-btn" data-action="adm-pay-receipt" data-id="${p.id}">${icon('printer')}Recibo</button>${payLaunched(p)?'':`<button class="text-btn" data-action="adm-pay-launch" data-id="${p.id}">${icon('check')}Marcar como lançado</button>`}${!payPaid(p)?`<button class="text-btn" data-action="adm-pay-paid" data-id="${p.id}">${icon('wallet')}Marcar como pago</button>`:''}<details class="more"><summary>Mais</summary><div class="more-menu"><button class="text-btn" data-action="adm-pay-edit" data-id="${p.id}">${icon('edit')}Editar</button><button class="text-btn" data-action="adm-history" data-id="${p.id}">${icon('history')}Histórico</button><button class="text-btn danger-text" data-action="adm-pay-del" data-id="${p.id}">${icon('close')}Cancelar pagamento</button></div></details></div></article>`}).join('')}</div>`:`<div class="empty">${icon('receipt')}Nenhum pagamento${tSel?' para '+esc(tSel.name):''} em ${monthLabel(m).toLowerCase()}.</div>`}
 <button class="button outline" data-action="adm-cash-export">${icon('download')}Exportar o mês (planilha)</button>`}
function payDialog(p){const c=(p&&admById(p.data.caixa))||currentCash();if(!c)return;const m=(p&&payMonth(p))||view.cashMonth||today().slice(0,7),d=p?.data||{date:today().slice(0,7)===m?today():`${m}-01`,status:'pendente'},teams=c.data.teams||[],s=cashSummary(c,m);
 openModal(modalHead(p?'Editar pagamento':'Lançar pagamento')+`<p class="subtitle">${esc(c.data.name)} · ${monthLabel(m)} · saldo ${brl(s.left)}</p><form id="adm-form" data-kind="pagamento" data-id="${p?.id||''}" data-caixa="${c.id}" data-month="${m}" autocomplete="off">
 ${teams.length>1?`<label class="field"><span>Equipe</span><select name="team" required><option value="">Escolha a equipe</option>${teams.map(t=>{const x=s.teams.find(y=>y.id===t.id);return `<option value="${t.id}" ${d.team===t.id?'selected':''}>${esc(t.name)} · saldo ${brl(x?.left)}</option>`}).join('')}</select></label>`:`<input type="hidden" name="team" value="${teams[0]?.id||''}">`}
 <div class="field-grid"><label class="field"><span>Quem recebeu</span><input name="recipient" required maxlength="100" value="${esc(d.recipient||'')}" placeholder="Nome completo ou empresa"></label><label class="field"><span>CPF/CNPJ de quem recebe <em>(sai no recibo)</em></span><input name="recipientDoc" data-doc inputmode="numeric" maxlength="18" value="${esc(d.recipientDoc||'')}" placeholder="000.000.000-00"></label></div>
 <div class="field-grid">${moneyInput('value',d.value,'Valor')}${dateInput('date',d.date,'Data do pagamento',true)}</div>
 <label class="field"><span>Referente a</span><input name="action" required maxlength="200" value="${esc(d.action||'')}" placeholder="Ex.: SPIFF ação maior número de casais"></label>
 <label class="field"><span>Observação <em>(opcional, não sai no recibo nem no relatório)</em></span><textarea name="obs" rows="2" maxlength="500">${esc(d.obs||'')}</textarea></label>
 <div class="field"><span>Nota ou recibo</span><label class="att pick${p?.data.docFile?' ok':''}"><span class="att-ic">${icon(p?.data.docFile?'note':'upload')}</span><span class="grow"><strong data-att-name>${p?.data.docFile?esc(p.data.docFile.name||'anexo'):'Escolher arquivo'}</strong><small>${p?.data.docFile?'Já anexado · escolha outro só para trocar':'PDF ou foto'}</small></span><input type="file" name="docUpload" accept="application/pdf,image/*" data-att-pick hidden></label></div>
 <div class="field"><span>Situação</span><label class="check-row"><input type="checkbox" name="launched" ${p&&payLaunched(p)?'checked':''}><span>Lançado no sistema de prestação de contas<small>${p&&payLaunched(p)?'Marcado'+esc(markInfo(payLaunched(p))):'Marque quando lançar.'}</small></span></label>
 <label class="check-row"><input type="checkbox" name="paid" ${p&&payPaid(p)?'checked':''}><span>Pago (transferência feita)<small>${p&&payPaid(p)?'Marcado'+esc(markInfo(payPaid(p))):'Marque depois que a transferência for confirmada.'}</small></span></label></div>
 <p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button></form>`)}
// Recibo único por pagamento, no modelo da sala (Recibo de Pagamento SPIFF).
// CNPJ antigo digitado errado no modelo é corrigido na hora de imprimir.
const fixDoc=v=>v==='40.831.644/00017-03'?'40.831.644/0017-03':v;
// Dados do recibo vêm do caixa (configurados pela gestão). Sem padrão: campo vazio sai como linha para preencher.
const RECEIPT_DEFAULTS={payer:'',payerDoc:'',city:''};
function receiptHtml(p){const c=admById(p.data.caixa),cd={...RECEIPT_DEFAULTS,...Object.fromEntries(Object.entries(c?.data||{}).filter(([k,v])=>['payer','payerDoc','city'].includes(k)&&v))},d=p.data,v=brl(d.value).replace(/\s/g,''),[y,m,dd]=String(d.date||today()).split('-'),mes=new Date(Number(y),Number(m)-1,1).toLocaleDateString('pt-BR',{month:'long'}),logo=RECEIPT_LOGO;
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Recibo de Pagamento — ${esc(d.recipient)}</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1d1d1f;margin:0;padding:18px;background:#fff}
 .rec{border:1px solid #9aa3ad;padding:26px 30px 34px;max-width:760px;margin:0 auto}.top{display:grid;grid-template-columns:150px 1fr 150px;align-items:center;gap:12px}.top img{width:130px}.top h1{font-weight:400;font-size:24px;text-align:center;margin:0;line-height:1.2}.valor{border:1px solid #1d1d1f;padding:5px 10px;font-weight:700;font-size:14px;text-align:center;justify-self:end;min-width:120px}
 p{font-size:13.5px;line-height:1.55;margin:22px 0 0;text-align:justify}.pago{margin-top:18px}.data{text-align:right;margin-top:16px;color:#333}.sign{margin:54px auto 0;width:60%;border-top:1px solid #1d1d1f;text-align:center;padding-top:6px;font-size:12.5px}.no-print{text-align:center;margin-top:24px}.no-print button{font:600 14px Arial;padding:10px 18px;border:0;border-radius:8px;background:#0b306b;color:#fff;cursor:pointer}@media print{.no-print{display:none}body{padding:0}}</style></head><body>
 <div class="rec"><div class="top"><img src="${logo}" alt="GAV Hotéis e Resorts"><h1>Recibo de<br>Pagamento</h1><div class="valor">${v}</div></div>
 <p>Recebi(emos) de <b>${cd.payer?esc(cd.payer):'______________________________'}</b> - CPF/CNPJ nº <b>${cd.payerDoc?esc(docMask(fixDoc(cd.payerDoc))):'____________________'}</b>, a importância de <b>${v}</b> referente a <b>${esc(String(d.action||'').toUpperCase())}</b>. Para maior clareza firmo(amos) o presente recibo para que produza os seus efeitos, dando plena, rasa e irrevogável quitação, pelo valor recebido.</p>
 <p class="pago">Pagamento recebido <b>${esc(String(d.recipient||'').toUpperCase())}</b>${d.recipientDoc?` - CPF/CNPJ: ${esc(docMask(d.recipientDoc))}`:''}</p>
 <p class="data">${cd.city?esc(cd.city):'_______________'}, ${Number(dd)} de ${mes} de ${y}</p>
 <div class="sign">${esc(d.recipient||'')}</div></div>
 <div class="no-print"><button type="button">Imprimir</button></div></body></html>`}
// Janela de impressão: o botão e a impressão automática são ligados daqui (a janela não roda script próprio).
function printWin(w){try{w.document.querySelector('.no-print button')?.addEventListener('click',()=>w.print());setTimeout(()=>{try{w.focus();w.print()}catch(e){}},400)}catch(e){}}
function printReceipt(p){const w=window.open('','_blank');if(!w){toast('Libere as janelas do navegador para imprimir o recibo.');return}w.document.write(receiptHtml(p));w.document.close();printWin(w);const c=admById(p.data.caixa);if(!c?.data.payer||!c?.data.payerDoc||!c?.data.city)toast('O recibo saiu com campos em branco: configure quem paga, o CPF/CNPJ e a cidade em Caixas → Configurar.')}
// Relatório do caixa (ou de uma equipe) no mês, com a logo, pronto para imprimir ou salvar em PDF.
function printCashReport(){const c=currentCash();if(!c)return;const m=view.cashMonth||today().slice(0,7),s=cashSummary(c,m),multi=s.teams.length>1,tf=multi&&s.teams.some(t=>t.id===view.cashTeam)?view.cashTeam:'',teams=tf?s.teams.filter(t=>t.id===tf):s.teams,w=window.open('','_blank');if(!w){toast('Libere as janelas do navegador para baixar o relatório.');return}
 const row=p=>`<tr><td>${dateBR(p.data.date)}</td><td><b>${esc(p.data.recipient)}</b>${p.data.recipientDoc?`<br><small>${esc(docMask(p.data.recipientDoc))}</small>`:''}</td><td>${esc(p.data.action||'')}</td><td>${payLaunched(p)?(payLaunched(p).date?dateBR(payLaunched(p).date):'Sim'):'—'}</td><td>${payPaid(p)?(payPaid(p).date?dateBR(payPaid(p).date):'Sim'):'—'}</td><td>${esc(shortName(p.created_by_name||''))}</td><td class="r">${brl(p.data.value)}</td></tr>`;
 const block=t=>{const ps=s.ps.filter(p=>!multi||p.data.team===t.id).slice().reverse();return `<section>${multi?`<h2>${esc(t.name)}</h2>`:''}<div class="sum"><div><small>Saldo anterior</small><b>${brl(t.start)}</b></div><div><small>Reposto no mês</small><b>${brl(t.refill)}</b></div><div><small>Usado</small><b>${brl(t.spent)}</b></div><div><small>Saldo</small><b class="${t.left<0?'neg':''}">${brl(t.left)}</b></div></div>${(()=>{const rs=s.rs.filter(r=>!multi||r.data.team===t.id);return rs.length?`<p class="refills-line">Reposições: ${rs.map(r=>`${brl(r.data.value)} em ${dateBR(r.data.date)}`).join(' · ')}</p>`:''})()}${ps.length?`<table><thead><tr><th>Data</th><th>Quem recebeu</th><th>Referente a</th><th>Lançado no sistema</th><th>Pago</th><th>Registrado por</th><th class="r">Valor</th></tr></thead><tbody>${ps.map(row).join('')}</tbody><tfoot><tr><td colspan="6">Total</td><td class="r">${brl(t.spent)}</td></tr></tfoot></table>`:'<p class="none">Nenhum lançamento no mês.</p>'}</section>`};
 const title=`${c.data.name}${tf?' · '+teams[0].name:''}`;
 w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório — ${esc(title)} — ${monthLabel(m)}</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1d2433;margin:0;padding:20px;max-width:900px;margin:0 auto}
 header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0b306b;padding-bottom:14px;margin-bottom:18px}header img{width:120px}header .t{text-align:right}header h1{margin:0;font-size:20px;color:#0b306b}header p{margin:4px 0 0;font-size:13px;color:#5b6676}
 h2{font-size:16px;color:#0b306b;margin:22px 0 8px;border-left:4px solid #b08a57;padding-left:8px}
 .sum{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px}.sum div{border:1px solid #dde2e8;border-radius:8px;padding:8px 10px}.sum small{display:block;font-size:11px;color:#5b6676}.sum b{font-size:16px}.sum .neg{color:#b3261e}
 table{width:100%;border-collapse:collapse;font-size:12px}th{background:#f1f4f8;color:#0b306b;text-align:left;padding:7px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.3px}td{padding:7px 8px;border-top:1px solid #e6e9ee;vertical-align:top}td small{color:#5b6676}.r{text-align:right;white-space:nowrap}tfoot td{font-weight:700;border-top:2px solid #0b306b}
 .none{color:#5b6676;font-size:13px}.total{margin-top:18px;padding:10px 12px;background:#f1f4f8;border-radius:8px;font-size:14px;display:flex;justify-content:space-between}
 footer{margin-top:26px;font-size:11px;color:#5b6676;display:flex;justify-content:space-between}.no-print{text-align:center;margin:24px 0}.no-print button{font:600 14px Arial;padding:10px 18px;border:0;border-radius:8px;background:#0b306b;color:#fff;cursor:pointer}@media print{.no-print{display:none}body{padding:0}}</style></head><body>
 <header><img src="${RECEIPT_LOGO}" alt="GAV Hotéis e Resorts"><div class="t"><h1>Prestação de contas · ${esc(title)}</h1><p>${monthLabel(m)}</p></div></header>
 ${teams.map(block).join('')}
 ${multi&&!tf?`<div class="total"><span>Total do caixa: recebido ${brl(s.budget)} · usado ${brl(s.spent)}</span><b>Saldo ${brl(s.left)}</b></div>`:''}
 <footer><span>Gerado por ${esc(me().name)} em ${dateBR(today())} às ${timeOf(new Date().toISOString())}</span><span>Pagamentos cancelados não entram no relatório.</span></footer>
 <div class="no-print"><button type="button">Imprimir ou salvar em PDF</button></div></body></html>`);w.document.close();printWin(w)}
// Planilha do caixa (.xlsx) no modelo "SPIFF - BASE": moldura azul-marinho, título, equipe, SALA · VALOR LIBERADO ·
// (coluna EQUIPE no lugar de SALA) VALOR UTILIZADO · SOBRA EM CAIXA (saldo corrido, com fórmula) · DATA · FORMA DE USO. Uma aba por equipe quando o caixa é dividido.
let excelLib=null;
function loadExcel(){if(window.ExcelJS)return Promise.resolve(window.ExcelJS);if(!excelLib)excelLib=new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';sc.integrity='sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';sc.crossOrigin='anonymous';sc.onload=()=>window.ExcelJS?ok(window.ExcelJS):no(new Error('ExcelJS'));sc.onerror=()=>{excelLib=null;no(new Error('ExcelJS'))};document.head.appendChild(sc)});return excelLib}
function cashSheet(wb,name,title,section,start,events,team){const ws=wb.addWorksheet(name,{views:[{state:'frozen',xSplit:3,ySplit:5,showGridLines:false}]});
 ws.columns=[3.9,1.88,25.69,23.95,25.96,23.27,23.27,124.84,1.88,3.9].map(width=>({width}));
 const navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},gray={type:'pattern',pattern:'solid',fgColor:{argb:'FFF2F2F2'}},white={argb:'FFFFFFFF'},line={style:'thin',color:{argb:'FF595959'}};
 const money='"R$"\\ #,##0.00',font=(o={})=>({name:'Arial',size:11,...o}),mid={horizontal:'center',vertical:'middle'};
 const ps=[{start:true,date:null,inV:Number(start||0),text:'SALDO ANTERIOR (SOBRA DO MÊS PASSADO)'},...events],rows=ps.length,first=6,last=first+rows-1,band=last+1,bottom=band+1,cols='ABCDEFGHIJ';
 for(let r=1;r<=bottom;r++)for(const col of cols){const c=ws.getCell(`${col}${r}`),edge=col==='A'||col==='J'||r===1||r===bottom;c.fill=edge?navy:gray;c.font=font({color:edge?white:undefined})}
 for(const col of 'CDEFGH')ws.getCell(`${col}${band}`).fill=navy;
 ws.getRow(1).height=19.5;const t=ws.getCell('B1');t.value=title;t.font=font({size:14,color:white});t.alignment={vertical:'middle'};
 const sec=ws.getCell('C3');sec.value=section;sec.font=font({bold:true});sec.alignment={vertical:'middle'};for(const col of 'CDEFGH')ws.getCell(`C3`.replace('C',col)).border={bottom:line};
 ws.getRow(3).height=15.95;ws.getRow(4).height=4.5;ws.getRow(5).height=15.95;
 ['EQUIPE','VALOR LIBERADO','VALOR UTILIZADO','SOBRA EM CAIXA','DATA','FORMA DE USO'].forEach((h,k)=>{const c=ws.getCell(`${'CDEFGH'[k]}5`);c.value=h;c.fill=navy;c.font=font({color:white});c.alignment=mid});
 let left=0;
 for(let k=0;k<rows;k++){const r=first+k,e=ps[k],inV=e.inV||null,outV=e.outV||null,[y,mo,d]=String(e.date||'').split('-').map(Number);left=r2(left+(inV||0)-(outV||0));ws.getRow(r).height=e.start?30:79.9;
  const set=(col,val,o={})=>{const c=ws.getCell(`${col}${r}`);if(val!==undefined)c.value=val;c.alignment=o.al||mid;if(o.fmt)c.numFmt=o.fmt;c.font=font(o.font||{});c.border={top:line,bottom:line,...(col==='C'?{left:line}:{}),...(col==='H'?{right:line}:{})};return c};
  set('C',team||section);set('D',inV,{fmt:money,font:e.inV&&!e.start?{bold:true}:{}});set('E',outV,{fmt:money});
  set('F',{formula:k===0?`N(D${r})-N(E${r})`:`F${r-1}+N(D${r})-N(E${r})`,result:left},{fmt:money});
  set('G',y?new Date(Date.UTC(y,mo-1,d)):null,{fmt:'dd/mm/yyyy'});
  set('H',e.text||null,{al:{horizontal:'left',vertical:'middle',wrapText:true},font:{size:10,bold:!!e.start}})}
 ws.addConditionalFormatting({ref:`F${first}:F${last}`,rules:[{type:'cellIs',operator:'greaterThan',formulae:['0'],priority:1,style:{font:{color:{argb:'FF00B050'}}}},{type:'cellIs',operator:'lessThan',formulae:['0'],priority:2,style:{font:{color:{argb:'FFC00000'}}}}]});
 ws.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printArea:`A1:J${bottom}`};return ws}
async function exportCash(){const c=currentCash();if(!c)return;const m=view.cashMonth||today().slice(0,7),s=cashSummary(c,m),teams=s.teams,tf=view.cashTeam&&teams.find(t=>t.id===view.cashTeam);
 let X;try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const [y,mo]=m.split('-'),mes=new Date(Number(y),Number(mo)-1,1).toLocaleDateString('pt-BR',{month:'long'}).toUpperCase();
 const sheetName=n=>String(n).replace(/[\[\]:*?\/\\]/g,' ').trim().slice(0,31)||'Caixa',asc=ps=>ps.slice().sort((a,b)=>String(a.data.date).localeCompare(String(b.data.date))||String(a.created_at).localeCompare(String(b.created_at)));
 const wb=new X.Workbook();wb.creator='GAV Gestão';wb.created=new Date();
 const parts=tf?[tf]:teams.length>1?teams:[null],used=new Set();
 for(const t of parts){let nm=sheetName(t?t.name:c.data.name);while(used.has(nm))nm=nm.slice(0,28)+' '+(used.size+1);used.add(nm);
  const inT=x=>!t||teams.length===1||x.data.team===t.id,evs=[...s.rs.filter(inT).map(r=>({date:r.data.date,inV:Number(r.data.value||0),text:`REPOSIÇÃO (DEPÓSITO)${r.data.note?' — '+String(r.data.note).toUpperCase():''}`,at:r.created_at})),...asc(s.ps.filter(inT)).map(p=>({date:p.data.date,outV:Number(p.data.value||0),text:`${String(p.data.recipient||'').toUpperCase()}${p.data.action?' — '+String(p.data.action).toUpperCase():''}`,at:p.created_at}))].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.at).localeCompare(String(b.at)));
  cashSheet(wb,nm,`${String(c.data.name).toUpperCase()} · ${mes} ${y}`,String(t&&teams.length>1?t.name:(t?.name&&t.name.toLowerCase()!=='geral'?t.name:c.data.name)).toUpperCase(),t?t.start:s.start,evs,String(t?.name||c.data.name).toUpperCase())}
 const buf=await wb.xlsx.writeBuffer(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 a.download=`${String(c.data.name).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}${tf?'-'+String(tf.name).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-'):''}-${m}.xlsx`;
 document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);toast('Planilha exportada.')}
function oCashConfig(){if(!isManager())return '';const list=cashes();return `${backLabel('Caixas')}`+pageHead('Administrativo','Configurar caixas','Cada caixa tem uma ou mais equipes, cada uma com o valor que recebe por mês. O analista vê o saldo e lança os pagamentos.',headBtn('adm-cash-new','Novo caixa'))+admNotice()+`
 ${list.length?`<div class="card-grid">${list.map(c=>`<article class="assign-card${c.data.active===false?' paused':''}"><h3>${esc(c.data.name)}</h3><p class="assign-text">${(c.data.teams||[]).map(t=>`${esc(t.name)}: ${brl(t.amount)}`).join(' · ')}</p><p class="micro">Total por mês: ${brl((c.data.teams||[]).reduce((s,t)=>s+Number(t.amount||0),0))} · ${c.data.payer?`recibo em nome de ${esc(c.data.payer)}`:'<span class="late-text">recibo sem quem paga (configure)</span>'}</p>${c.data.active===false?'<div class="chip-row"><span class="chip warn">Desativado</span></div>':''}<div class="assign-actions"><button class="text-btn" data-action="adm-cash-edit" data-id="${c.id}">Editar</button><button class="text-btn danger-text" data-action="adm-cash-del" data-id="${c.id}">Excluir</button></div></article>`).join('')}</div>`:`<div class="empty">${icon('wallet')}Nenhum caixa ainda.</div><button class="button" data-action="adm-cash-new">${icon('plus')}Criar caixa</button>`}`}
const teamRow=t=>`<div class="team-row" data-id="${esc(t.id||crypto.randomUUID())}"><input name="teamName" required maxlength="60" placeholder="Nome da equipe" value="${esc(t.name||'')}" aria-label="Nome da equipe"><span class="money-in"><b>R$</b><input name="teamAmount" data-money inputmode="decimal" required placeholder="0,00" value="${esc(moneyText(t.amount))}" aria-label="Valor por mês em reais"></span><button type="button" class="icon-btn danger" data-action="adm-team-del" aria-label="Remover equipe">${icon('trash')}</button></div>`;
function cashDialog(c){const d=c?.data||{teams:[{name:'Geral',amount:''}],active:true,...RECEIPT_DEFAULTS};openModal(modalHead(c?'Editar caixa':'Novo caixa')+`<form id="adm-form" data-kind="caixa" data-id="${c?.id||''}" autocomplete="off"><label class="field"><span>Nome do caixa</span><input name="name" required maxlength="60" value="${esc(d.name||'')}" placeholder="Ex.: Caixa administrativo"></label>
 <div class="field"><span>Equipes e valor fixo do caixa</span><div id="team-rows">${(d.teams||[]).map(teamRow).join('')}</div><button type="button" class="text-btn" data-action="adm-team-add">${icon('plus')}Adicionar equipe</button><small class="muted">O valor é fixo: a sobra passa para o mês seguinte e a gestão repõe a diferença (Registrar reposição). Caixa sem divisão: deixe uma equipe só (ex.: “Geral”).</small></div>
 <label class="field"><span>Recibo: quem paga</span><input name="payer" maxlength="140" value="${esc(d.payer||'')}" placeholder="Razão social de quem paga"></label><div class="field-grid"><label class="field"><span>CPF/CNPJ de quem paga</span><input name="payerDoc" data-doc inputmode="numeric" maxlength="18" value="${esc(d.payerDoc||'')}" placeholder="00.000.000/0000-00"></label><label class="field"><span>Cidade no recibo</span><input name="city" maxlength="60" value="${esc(d.city||'')}" placeholder="Cidade"></label></div>
 <label class="check-row"><input type="checkbox" name="active" ${d.active!==false?'checked':''}><span>Ativo<small>Desativado some para o analista.</small></span></label>
 <p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button></form>`)}

/* ---------- Ações ---------- */
async function admAction(a,b){const id=b.dataset.id,x=id&&admById(id);
 if(a==='adm-pw-toggle'){const inp=b.closest('.pw-field')?.querySelector('input');if(inp){const show=inp.type==='password';inp.type=show?'text':'password';b.setAttribute('aria-label',show?'Esconder senha':'Mostrar senha');b.classList.toggle('on',show)}return}
 if(a==='adm-new-person'){closeModal();asgDialog(null,b.dataset.role);return}
 if(OFFICE_PAGES[a]){if(a==='o-contracts')markContractsSeen();if(a==='o-tickets')markTicketsSeen();navigate(a,a==='o-order'?{order:id}:{});return}
 if(a==='adm-go-red'||a==='adm-home-audit'||a==='adm-home-contracts'){view.contractFilter=a==='adm-home-audit'?'pendente':'all';view.contractMonth=b.dataset.v||today().slice(0,7);view.contractQuery='';markContractsSeen();navigate('o-contracts');return}
 if(a==='adm-home-orders')return navigate('o-orders',{orderMonth:b.dataset.v||today().slice(0,7)});
 if(a==='adm-home-notes')return navigate('o-notes',{noteMonth:today().slice(0,7)});
 if(a==='adm-home-tickets'){markTicketsSeen();return navigate('o-tickets',{ticketTab:'open'})}
 if(a==='adm-home-cash'){
  const [cash,cashMonth]=String(b.dataset.v||'').split('|');
  return navigate('o-cash',{cash,cashMonth:cashMonth||today().slice(0,7),cashTeam:''});
 }
 if(a==='adm-task-person'){view.taskPerson=view.taskPerson===id||!id?null:id;render();return}
 if(a==='adm-assign-all'){
  const picker=b.closest('.task-assignees'),choices=[...picker.querySelectorAll('[name=assignees]')],all=choices.every(input=>input.checked);
  choices.forEach(input=>{input.checked=!all});
  updateTaskAssignees(picker);
  return;
 }
 if(a==='adm-day'){view.admDay=addDays(view.admDay||today(),Number(b.dataset.step));render();return}
 if(a==='adm-done'){await toggleDone(b.dataset.task,b.dataset.date);return}
 if(a==='adm-task-transfer')return transferDialog(b.dataset.task,b.dataset.date,b.dataset.from);
 if(a==='adm-transfer-accept'&&x){b.disabled=true;return answerTransfer(x,true)}
 if(a==='adm-ptask-accept'&&x){b.disabled=true;return answerTask(x,true)}
 if(a==='adm-ptask-decline'&&x){b.disabled=true;return answerTask(x,false)}
 if(a==='adm-transfer-decline'&&x){b.disabled=true;return answerTransfer(x,false)}
 if(a==='adm-push-on'){b.disabled=true;try{await pushEnable()}finally{b.disabled=false}return}
 if(a==='adm-push-retry'){b.disabled=true;await pushRefresh();render();return}
 if(a==='adm-push-off'){b.disabled=true;try{await pushDisable()}finally{b.disabled=false}return}
 if(a==='adm-push-test'){b.disabled=true;try{await pushTest()}finally{b.disabled=false}return}
 if(a==='adm-push-daily'){const on=b.checked;b.disabled=true;try{if(!await setPushDaily({p_daily:on}))b.checked=!on;else render()}finally{b.disabled=false}return}
 if(a==='adm-day-go'){const go=b.dataset.go;closeModal();if(go){const t=document.createElement('button');t.dataset.action=go;if(b.dataset.v)t.dataset.v=b.dataset.v;t.hidden=true;document.body.append(t);t.click();t.remove()}return}
 if(a==='adm-news-ok'){closeModal();return}
 if(a==='adm-news-go'){closeModal();navigate('o-tasks');return}
 if(a==='adm-transfer-undo'&&x)return confirmDialog(x.data.status==='pendente'?'Cancelar a transferência?':'Desfazer a transferência?',x.data.status==='pendente'?'A tarefa continua com quem está.':'A tarefa volta para quem estava antes.','Desfazer',async()=>{if(await admRemove(x.id)){closeModal();render();toast('Transferência desfeita.')}});
 if(a==='adm-task-month'){
  const box=b.closest('.task-month-picker'),current=box.querySelector('[name=taskMonth]').value;
  const picks=JSON.parse(box.dataset.picks||'{}');
  picks[current]=Array.from(box.querySelectorAll('[name=taskDates]:checked'),input=>input.value);
  box.dataset.picks=JSON.stringify(picks);
  const month=shiftMonth(current,Number(b.dataset.step));
  box.innerHTML=taskMonthCalendar(month,picks[month]||[]);
  box.querySelector(`[data-step="${b.dataset.step}"]`)?.focus();
  return;
 }
 if(a==='adm-task-new')return admTaskDialog();if(a==='adm-task-edit'&&x)return admTaskDialog(x);
 if(a==='adm-task-pause'&&x){if(await admSave('tarefa',{...x.data,active:x.data.active===false},x.id)){render();toast(x.data.active===false?'Tarefa retomada.':'Tarefa pausada.')}return}
 if(a==='adm-task-del'&&x)return confirmDialog(`Excluir “${x.data.title}”?`,'A tarefa some do cronograma. O que já foi feito continua registrado.','Excluir tarefa',async()=>{if(await admRemove(x.id)){closeModal();render();toast('Tarefa excluída.')}});
 if(a==='adm-ticket-tab'){view.ticketTab=b.dataset.tab;render();return}
 if(a==='adm-ticket-new')return ticketDialog();if(a==='adm-ticket-edit'&&x)return ticketDialog(x);
 if(a==='adm-ticket-toggle'&&x){const done=x.data.status!=='feito';if(b.disabled)return;b.disabled=true;if(done){b.classList.add('is-on','pop');b.setAttribute('aria-checked','true');b.querySelector('strong').textContent='Feito!';navigator.vibrate?.(15);await new Promise(r=>setTimeout(r,matchMedia('(prefers-reduced-motion: reduce)').matches?0:650))}if(!await admSave('chamado',withLog(x.data,{...x.data,status:done?'feito':'aberto',doneAt:done?today():null,doneBy:done?me().name:null},done?'Finalizou o chamado':'Reabriu o chamado'),x.id)){b.disabled=false;b.classList.remove('is-on','pop');return}render();toast(done?'Chamado finalizado. Está em Finalizados.':'Chamado reaberto.');return}
 if(a==='adm-ticket-del'&&x)return confirmDialog(`Excluir o chamado ${x.data.number}?`,'O registro some da lista.','Excluir chamado',async()=>{if(await admRemove(x.id)){closeModal();render()}});
 if(a==='adm-ticket-copy'){if(!ticketsOpen().length){toast('Nenhum chamado em aberto para copiar.');return}const ok=await copyText(ticketCopyText());toast(ok?'Lista de chamados copiada. É só colar.':'Não foi possível copiar neste aparelho.');return}
 if(a==='adm-note-type'){view.noteType=b.dataset.type;render();return}
 if(a==='adm-note-month'){view.noteMonth=shiftMonth(view.noteMonth||today().slice(0,7),Number(b.dataset.step));render();return}
 if(a==='adm-vfile-open'||a==='adm-vfile-download')return accessVoucher(b,a==='adm-vfile-download');
 if(a==='adm-ofile-open')return openAdmFile('pedidos',b.dataset.path);
 if(a==='adm-pfile-open')return openAdmFile('caixas',b.dataset.path);
 if(a==='adm-ofile-del'&&x)return confirmDialog('Remover a nota fiscal anexada?','O arquivo é apagado. A data em que a nota chegou continua registrada.','Remover',async()=>{const old=x.data.invoiceFile?.path;const ok=await admSave('pedido',{...x.data,invoiceFile:null,comments:[...(x.data.comments||[]),{at:new Date().toISOString(),by:me().name,text:'removeu o arquivo da nota fiscal',sys:true}]},x.id);if(ok){if(old)dropAdmFile('pedidos',old);closeModal();render();toast('Arquivo removido.')}});
 if(a==='adm-vfile-clear'){const box=b.closest('.vfile');if(box)box.outerHTML=vfileHtml(null,box.dataset.field);return}
 if(a==='adm-note')return noteDialog(b.dataset.partner,b.dataset.type,b.dataset.note);if(a==='adm-note-new')return noteDialog(b.dataset.partner,b.dataset.type,null,true);
 if(a==='adm-note-charge'){const t=view.noteType||'parceiro',m=view.noteMonth||today().slice(0,7);const ok=await copyText(chargeText(t,m));toast(ok?'Cobrança copiada. É só colar.':'Não foi possível copiar neste aparelho.');return}
 if(a==='adm-note-del'&&x)return confirmDialog('Apagar esta nota?','As datas e o histórico desta nota serão apagados.','Apagar',async()=>{if(await admRemove(x.id)){closeModal();render()}});
 if(a==='adm-partner-new')return partnerDialog();if(a==='adm-partner-edit'&&x)return partnerDialog(x);
 if(a==='adm-partner-del'&&x){const used=admOf('nota').some(n=>n.data.partner===x.id);return confirmDialog(`Excluir ${x.data.name}?`,used?'Este parceiro já tem notas registradas. Para manter o histórico, prefira editar e marcar como inativo.':'O parceiro sai da lista.',used?'Excluir mesmo assim':'Excluir',async()=>{if(await admRemove(x.id)){closeModal();render()}})}
 if(a==='adm-order-month'){view.orderMonth=shiftMonth(view.orderMonth||today().slice(0,7),Number(b.dataset.step));render();return}
 if(a==='adm-order-step'&&x)return orderStepDialog(x,b.dataset.step);
 if(a==='adm-order-step-clear'&&x){const k=b.dataset.step,l=ORDER_STEPS.find(y=>y[0]===k)[1];if(await admSave('pedido',{...x.data,[k]:null,...(k==='zeevAt'?{payAt:null}:{}),comments:[...(x.data.comments||[]),{at:new Date().toISOString(),by:me().name,sys:true,text:`apagou a data de “${lowerFirst(l)}”.`}]},x.id)){closeModal();render()}return}
 if(a==='adm-order-new')return orderDialog();if(a==='adm-order-edit'&&x)return orderDialog(x);
 if(a==='adm-order-del'&&x)return confirmDialog('Excluir este pedido?','O registro e os comentários serão apagados.','Excluir pedido',async()=>{if(await admRemove(x.id)){navigate('o-orders')}});
 if(a==='adm-order-resolve'&&x){const r=!x.data.resolved;if(await admSave('pedido',{...x.data,resolved:r,resolvedAt:r?today():null,resolvedBy:r?me().name:null,comments:[...(x.data.comments||[]),{at:new Date().toISOString(),by:me().name,sys:true,resolved:r,text:r?'fechou o pedido como resolvido.':'reabriu a pendência.'}]},x.id)){render();toast(r?'Pendência resolvida.':'Pendência reaberta.')}return}
 if(a==='adm-cash-tab'){view.cash=id;view.cashTeam='';render();return}
 if(a==='adm-cash-team'){view.cashTeam=view.cashTeam===id?'':id;render();return}
 if(a==='adm-cash-report')return printCashReport();
 if(a==='adm-cash-month'){view.cashMonth=shiftMonth(view.cashMonth||today().slice(0,7),Number(b.dataset.step));render();return}
 if(a==='adm-cash-new')return cashDialog();if(a==='adm-cash-edit'&&x)return cashDialog(x);
 if(a==='adm-cash-del'&&x){const used=admOf('pagamento').some(p=>p.data.caixa===x.id);return confirmDialog(`Excluir ${x.data.name}?`,used?'Este caixa tem pagamentos lançados. Para manter a prestação de contas, prefira desativar.':'O caixa sai da lista.',used?'Excluir mesmo assim':'Excluir',async()=>{if(await admRemove(x.id)){closeModal();render()}})}
 if(a==='adm-team-add'){document.getElementById('team-rows')?.insertAdjacentHTML('beforeend',teamRow({}));document.querySelector('#team-rows .team-row:last-child input')?.focus();return}
 if(a==='adm-team-del'){const rows=document.querySelectorAll('#team-rows .team-row');if(rows.length<2){toast('O caixa precisa de pelo menos uma equipe.');return}b.closest('.team-row')?.remove();return}
 if(a==='adm-pay-new')return payDialog();if(a==='adm-pay-edit'&&x)return payDialog(x);
 if(a==='adm-pay-receipt'&&x)return printReceipt(x);
 
 if(a==='adm-pay-launch'&&x){if(await admSave('pagamento',withLog(x.data,{...x.data,status:null,launched:{date:today(),by:me().name},paid:payPaid(x)||null},'Marcou como lançado no sistema'),x.id)){render();toast('Marcado como lançado.')}return}
 if(a==='adm-pay-paid'&&x){if(await admSave('pagamento',withLog(x.data,{...x.data,status:null,paid:{date:today(),by:me().name},launched:payLaunched(x)||null},'Marcou como pago (transferência feita)'),x.id)){render();toast('Marcado como pago.')}return}
 if(a==='adm-history'&&x)return historyDialog(x);
 if(a==='adm-pay-del'&&x)return confirmDialog(`Cancelar o pagamento de ${brl(x.data.value)}?`,`${x.data.recipient} · ${x.data.action||''}. O valor volta para o saldo e o lançamento fica no histórico como cancelado.`,'Cancelar pagamento',async()=>{if(await admSave('pagamento',withLog(x.data,{...x.data,cancelled:{at:new Date().toISOString(),by:me().name}},'Cancelou o pagamento'),x.id)){closeModal();render();toast('Pagamento cancelado. Ele continua no histórico.')}});
 if(a==='adm-cash-export')return exportCash();
 if(a==='adm-night-to-day'){
  const slot=document.getElementById('count-form')?.dataset.shift||'NOITE',phase=slotPhase(slot),other=slotOf('DIA',phase);
  if(!canCountShift('DIA')||countOf(countDay(),other)||(phase==='entrada'&&countOf(countDay(),'DIA'))){closeModal();toast('A conferência do dia não está disponível.');return}
  cancelCountProgress(slot);
  const date=countDay();
  const dayHasDraft=()=>progressOf(date,other)||Object.values(countDraft(other)).some(validQty)||notesDraft(other);
  if(dayHasDraft()){closeModal();toast('O dia já tem um rascunho. Abra esse turno para continuar.');return}
  b.disabled=true;
  try{
   await progressRequests.get(slot);
   if(countDay()!==date||dayHasDraft())throw new Error('Edição atualizada em outro aparelho');
   const {error}=await sb.rpc('gav_count_progress_release',{p_shift:'NOITE',...(phase==='entrada'?{p_phase:'entrada'}:{})});
   if(error)throw error;
  }catch(e){b.disabled=false;toast('Não foi possível trocar de turno. Os números continuam no rascunho da noite.');return}
  saveCountDraft(other,countDraft(slot));saveNotesDraft(other,notesDraft(slot)||'');dropCountDraft(slot);
  delete liveCounts[date+':'+slot];
  closeModal();view.shift='DIA';view.phase=phase;view.editing=null;render();window.scrollTo({top:0,behavior:'instant'});toast('Números levados para a contagem do dia. Confira e envie.');return
 }
 if(a==='adm-count-item'){if(!isManager())return;return countQtyDialog(b.dataset.key,b.dataset.item)}
 if(a==='adm-refill-new'){if(!isManager())return;const c=currentCash();if(c)refillDialog(c);return}
 if(a==='adm-refill-del'&&x&&isManager())return confirmDialog('Desfazer esta reposição?',`${brl(x.data.value)} em ${dateBR(x.data.date)}. O saldo volta a não contar com esse valor.`,'Desfazer',async()=>{if(await admRemove(x.id)){closeModal();render();toast('Reposição desfeita.')}});
 if(a==='adm-contract-month'){view.contractMonth=shiftMonth(view.contractMonth||today().slice(0,7),Number(b.dataset.step));render();return}
 if(a==='adm-contract-filter'){view.contractFilter=b.dataset.f;render();return}
 if(a==='adm-contract-new')return contractDialog();if(a==='adm-contract-open'&&x)return contractView(x);if(a==='adm-contract-edit'&&x)return contractDialog(x);
 if(a==='adm-contract-audit'&&x)return auditDialog(x);
 if(a==='adm-contract-del'&&x)return confirmDialog(`Excluir o contrato de ${x.data.cliente}?`,'O lançamento e a auditoria serão apagados.','Excluir contrato',async()=>{if(await admRemove(x.id)){closeModal();render()}});
 if(a==='adm-contract-export')return exportContracts()}

/* ---------- Formulários ---------- */
async function admSubmit(form,f,err){const kind=form.dataset.kind,id=form.dataset.id||null,x=id&&admById(id),btn=form.querySelector('button[type=submit]'),str=k=>String(f.get(k)??'').trim(),done=msg=>{closeModal();render();if(msg)toast(msg)};
 const lock=on=>{if(btn)btn.disabled=on};
 if(kind==='count-item'){if(!isManager())return err('Só a gestão corrige a contagem.');const v=String(f.get('qty')??'').trim();if(!validQty(v))return err('Use um número inteiro entre 0 e 1 milhão.');
  lock(true);const orig=(counts[form.dataset.key]?.items||[]).find(x=>x.name===form.dataset.item)?._orig||form.dataset.item,{data,error}=await sb.rpc('gav_count_set_item',{p_key:form.dataset.key,p_item:orig,p_qty:Number(v),p_reason:str('reason')||null});lock(false);
  if(error)return err(/gav_count_set_item|PGRST202/.test(error.message+error.code)?'Falta atualizar o banco: execute supabase/administrativo.sql.':error.message||'Não foi possível salvar.');
  if(data&&data.key)counts[data.key]=canonCount(data);done(`${form.dataset.item}: ${v}.`);return}
 if(kind==='reposicao'){if(!isManager())return err('Só a gestão registra reposição.');const v=parseMoney(str('value'));if(!Number.isFinite(v)||v<=0)return err('Informe o valor depositado.');if(!str('date'))return err('Informe a data do depósito.');
  lock(true);const ok=await admSave('reposicao',withLog(null,{caixa:form.dataset.caixa,team:str('team'),value:v,date:str('date'),note:str('note')},`Registrou reposição de ${brl(v)}`),null);lock(false);if(ok){view.cashMonth=str('date').slice(0,7);done(`Reposição de ${brl(v)} registrada.`)}return}
 if(kind==='tarefa_transf'){const to=str('to'),t=admById(form.dataset.task);if(!to||!t)return err('Escolha para quem transferir.');const u=userById(to);
  lock(true);const self=to===authId,ok=await admSave('tarefa_transf',{task:t.id,title:t.data.title,date:isPontual(t)?today():form.dataset.date,from:form.dataset.from,to,toName:u?.name||'',status:self?'aceita':'pendente'});lock(false);if(ok)done(self?'Tarefa transferida para você.':`Enviada para ${shortName(u?.name||'')}. Falta ela aceitar.`);return}
 if(kind==='tarefa'){
  const mode=str('tmode'),assignees=f.getAll('assignees');let r;
  if(mode==='pontual')r={mode:'pontual',due:str('due')||null,start:x?.data.start||today(),repeat:{type:'once'},end:null};
  else if(mode==='dates'){
   const month=str('taskMonth'),marked=new Set(f.getAll('taskDates'));
   const dates=/^\d{4}-(0[1-9]|1[0-2])$/.test(month)?taskMonthDays(month).filter(d=>marked.has(d)):[];
   if(!dates.length)return err('Marque pelo menos um dia no calendário.');
   r={mode:'agenda',due:null,start:dates[0],end:dates.at(-1),repeat:{type:'dates',dates}};
  }else{
   r={mode:'agenda',due:null,...readRepeat(form.querySelector('.repeat-box'))};
   if(r.repeat.type==='weekly'&&!r.repeat.weekdays.length)return err('Escolha pelo menos um dia da semana.');
   if(r.end&&r.end<r.start)return err('O término deve ser depois do início.');
  }
  if(!assignees.length){
   const picker=form.querySelector('.task-assignees');
   if(picker){picker.open=true;picker.querySelector('[name=assignees]')?.focus()}
   return err('Escolha pelo menos um responsável.');
  }
  const had=(x?.data.assignees||[]).filter(a=>!taskPendingIds(x).includes(a)),pending=isManager()?taskPendingIds(x||{data:{}}).filter(a=>assignees.includes(a)):assignees.filter(a=>a!==authId&&!had.includes(a));
  lock(true);const ok=await admSave('tarefa',{...(x?.data||{}),title:str('title'),notes:str('notes'),assignees,pending,...r,active:x?.data.active!==false},id);lock(false);if(ok)done(pending.length&&!isManager()?`Tarefa criada. ${plural(pending.length,'colega precisa','colegas precisam')} aceitar.`:id?'Tarefa atualizada.':'Tarefa criada.');return}
 if(kind==='chamado'){if(!str('number'))return err('Informe o número do chamado.');const dup=admOf('chamado').find(t=>t.id!==id&&String(t.data.number).trim().toLowerCase()===str('number').toLowerCase());if(dup)return err(`O chamado ${str('number')} já está registrado.`);
  lock(true);const ok=await admSave('chamado',withLog(x?.data,{...(x?.data||{status:'aberto'}),number:str('number'),openedAt:str('openedAt')||today(),description:str('description')},x?'Editou o chamado':`Registrou o chamado #${str('number')}`),id);lock(false);if(ok){if(!id)view.ticketTab='open';done(id?'Chamado atualizado.':'Chamado registrado.')}return}
 if(kind==='parceiro'){if(!str('name'))return err('Informe o nome.');const types=NOTE_TYPES.map(([k])=>k).filter(k=>f.getAll('types').includes(k));if(!types.length)return err('Marque pelo menos um tipo: Parceiro ou Alimentação PJ.');if(admOf('parceiro').some(p=>p.id!==id&&partnerTypes(p).some(k=>types.includes(k))&&p.data.name.toLowerCase()===str('name').toLowerCase()))return err('Já existe com este nome.');
  const since=str('since')||today().slice(0,7),out=str('inactiveFrom')||null;if(out&&out<=since)return err('O mês de saída deve ser depois do mês de entrada.');
  lock(true);const ok=await admSave('parceiro',{...(x?.data||{}),name:str('name'),type:types[0],types,info:str('info'),since,inactiveFrom:out,active:!out||out>today().slice(0,7)},id);lock(false);if(ok)done(id?'Cadastro atualizado.':'Parceiro cadastrado.');return}
 if(kind==='nota'){if(form.dataset.voucherUploading)return err('Aguarde o envio do anexo antes de salvar.');
  const old=x?.data.steps||{},steps={},who=me().name,v=str('value')?parseMoney(str('value')):null,labels={recebida:'Nota recebida',vouchers:'Baixa nos vouchers',zeev:'Lançada no Zeev',pagamento:'Pagamento'};if(str('value')&&!Number.isFinite(v))return err('Valor inválido.');
  for(const [k] of NOTE_STEPS){const date=str(k)||null,prev=old[k]||{};steps[k]=date?{date,by:prev.date===date&&prev.by?prev.by:who}:null;if(k==='pagamento'&&steps[k])steps[k].done=f.get('paid')==='on'}
  const isNone=f.get('noteNone')==='on';if(isNone){for(const [k] of NOTE_STEPS)steps[k]=null;steps.recebida={none:true,reason:str('voucherReason'),by:old.recebida?.none?old.recebida.by:who}}
  let vf=null;try{vf=str('voucherFile')?JSON.parse(str('voucherFile')):null}catch(e){vf=null}if(steps.vouchers&&vf)steps.vouchers.file=vf;
  let nf=null;try{nf=str('notaFile')?JSON.parse(str('notaFile')):null}catch(e){nf=null}if(steps.recebida&&!steps.recebida.none&&nf)steps.recebida.file=nf;
  if(f.get('paid')==='on'&&!steps.pagamento)return err('Informe a data do pagamento.');
  // Histórico: o que mudou, por quem e quando.
  const ch=[];if(!x)ch.push('Registro criado');for(const [k] of NOTE_STEPS){const a0=old[k]?.date||null,b0=steps[k]?.date||null;if(a0!==b0)ch.push(b0?`${labels[k]}${k==='pagamento'?' prevista':''}: ${dateBR(b0)}`:`${labels[k]}: data removida`)}
  if(!old.pagamento?.done&&steps.pagamento?.done)ch.push('Pagamento efetivado');if(old.pagamento?.done&&!steps.pagamento?.done)ch.push('Pagamento desmarcado');
  if(!old.vouchers?.missing&&steps.vouchers?.missing)ch.push(`Parceiro não entregou voucher${steps.vouchers.reason?' ('+steps.vouchers.reason+')':''}`);if(old.vouchers?.missing&&!steps.vouchers?.missing)ch.push('Voucher regularizado');if(!old.recebida?.none&&steps.recebida?.none)ch.push(`Sem nota este mês${steps.recebida.reason?' ('+steps.recebida.reason+')':''}`);if(old.recebida?.none&&!steps.recebida?.none)ch.push('Saiu de “sem nota”');
  if(x&&(String(x.data.number||'')!==str('number')||(x.data.value??null)!==v))ch.push(`Dados da nota: ${str('number')?'nº '+str('number'):'sem número'}${v?' · '+brl(v):''}`);if(x&&(x.data.obs||'')!==str('obs'))ch.push('Observação alterada');
  const probOn=f.get('problem')==='on'&&!isNone,probText=str('problemText'),oldProb=x?.data.problem||null;if(probOn&&!probText)return err('Descreva o problema da nota.');
  const problem=probOn?{text:probText,by:oldProb&&!oldProb.resolved?oldProb.by:who,at:oldProb&&!oldProb.resolved?oldProb.at:new Date().toISOString()}:oldProb&&!oldProb.resolved?{...oldProb,resolved:true,resolvedBy:who,resolvedAt:new Date().toISOString()}:oldProb;
  if(probOn&&(!oldProb||oldProb.resolved))ch.push(`Nota com problema: ${probText}`);else if(probOn&&oldProb.text!==probText)ch.push(`Problema atualizado: ${probText}`);if(!probOn&&oldProb&&!oldProb.resolved)ch.push('Problema da nota resolvido');
  const oldF=old.vouchers?.file?.path||null,newF=steps.vouchers?.file?.path||null;if(oldF!==newF)ch.push(newF?'PDF da baixa dos vouchers anexado':'PDF da baixa dos vouchers removido');const oldN=old.recebida?.file?.path||null,newN=steps.recebida?.file?.path||null;if(oldN!==newN)ch.push(newN?'Nota anexada':'Nota removida');
  const log=[...(x?.data.log||[]),...(ch.length?[{at:new Date().toISOString(),by:who,text:ch.join(' · ')}]:[])];
  lock(true);const ok=await admSave('nota',{partner:form.dataset.partner,month:form.dataset.month,type:form.dataset.type||partnerTypes(admById(form.dataset.partner))[0],number:str('number'),value:v,obs:str('obs'),steps,log,problem},id);lock(false);if(ok){if(oldF&&oldF!==newF)dropAdmFile('vouchers',oldF);if(oldN&&oldN!==newN)dropAdmFile('vouchers',oldN);done(ch.length?'Nota atualizada.':'Nada mudou.')}return}
 if(kind==='pedido'){if(!str('supplier'))return err('Informe o fornecedor.');if(!/^\d{4}-\d{2}$/.test(str('month')))return err('Informe o mês do pedido.');const status=str('status');if(!status)return err('Marque a conferência.');if(status==='nao_conforme'&&!str('issues'))return err('Descreva o que faltou ou veio errado.');
  const arrived=str('arrivedAt')||null,withInv=str('invoiceWith')==='sim',nd={month:str('month'),supplier:str('supplier'),title:'',arrivedAt:arrived,invoiceWith:withInv?'sim':'nao',invoiceAt:withInv?arrived:(x?.data.invoiceWith==='sim'?null:x?.data.invoiceAt||null),status,issues:str('issues')},ch=[];
  if(!x)ch.push(`registrou o pedido de ${nd.supplier}: chegou em ${dateBR(arrived)}${withInv?', com a nota fiscal':', sem a nota fiscal'}, ${status==='conforme'?'tudo conforme':'não conforme: '+nd.issues}`);
  else{if(x.data.supplier!==nd.supplier)ch.push(`fornecedor: ${nd.supplier}`);if((x.data.arrivedAt||null)!==arrived)ch.push(`chegou em ${dateBR(arrived)}`);if((x.data.invoiceAt||null)!==nd.invoiceAt)ch.push(nd.invoiceAt?`nota fiscal: ${dateBR(nd.invoiceAt)}`:'nota fiscal pendente');if(x.data.status!==status)ch.push(status==='conforme'?'conferência: conforme':'conferência: não conforme');if((x.data.issues||'')!==nd.issues&&nd.issues)ch.push('atualizou o que faltou/veio errado');if(x.data.month!==nd.month)ch.push(`mês: ${monthLabel(nd.month).toLowerCase()}`)}
  const comments=[...(x?.data.comments||[]),...(ch.length?[{at:new Date().toISOString(),by:me().name,sys:true,text:ch.join(' · ')}]:[])];
  lock(true);const ok=await admSave('pedido',{...(x?.data||{}),...nd,comments,resolved:status==='nao_conforme'?!!x?.data.resolved:false},id);lock(false);if(ok){closeModal();view.orderMonth=orderMonth(ok);navigate('o-order',{order:ok.id});toast(id?'Pedido atualizado.':'Pedido registrado. Nota, Zeev e pagamento você registra aqui quando acontecerem.')}return}
 if(kind==='pedido-etapa'){if(!x)return;const k=form.dataset.step,dt=str('date'),pay=k==='zeevAt'?str('pay'):null,l=ORDER_STEPS.find(y=>y[0]===k)[1];if(!dt)return err('Informe a data.');if(k==='zeevAt'&&!pay)return err('Informe a data do pagamento programado.');lock(true);const ok=await admSave('pedido',{...x.data,[k]:dt,...(k==='zeevAt'?{payAt:pay}:{}),comments:[...(x.data.comments||[]),{at:new Date().toISOString(),by:me().name,sys:true,text:`${x.data[k]?'alterou':'registrou'} “${lowerFirst(l)}”: ${dateBR(dt)}${pay?`, pagamento programado para ${dateBR(pay)}`:''}.`}]},id);lock(false);if(ok)done(`${l}: ${dateBR(dt)}.`);return}
 if(kind==='pedido-comentario'){if(!x||!str('text'))return;const res=f.get('resolve')==='on',now=new Date().toISOString();lock(true);const ok=await admSave('pedido',{...x.data,...(res?{resolved:true,resolvedAt:today(),resolvedBy:me().name}:{}),comments:[...(x.data.comments||[]),{at:now,by:me().name,text:str('text'),...(res?{resolved:true}:{})}]},id);lock(false);if(ok){render();toast(res?'Pedido resolvido e fechado.':'Comentário registrado.')}return}
 if(kind==='caixa'){const rows=[...form.querySelectorAll('.team-row')].map(r=>({id:r.dataset.id,name:r.querySelector('[name=teamName]').value.trim(),amount:parseMoney(r.querySelector('[name=teamAmount]').value)}));if(!str('name'))return err('Informe o nome do caixa.');if(!rows.length)return err('Adicione pelo menos uma equipe.');if(rows.some(t=>!t.name||!Number.isFinite(t.amount)||t.amount<0))return err('Confira o nome e o valor de cada equipe.');
  // Equipe com lançamento não sai (os pagamentos sumiriam do saldo). Mudar o valor fixo não mexe no que já passou: a diferença vira reposição.
  const moves=x?[...admOf('pagamento'),...admOf('reposicao')].filter(p=>p.data.caixa===id&&!p.data.cancelled):[];
  if(rows.length>1||(x?.data.teams||[]).length>1){const gone=(x?.data.teams||[]).find(t=>!rows.some(r=>r.id===t.id)&&moves.some(p=>p.data.team===t.id));if(gone)return err(`“${gone.name}” tem lançamentos neste caixa e não pode ser removida.`)}
  if(moves.length)for(const r of rows){const o=(x.data.teams||[]).find(t=>t.id===r.id);if(!o)continue;if(o.opening!=null)r.opening=o.opening;else if(Number(o.amount||0)!==r.amount)r.opening=Number(o.amount||0)}
  lock(true);const ok=await admSave('caixa',{name:str('name'),teams:rows,payer:str('payer'),payerDoc:docMask(str('payerDoc')),city:str('city'),active:f.get('active')==='on'},id);lock(false);if(ok){view.cash=ok.id;done(id?'Caixa atualizado.':'Caixa criado.')}return}
 if(kind==='pagamento'){const v=parseMoney(str('value'));if(!Number.isFinite(v)||v<=0)return err('Informe um valor válido.');if(!str('team'))return err('Escolha a equipe.');if(!str('recipient'))return err('Informe quem recebeu.');
  const nd={caixa:form.dataset.caixa,month:/^\d{4}-\d{2}/.test(str('date'))?str('date').slice(0,7):form.dataset.month,team:str('team'),recipient:str('recipient'),recipientDoc:docMask(str('recipientDoc')),value:v,date:str('date'),action:str('action'),obs:str('obs'),status:null},lb={recipient:'quem recebeu',recipientDoc:'CPF/CNPJ',value:'valor',date:'data',action:'referente a',team:'equipe',obs:'observação'},chg=x?Object.keys(lb).filter(k=>String(x.data[k]??'')!==String(nd[k]??'')).map(k=>`${lb[k]}: ${k==='value'?brl(nd[k]):k==='date'?dateBR(nd[k]):k==='team'?((admById(form.dataset.caixa)?.data.teams||[]).find(t=>t.id===nd[k])?.name||''):nd[k]}`):[];
  const up=form.querySelector('[name=docUpload]')?.files?.[0];let docFile=x?.data.docFile||null;
  const wasL=x?payLaunched(x):null,wasP=x?payPaid(x):null,isL=f.get('launched')==='on',isP=f.get('paid')==='on';
  
  if(up){lock(true);const nf=await uploadAdmFile('caixas',`${form.dataset.caixa}/${x?.id||'novo'}`,up);lock(false);if(!nf)return;docFile=nf;chg.push(`${x?.data.docFile?'trocou':'anexou'} a nota/recibo (${nf.name})`)}nd.docFile=docFile;nd.launched=isL?(wasL&&wasL.date?wasL:{date:today(),by:me().name}):null;nd.paid=isP?(wasP&&wasP.date?wasP:{date:today(),by:me().name}):null;
  if(x&&!!wasL!==isL)chg.push(isL?'marcou como lançado':'desmarcou o lançamento');if(x&&!!wasP!==isP)chg.push(isP?'marcou como pago':'desmarcou o pagamento');
  const logText=x?(chg.length?'Alterou '+chg.join(' · '):''):`Lançou ${brl(v)} para ${str('recipient')}${docFile?' (com nota/recibo)':''}${isL?' (já lançado no sistema)':''}${isP?' (pago)':''}`;
  lock(true);let ok=await admSave('pagamento',withLog(x?.data,{...(x?.data||{}),...nd},logText),id);
  lock(false);
  const oldDoc=x?.data.docFile?.path;if(up&&docFile&&docFile.path!==oldDoc)dropAdmFile('caixas',ok?oldDoc:docFile.path);
  if(ok){const c=admById(form.dataset.caixa),left=c?cashSummary(c,nd.month).teams.find(t=>t.id===str('team'))?.left:null;if(nd.month!==(view.cashMonth||today().slice(0,7))){done(`Pagamento salvo em ${monthLabel(nd.month).toLowerCase()} (mês da data do pagamento).`);return}done(left!=null&&left<0?`Pagamento salvo. Atenção: a equipe ficou com saldo negativo (${brl(left)}).`:id?'Pagamento atualizado.':'Pagamento lançado. Use “Recibo” para imprimir e colher a assinatura.')}return}
 if(kind==='contrato'){if(!str('cliente'))return err('Informe o cliente.');const lp=pickPerson(str('lancamento')),ap=pickPerson(str('aprovador'));if(!lp)return err('Escolha o responsável pelo lançamento.');if(!ap)return err('Escolha o aprovador.');const launch=lp.name;
  lock(true);const ok=await admSave('contrato',withLog(x?.data,{...(x?.data||{}),cliente:str('cliente').toUpperCase(),aprovador:ap.name,aprovadorId:ap.id,dataVenda:str('dataVenda'),turno:str('turno')||'DIURNO',cotas:Math.max(1,Number(str('cotas'))||1),lancamento:lp},x?'Editou os dados do contrato':`Lançou o contrato (responsável: ${launch})`),id);lock(false);if(ok){view.contractMonth=ok.data.dataVenda.slice(0,7);done(id?'Contrato atualizado.':'Contrato lançado. Falta a auditoria.')}return}
 if(kind==='contrato-auditoria'){if(!x)return;const checks={};for(const [k,lb] of AUDIT_CHECKS){const level=str('lv-'+k)||'ok',note=str('note-'+k),value=str('val-'+k);if((level==='medio'||level==='grave')&&!note)return err(`Descreva o erro em “${lb}”.`);checks[k]={level,note,...(value?{value}:{})}}
  const lvTmp=contractLevel({data:{audit:1,checks}}),issues=AUDIT_CHECKS.filter(([k])=>['medio','grave'].includes(checks[k].level)).map(([k,lb])=>`${lb}: ${checks[k].note}`);
  lock(true);const ok=await admSave('contrato',withLog(x.data,{...x.data,checks,audit:{date:x.data.audit?.date||today(),by:me().name.toUpperCase(),byId:authId}},`${x.data.audit?'Alterou a auditoria':'Auditou'}: ${LEVELS[lvTmp][0].toLowerCase()}${issues.length?' · '+issues.join(' · '):''}`),id);lock(false);if(ok){const l=contractLevel(ok);done(l==='grave'?'Auditoria salva: contrato com erro vermelho.':l==='medio'?'Auditoria salva: contrato com erro amarelo.':'Auditoria salva: contrato verde.')}return}}

/* ---------- Usuários do administrativo ---------- */
function officeTile(u){return `<button class="tile" data-action="edit-asg" data-id="${esc(u.id)}"><span class="tile-icon"><span class="avatar-lg">${esc(initials(u.name))}</span></span><span class="grow"><strong>${esc(u.name)}</strong><span class="muted">${esc(ROLE_NAMES[u.role].replace(/^./,c=>c.toUpperCase()))}${u.active?'':' · inativo'}</span><span class="muted">${esc(u.email)}</span></span>${icon('edit','chevron')}</button>`}
function officeRoleDialog(){openModal(modalHead('Cadastrar no administrativo')+`<p class="subtitle">Escolha a função. Cada uma vê só a própria parte.</p><div class="role-choice">${OFFICE_ROLES.map(r=>`<button class="tile" data-action="adm-new-person" data-role="${r}"><span class="tile-icon">${icon(r==='analista'?'wallet':'ticket')}</span><span class="grow"><strong>${ROLE_NAMES[r].replace(/^./,c=>c.toUpperCase())}</strong><span class="muted">${r==='analista'?'Cronograma, notas fiscais, pedidos e caixas':'Cronograma, chamados e auditoria de contratos'}</span></span>${icon('chevron','chevron')}</button>`).join('')}</div>`)}
{const base=signOutLocal;signOutLocal=async function(...a){adm=[];admError='';return base(...a)}}

/* ---------- Auditoria de contratos (assistente de contratos) ---------- */
// Mesmas colunas da planilha da sala. Cada item conferido tem cor: verde (certo), amarelo (erro mediano, talvez não venha)
// e vermelho (erro que vai ou corre muito risco de ser pontuado para a sala).
const turnoLabel=t=>t==='NOTURNO'?'Noturno':t==='DIURNO'?'Diurno':'—';
const AUDIT_CHECKS=[['erro','Erro'],['boletos','Boletos'],['uau','Documentação UAU'],['crm','CRM'],['flow','Flow']];
const LEVELS={ok:['Verde','Tudo certo'],medio:['Amarelo','Erro mediano, talvez não venha'],grave:['Vermelho','Erro que vai ou corre risco de vir'],na:['Não se aplica','']};
const LEVEL_RANK={grave:3,medio:2,ok:1,na:0};
const contractLevel=c=>{if(!c.data.audit)return 'pendente';let w='ok';for(const [k] of AUDIT_CHECKS){const l=c.data.checks?.[k]?.level;if(l&&LEVEL_RANK[l]>LEVEL_RANK[w])w=l}return w};
const contractAuditor=a=>a?.by?.trim()||(a?.byId?userById(a.byId)?.name:'')||'Responsável não registrado';
const contractsOf=m=>admOf('contrato').filter(c=>String(c.data.dataVenda||'').slice(0,7)===m).sort((a,b)=>String(a.data.dataVenda).localeCompare(b.data.dataVenda)||String(a.created_at).localeCompare(b.created_at));
const levelDot=(l,txt)=>`<span class="lv dot-${l||'none'}" title="${esc(LEVELS[l]?.[0]||'Não conferido')}">${txt??''}</span>`;
const checkText=(c,k)=>{const x=c.data.checks?.[k];if(!c.data.audit||!x)return '';return x.note||x.value||(x.level==='na'?'Não se aplica':x.level==='ok'?(k==='flow'?'Sim':'OK'):'')};
const peopleSuggest=()=>[...new Set([...admOf('contrato').flatMap(c=>[c.data.aprovador,c.data.lancamento?.name]),...officePeople().map(u=>u.name)].filter(Boolean).map(x=>String(x).trim().toUpperCase()))].sort();
function oContracts(){const m=view.contractMonth||today().slice(0,7),all=contractsOf(m),filt=view.contractFilter||'all',q=norm(view.contractQuery).trim(),lv=all.map(contractLevel),count=k=>lv.filter(x=>x===k).length;
 const list=all.filter((c,i)=>(filt==='all'||lv[i]===filt)&&(!q||norm(c.data.cliente).includes(q)));
 const chip=(k,label,cls)=>`<button class="lv-filter ${cls}${filt===k?' on':''}" data-action="adm-contract-filter" data-f="${k}" aria-pressed="${filt===k}"><b>${k==='all'?all.length:count(k)}</b>${label}</button>`;
 return (isManager()?sectorTabs('adm'):'')+pageHead('Administrativo','Auditoria de contratos',isManager()?'Painel dos erros de contrato do mês. É só para acompanhar: quem audita registra; não há nada a fazer aqui.':'Registre o contrato e, na auditoria, marque cada item: verde, amarelo ou vermelho.',`<div class="head-actions"><button class="text-btn" data-action="adm-contract-export">${icon('download')}Exportar mês</button>${headBtn('adm-contract-new','Lançar contrato')}</div>`)+admNotice()+`
 ${monthNav(m,'adm-contract-month')}${isManager()?contractDash(m):''}
 <div class="lv-filters">${chip('all','contratos','')}${chip('pendente','aguardando auditoria','pend')}${chip('grave','vermelhos','grave')}${chip('medio','amarelos','medio')}${chip('ok','verdes','ok')}</div>
 <p class="micro">${all.reduce((s,c)=>s+Number(c.data.cotas||0),0)} cotas no mês · ${all.length-count('pendente')} de ${all.length} auditados</p>
 <div class="search">${icon('search')}<input id="contract-search" type="search" value="${esc(view.contractQuery||'')}" placeholder="Buscar cliente" aria-label="Buscar cliente"></div>
 ${list.length?`<div class="table-wrap contract-table-wrap"><table class="contract-table"><thead><tr><th>Cliente</th><th>Aprovador</th><th>Venda</th><th>Turno</th><th>Cotas</th><th>Lançamento</th><th>Auditado</th><th>Data aud.</th>${AUDIT_CHECKS.map(([k,l])=>`<th>${l}</th>`).join('')}</tr></thead><tbody>${list.map(c=>{const d=c.data,a=d.audit;return `<tr data-action="adm-contract-open" data-id="${c.id}" class="row-${contractLevel(c)}"><td class="cl">${esc(d.cliente)}</td><td>${esc(d.aprovador||'')}</td><td>${dateBR(d.dataVenda)}</td><td>${esc(turnoLabel(d.turno))}</td><td class="num">${esc(d.cotas||'')}</td><td>${esc(d.lancamento?.name||'')}</td><td class="contract-audit-status">${a?`<b class="ok-text">SIM</b><small>${esc(contractAuditor(a))}</small>`:'<span class="pending-text">NÃO</span>'}</td><td>${a?dateBR(a.date):''}</td>${AUDIT_CHECKS.map(([k])=>{const l=a?d.checks?.[k]?.level:null;return `<td class="ck ck-${l||'none'}">${esc(checkText(c,k))}</td>`}).join('')}</tr>`}).join('')}</tbody></table></div>
 <div class="contract-cards">${list.map(c=>{const d=c.data,l=contractLevel(c);return `<button class="contract-card lvl-${l}" data-action="adm-contract-open" data-id="${c.id}"><span class="grow"><strong>${esc(d.cliente)}</strong><small>${dateBR(d.dataVenda)} · ${esc(turnoLabel(d.turno))} · ${plural(Number(d.cotas||0),'cota','cotas')} · lançado por ${esc(d.lancamento?.name||'—')}</small>${d.audit?`<small>Auditoria por ${esc(contractAuditor(d.audit))}</small>`:''}<span class="lv-row">${d.audit?AUDIT_CHECKS.map(([k,lb])=>`<span class="lv-item">${levelDot(d.checks?.[k]?.level)}${lb}</span>`).join(''):'<span class="pending-text">Aguardando auditoria</span>'}</span></span>${icon('chevron','chevron')}</button>`}).join('')}</div>`
 :`<div class="empty">${icon('file')}${all.length?'Nenhum contrato neste filtro.':`Nenhum contrato lançado em ${monthLabel(m).toLowerCase()}.`}</div>`}
 <datalist id="people-list">${peopleSuggest().map(n=>`<option value="${esc(n)}">`).join('')}</datalist>`}
// Quem pode aprovar ou lançar contrato: todo o administrativo e a gestão.
const contractPeople=()=>db.users.filter(u=>['gestor',...OFFICE_ROLES].includes(u.role)&&u.active&&!u.archived&&!u.pending).sort(byName);
function personSelect(name,cur,ph){const ppl=contractPeople(),curName=cur?.name||'',hit=ppl.find(u=>u.id===cur?.id)||ppl.find(u=>u.name.toUpperCase()===String(curName).toUpperCase());return `<select name="${name}" required><option value="">${ph}</option>${ppl.map(u=>`<option value="${u.id}" ${hit?.id===u.id?'selected':''}>${esc(u.name)} · ${esc(ROLE_NAMES[u.role])}</option>`).join('')}${curName&&!hit?`<option value="name:${esc(curName)}" selected>${esc(curName)} (registro antigo)</option>`:''}</select>`}
function pickPerson(v){if(!v)return null;if(v.startsWith('name:'))return {name:v.slice(5),id:null};const u=userById(v);return u?{name:u.name.toUpperCase(),id:u.id}:null}
function contractDialog(c){const d=c?.data||{dataVenda:today(),turno:spHour()<15?'DIURNO':'NOTURNO',cotas:1,lancamento:{name:me().name.toUpperCase(),id:authId}};
 openModal(modalHead(c?'Editar contrato':'Lançar contrato')+`<form id="adm-form" data-kind="contrato" data-id="${c?.id||''}" autocomplete="off"><label class="field"><span>Cliente</span><input name="cliente" required maxlength="140" value="${esc(d.cliente||'')}"></label>
 <label class="field"><span>Responsável pelo lançamento</span>${personSelect('lancamento',d.lancamento,'Escolha quem lançou')}</label><label class="field"><span>Aprovador</span>${personSelect('aprovador',d.aprovador?{name:d.aprovador,id:d.aprovadorId}:null,'Escolha quem aprovou')}</label>
 <div class="field-grid">${dateInput('dataVenda',d.dataVenda,'Data da venda',true)}<label class="field"><span>Quantidade de cotas</span><input name="cotas" type="number" min="1" max="99" required value="${esc(d.cotas||1)}"></label></div>

 <div class="field"><span>Turno</span><div class="role-pick"><label class="radio-card"><input type="radio" name="turno" value="DIURNO" ${d.turno!=='NOTURNO'?'checked':''}><span><strong>Diurno</strong></span></label><label class="radio-card"><input type="radio" name="turno" value="NOTURNO" ${d.turno==='NOTURNO'?'checked':''}><span><strong>Noturno</strong></span></label></div></div>
 <datalist id="people-list-d">${peopleSuggest().map(n=>`<option value="${esc(n)}">`).join('')}</datalist><p class="form-error" role="alert"></p><button class="button" type="submit">Salvar</button></form>`)}
function contractView(c){const d=c.data,a=d.audit,l=contractLevel(c),own=d.lancamento?.id===authId&&!isManager();
 openModal(modalHead(esc(d.cliente))+`<div class="contract-head lvl-${l}"><span>${l==='pendente'?'Aguardando auditoria':`Auditado em ${dateBR(a.date)}`}</span>${l!=='pendente'?`<b>${LEVELS[l][0]}</b>`:''}</div>
 <dl class="order-facts contract-facts"><div><dt>Aprovador</dt><dd>${esc(d.aprovador||'—')}</dd></div><div><dt>Data da venda</dt><dd>${dateBR(d.dataVenda)}</dd></div><div><dt>Turno</dt><dd>${esc(turnoLabel(d.turno))}</dd></div><div><dt>Cotas</dt><dd>${esc(d.cotas||'—')}</dd></div><div><dt>Lançamento</dt><dd>${esc(d.lancamento?.name||'—')}</dd></div>${a?`<div><dt>Responsável pela auditoria</dt><dd>${esc(contractAuditor(a))}</dd></div>`:''}</dl>
 ${a?`<div class="check-list-view">${AUDIT_CHECKS.map(([k,lb])=>{const x=d.checks?.[k]||{};return `<div class="ckv ck-${x.level||'none'}"><strong>${lb}</strong><span>${esc(checkText(c,k)||'—')}</span></div>`}).join('')}</div>`:''}
 
 <div class="dialog-actions"><button class="button" data-action="adm-contract-audit" data-id="${c.id}">${icon('check')}${a?'Editar auditoria':'Auditar contrato'}</button><button class="button outline" data-action="adm-contract-edit" data-id="${c.id}">${icon('edit')}Editar dados</button><button class="button outline" data-action="adm-history" data-id="${c.id}">${icon('history')}Histórico</button><button class="small-link danger-text" data-action="adm-contract-del" data-id="${c.id}">Excluir contrato</button></div>`)}
function auditDialog(c){const d=c.data,ck=d.checks||{};
 openModal(modalHead('Auditar contrato')+`<p class="subtitle">${esc(d.cliente)} · ${dateBR(d.dataVenda)} · ${plural(Number(d.cotas||0),'cota','cotas')} · lançado por ${esc(d.lancamento?.name||'—')}</p><form id="adm-form" data-kind="contrato-auditoria" data-id="${c.id}" autocomplete="off">
 ${AUDIT_CHECKS.map(([k,lb])=>{const x=ck[k]||{level:'ok'},opts=['ok','medio','grave',...(k==='boletos'||k==='flow'?['na']:[])];return `<fieldset class="audit-check"><legend>${lb}</legend><div class="lv-pick">${opts.map(o=>`<label class="lv-opt lv-${o}"><input type="radio" name="lv-${k}" value="${o}" ${x.level===o?'checked':''}><span>${LEVELS[o][0]}</span></label>`).join('')}</div>${k==='boletos'?`<div class="quick-vals">${['OK','ONLINE'].map(v=>`<label><input type="radio" name="val-${k}" value="${v}" ${(x.value||'OK')===v?'checked':''}><span>${v}</span></label>`).join('')}</div>`:''}${k==='flow'?`<div class="quick-vals">${['SIM','NÃO - MANUAL'].map(v=>`<label><input type="radio" name="val-${k}" value="${v}" ${(x.value||'SIM')===v?'checked':''}><span>${v}</span></label>`).join('')}</div>`:''}<input name="note-${k}" maxlength="400" placeholder="Descreva o erro (obrigatório no amarelo e no vermelho)" value="${esc(x.note||'')}"></fieldset>`}).join('')}
 <p class="micro">Verde: tudo certo · Amarelo: erro mediano, talvez não venha · Vermelho: erro que vai ou corre muito risco de ser pontuado para a sala.</p>
 <p class="form-error" role="alert"></p><button class="button" type="submit">${icon('check')}Salvar auditoria</button></form>`)}
function exportContracts(){const m=view.contractMonth||today().slice(0,7),rows=contractsOf(m);if(!rows.length){toast('Nenhum contrato neste mês.');return}const cell=csvCell;
 const head=['CLIENTE','APROVADOR','DATA DA VENDA','TURNO','QUANT. COTAS','RESPONSÁVEL DO LANÇAMENTO','AUDITADO','DATA DA AUDITORIA','ERRO','BOLETOS','DOCUMENTAÇÃO UAU','CRM','FLOW','GRAVIDADE'];
 const csv=[head.map(cell).join(';'),...rows.map(c=>{const d=c.data,a=d.audit;return [d.cliente,d.aprovador,dateBR(d.dataVenda),d.turno||'',d.cotas,d.lancamento?.name,a?'SIM':'NÃO',a?dateBR(a.date):'',checkText(c,'erro'),checkText(c,'boletos'),checkText(c,'uau'),checkText(c,'crm'),checkText(c,'flow'),{pendente:'',ok:'VERDE',medio:'AMARELO',grave:'VERMELHO'}[contractLevel(c)]].map(cell).join(';')})].join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'}));a.download=`auditoria-contratos-${m}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);toast('Planilha do mês exportada.')}

document.addEventListener('input',e=>{if(e.target.id!=='contract-search')return;const pos=e.target.selectionStart;view.contractQuery=e.target.value;render();const f=document.getElementById('contract-search');if(f){f.focus();f.setSelectionRange(pos,pos)}});
// Logo do recibo (GAV Hotéis e Resorts, azul sobre branco), embutida para o recibo abrir em qualquer janela.
const RECEIPT_LOGO='data:image/jpeg;base64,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2W7PCZ4uGSqftJe0b1D0g08suH2yw41W260xGGCasp5+9LS4u94smaCdyeuwVgnBTxE33iW0vumSZDbbfbK6ju0lvay2tkbE9jYonh2z3OO+8hHj5Bb5+TKP/qkH8mP6l7ooY4GckbGxt/JaNgs9VWQVDTkhyuJve/0WKCCWIjNJcdLKPPHRq/mejOjMd4wWmqXXeS4xRy10NH7THR04DnvfIC0taCWtZu4be+fNQEz/ALR7UPUvTC74ZfbBjE8VzpXUk1e2kk7wNcNi9rTIWB48nAdD1ABAVwixyfTfEqq8fK82LWWa683P7dJb4XT83rzlvNv8d19pKyCBgEkOYg3vfVJ6eWV12SWB5KuHsv8AQjJ5NS5NSbhbqm243R0EsFHUVEZYK6WXZvze+3MxreYlw6b7D12sozPFKDPMRveN3Vr32270U1BUiM8r+7kYWO5T5HZx2PkdlzKLWq6x9XNxiLdOxZYIGwR8MaqkPLcF1P4HNZqe5RMnoKqhqHi23psJdRXGEggjf6Lg5h96Mnmbv5EArmdceOLU3iRxmnw+vpbdb7bUTRmWhsdNKH1sgduxruZ7yRzbENbt1A8dgrmbna6K90E9DcaOCvop28ktNVRNkjkb6Oa4EEfWsfxTSfCMErJKvGsNx/HquRvI+e1WuCle4ehdG0EhTAxeN2WSaEF7ditA0D23bHJZp5KKvZx8K160ast2zXMKOS2ZHfIW0tNbJm7S0lIHB5Mo/FfI4NPJ4tDG79SQ2QXFM0u4bdTwBuTjld0H6B62kvBAIII3B8ioWWqfNP7Q/e48OSkWQtji4TVTn2d+jeJa16w3605laW3m10thlqo6d0r4wJe/gYHbsIO4a923XzXBZLZ8j4DeK2GemjdUxWmp9qoJJ2+7cLdLzMI3223LC+MkfRe123grpYaWGn37qGOLfx5Ggb/ck1NDUbd7EyXbw52g7fepY4y50rnOZdjhbLf6ei0Bh4DAA6zgb3suHwXNbTqNh9oyex1HtVpulMypp5PA8rh4OHk4HcEeRBC51flrGsaGtAa0dAANgF+lXTa5tspYXtqqUuD5p/8AbSw0bdReKncf9nMrrV6m0sLJTI2GNsh6l4aAT9q9qkq+s9te1+W1hbe61Kan9maW3vcrQ3GtqlmOkWhdbfMGpKma+msgh9qp6T2kUUW5fJM9ha5vLszk3cNgZAq+Mw7SbUfPNM7zh98seMVkd0o30U9eaOTvOV42LwwyFnOPEHl2BAO3RXALHK7TfErndxdazFrLV3QO5/bZ7fC+fm9ect5t/tWSkq4IGZZYsxBve+q8TwSyuux9h0VZfZm6BZNd9YKDUmrt1Tb8ZstPUGmrJ4yxlbPLE+EMj3+m0Nke4uG4BaB4lWroi162rdWy8VwtyAWangFOzIDdERFoLZREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREX/2Q==';
document.addEventListener('change',e=>{
 if(e.target.name==='assignees'){
  const picker=e.target.closest('.task-assignees');
  if(picker)updateTaskAssignees(picker);
 }
 if(e.target.name!=='tmode')return;
 for(const mode of ['agenda','dates','pontual']){
  const panel=document.getElementById('t-'+mode);
  if(panel)panel.hidden=panel.disabled=mode!==e.target.value;
 }
});

/* ---------- Painel de contratos da gestão (só para ver: não há ação sobre os erros) ---------- */
const LV_COLORS={ok:'#3f9a6e',medio:'#e0a526',grave:'#c8443d'};
const seenKey=(what='contratos')=>`gav-${what}-visto:${authId}`;
const contractsSeenAt=()=>{try{return localStorage.getItem(seenKey())||''}catch(e){return ''}};
function markContractsSeen(){if(!isManager())return;try{localStorage.setItem(seenKey(),new Date().toISOString())}catch(e){}}
// Chamados: a gestão só é avisada de chamado novo; o resto é acompanhamento.
const ticketsSeenAt=()=>{try{return localStorage.getItem(seenKey('chamados'))||''}catch(e){return ''}};
const newTickets=()=>{const seen=ticketsSeenAt();return admOf('chamado').filter(x=>String(x.created_at||'')>seen)};
function markTicketsSeen(){if(!isManager())return;try{localStorage.setItem(seenKey('chamados'),new Date().toISOString())}catch(e){}}
// Erros (amarelo/vermelho) auditados depois da última vez que a gestão abriu os contratos.
const newContractErrors=()=>{const seen=contractsSeenAt();return admOf('contrato').filter(c=>{const l=contractLevel(c);return (l==='grave'||l==='medio')&&String(c.updated_at||'')>seen})};
function contractDash(m){const cs=contractsOf(m),aud=cs.filter(c=>c.data.audit),k=l=>aud.filter(c=>contractLevel(c)===l).length,pct=n=>aud.length?Math.round(n/aud.length*100):0;
 const months=[...Array(6)].map((_,i)=>shiftMonth(m,i-5)),series=months.map(mm=>{const a=contractsOf(mm).filter(c=>c.data.audit);return {mm,ok:a.filter(c=>contractLevel(c)==='ok').length,medio:a.filter(c=>contractLevel(c)==='medio').length,grave:a.filter(c=>contractLevel(c)==='grave').length}});
 const max=Math.max(1,...series.map(x=>x.ok+x.medio+x.grave)),W=600,H=210,top=22,base=H-28,bw=46,step=W/6,y=v=>v/max*(base-top);
 const bars=series.map((x,i)=>{const cx=step*i+step/2,parts=[['ok',x.ok],['medio',x.medio],['grave',x.grave]].filter(p=>p[1]);let acc=0;const tot=x.ok+x.medio+x.grave,lbl=monthLabel(x.mm).split(' ')[0].slice(0,3);
  return parts.map(([l,v],j)=>{const h=y(v),r=`<rect x="${cx-bw/2}" y="${base-acc-h+(acc?2:0)}" width="${bw}" height="${Math.max(0,h-(acc?2:0))}" rx="${j===parts.length-1?4:0}" fill="${LV_COLORS[l]}"><title>${monthLabel(x.mm)}: ${v} ${LEVELS[l][0].toLowerCase()}${v===1?'':'s'}</title></rect>`;acc+=h;return r}).join('')+`<text x="${cx}" y="${base-acc-6}" text-anchor="middle" class="ch-val">${tot||''}</text><text x="${cx}" y="${H-8}" text-anchor="middle" class="ch-axis${x.mm===m?' cur':''}">${lbl}</text>`}).join('');
 const items=AUDIT_CHECKS.map(([kk,lb])=>({lb,medio:aud.filter(c=>c.data.checks?.[kk]?.level==='medio').length,grave:aud.filter(c=>c.data.checks?.[kk]?.level==='grave').length})),imax=Math.max(1,...items.map(x=>x.medio+x.grave));
 const people=[...new Set(cs.map(c=>c.data.lancamento?.name||'—'))].map(n=>{const a=aud.filter(c=>(c.data.lancamento?.name||'—')===n);return {n,total:cs.filter(c=>(c.data.lancamento?.name||'—')===n).length,ok:a.filter(c=>contractLevel(c)==='ok').length,medio:a.filter(c=>contractLevel(c)==='medio').length,grave:a.filter(c=>contractLevel(c)==='grave').length}}).sort((a,b)=>b.grave-a.grave||b.medio-a.medio||b.total-a.total);
 const recent=aud.filter(c=>['grave','medio'].includes(contractLevel(c))).sort((a,b)=>String(b.updated_at).localeCompare(a.updated_at)).slice(0,8);
 return `<section class="cdash"><div class="cdash-stats"><div><small>Contratos</small><strong>${cs.length}</strong><span>${cs.reduce((s,c)=>s+Number(c.data.cotas||0),0)} cotas · ${aud.length} auditados</span></div>${['ok','medio','grave'].map(l=>`<div class="st-${l}"><small>${levelDot(l)}${LEVELS[l][0]}</small><strong>${k(l)}</strong><span>${pct(k(l))}% dos auditados</span></div>`).join('')}</div>
 <div class="shift-split">${[['DIURNO','Diurno','sun'],['NOTURNO','Noturno','moon']].map(([k,l,ic])=>{const cc=cs.filter(c=>(c.data.turno||'')===k),aa=cc.filter(c=>c.data.audit),q=lv=>aa.filter(c=>contractLevel(c)===lv).length,items=AUDIT_CHECKS.map(([kk,lb])=>({lb,n:aa.filter(c=>['medio','grave'].includes(c.data.checks?.[kk]?.level)).length})).filter(x=>x.n);return `<div class="shift-box"><div class="sb-head">${icon(ic)}<strong>${l}</strong></div><div class="sb-nums"><div><small>Contratos</small><b>${cc.length}</b></div><div><small>Cotas lançadas</small><b>${cc.reduce((a,c)=>a+Number(c.data.cotas||0),0)}</b></div><div><small>Auditados</small><b>${aa.length}/${cc.length}</b></div></div><p class="sb-lv"><span>${levelDot('grave')}${q('grave')} vermelhos</span><span>${levelDot('medio')}${q('medio')} amarelos</span><span>${levelDot('ok')}${q('ok')} verdes</span></p>${items.length?`<p class="sb-items">Erros em: ${items.map(x=>`${x.lb} (${x.n})`).join(' · ')}</p>`:''}</div>`}).join('')}</div>${cs.some(c=>!c.data.turno)?`<p class="micro">${plural(cs.filter(c=>!c.data.turno).length,'contrato sem turno','contratos sem turno')} no mês (lançados quando o campo não existia).</p>`:''}
 <div class="cdash-grid"><figure class="chart-card"><figcaption><strong>Contratos auditados por mês</strong><span class="legend">${['ok','medio','grave'].map(l=>`<span>${levelDot(l)}${LEVELS[l][0]}</span>`).join('')}</span></figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Contratos auditados por mês, por cor">${[0.5,1].map(f=>`<line x1="0" x2="${W}" y1="${base-(base-top)*f}" y2="${base-(base-top)*f}" class="ch-grid"/>`).join('')}<line x1="0" x2="${W}" y1="${base}" y2="${base}" class="ch-base"/>${bars}</svg>
 <table class="sr-only"><thead><tr><th>Mês</th><th>Verdes</th><th>Amarelos</th><th>Vermelhos</th></tr></thead><tbody>${series.map(x=>`<tr><td>${monthLabel(x.mm)}</td><td>${x.ok}</td><td>${x.medio}</td><td>${x.grave}</td></tr>`).join('')}</tbody></table></figure>
 <figure class="chart-card"><figcaption><strong>Onde estão os erros em ${monthLabel(m).split(' ')[0].toLowerCase()}</strong><span class="legend">${['medio','grave'].map(l=>`<span>${levelDot(l)}${LEVELS[l][0]}</span>`).join('')}</span></figcaption><div class="hbars">${items.map(x=>`<div class="hbar"><span class="hbar-l">${x.lb}</span><span class="hbar-t">${x.medio?`<i style="width:${x.medio/imax*100}%;background:${LV_COLORS.medio}" title="${x.lb}: ${x.medio} amarelo(s)"></i>`:''}${x.grave?`<i style="width:${x.grave/imax*100}%;background:${LV_COLORS.grave}" title="${x.lb}: ${x.grave} vermelho(s)"></i>`:''}</span><span class="hbar-v">${x.medio+x.grave?`${x.medio?`<b class="t-medio">${x.medio}</b>`:''}${x.medio&&x.grave?' · ':''}${x.grave?`<b class="t-grave">${x.grave}</b>`:''}`:'<span class="muted">0</span>'}</span></div>`).join('')}</div></figure></div>
 ${people.length?`<div class="section-title"><h2>Por responsável pelo lançamento</h2></div><div class="table-wrap"><table class="count-table people-table"><thead><tr><th>Responsável</th><th>Contratos</th><th>Verdes</th><th>Amarelos</th><th>Vermelhos</th></tr></thead><tbody>${people.map(x=>`<tr><td>${esc(x.n)}</td><td>${x.total}</td><td>${x.ok}</td><td>${x.medio?`<b class="t-medio">${x.medio}</b>`:'0'}</td><td>${x.grave?`<b class="t-grave">${x.grave}</b>`:'0'}</td></tr>`).join('')}</tbody></table></div>`:''}
 ${recent.length?`<div class="section-title"><h2>Erros do mês</h2><small>${recent.length}</small></div><div class="adm-list">${recent.map(c=>{const l=contractLevel(c),its=AUDIT_CHECKS.filter(([kk])=>['medio','grave'].includes(c.data.checks?.[kk]?.level));return `<button class="contract-card lvl-${l}" data-action="adm-contract-open" data-id="${c.id}"><span class="grow"><strong>${esc(c.data.cliente)}</strong><small>${its.map(([kk,lb])=>`${lb}: ${esc(c.data.checks[kk].note||'')}`).join(' · ')}</small><small>Lançado por ${esc(c.data.lancamento?.name||'—')} · auditado em ${dateBR(c.data.audit.date)}</small></span>${icon('chevron','chevron')}</button>`}).join('')}</div>`:''}
 <div class="section-title"><h2>Todos os contratos do mês</h2></div></section>`}
// Cadastro: confere as senhas enquanto a pessoa digita.
document.addEventListener('input',e=>{const f=e.target.closest?.('#signup-form');if(!f||!['password','password2'].includes(e.target.name))return;const a=f.querySelector('[name=password]').value,b=f.querySelector('[name=password2]').value,el=document.getElementById('su-match');if(!el)return;
 el.className='su-match'+(b?a===b&&!pwProblem(a)?' ok':' bad':'');el.textContent=!b?'':pwProblem(a)?pwProblem(a):a===b?'As senhas conferem.':'As senhas ainda não conferem.'});
// Garçom: esconde o conteúdo quando o app perde o foco (lista de apps abertos, troca de janela).
{const guard=on=>{if(typeof isWaiter==='function'&&isWaiter())document.body?.classList.toggle('privacy',on)};
 document.addEventListener('visibilitychange',()=>guard(document.visibilityState==='hidden'));
 window.addEventListener?.('blur',()=>guard(true));window.addEventListener?.('focus',()=>guard(false));window.addEventListener?.('pagehide',()=>guard(true));window.addEventListener?.('pageshow',()=>guard(false));
 // Logo já carregada para a tela preta aparecer na hora; tecla de captura no computador também apaga a tela.
 try{const img=new Image();img.src='icons/brand-logo.png'}catch{}
 document.addEventListener('keydown',e=>{if(e.key==='PrintScreen'||(e.metaKey&&e.shiftKey&&/^[345s]$/i.test(e.key))){guard(true);setTimeout(()=>guard(false),1500)}})}

// Contagem do salão: a gestão corrige a quantidade de um item específico (fica no histórico da contagem).
function countQtyDialog(key,item){const c=counts[key];if(!c)return;const it=(c.items||[]).find(x=>x.name===item),hist=(c.history||[]).filter(h=>h.status==='gestao'&&countCanon(h.item)===item).slice().reverse();
 openModal(modalHead('Corrigir item')+`<p class="subtitle"><b>${esc(item)}</b><br>Balanço ${c.shift==='NOITE'?'da noite':'do dia'} de ${dateBR(c.date)} · por ${esc(c.waiter_name||'')}</p>
 <form id="adm-form" data-kind="count-item" data-key="${esc(key)}" data-item="${esc(item)}" autocomplete="off">
 <div class="field-grid"><div class="field"><span>Valor atual</span><div class="qty-now">${it?.qty??'–'}</div></div><label class="field"><span>Valor correto</span><input name="qty" type="number" min="0" max="1000000" step="1" inputmode="numeric" required value="${it?.qty??''}" autofocus></label></div>
 <label class="field"><span>Motivo <em>(opcional)</em></span><input name="reason" maxlength="200" placeholder="Ex.: garçom digitou 10 em vez de 12"></label>
 <p class="micro">A mudança atualiza a conferência do freezer e fica registrada no histórico do Salão.</p>
 <p class="form-error" role="alert"></p><button class="button" type="submit">Salvar correção</button></form>
 ${hist.length?`<div class="section-title"><h2>Ajustes deste item</h2></div><div class="history">${hist.map(h=>`<p><span>${h.from??'–'} → <b>${h.to}</b>${h.reason?' · '+esc(h.reason):''}</span><small>${esc(h.by||'')} · ${dateBR(h.at)} às ${timeOf(h.at)}</small></p>`).join('')}</div>`:''}`)}

/* ---------- Itens renomeados: as contagens antigas seguem o nome novo ---------- */
function countCanon(n){const r=db.countRenames||{};let x=n,g=0;while(r[x]&&r[x]!==x&&g++<30)x=r[x];return x}
function canonItems(items){if(!Array.isArray(items))return items;const out=[],seen=new Map();
 for(const it of items){const n=countCanon(it.name),row=n===it.name?it:{...it,name:n,_orig:it._orig||it.name};
  if(seen.has(n)){const k=seen.get(n);if(out[k]._orig&&!row._orig)out[k]=row}else{seen.set(n,out.length);out.push(row)}}
 return out}
function canonCount(c){if(!c)return c;if(Array.isArray(c.items))c.items=canonItems(c.items);if(c.correction&&Array.isArray(c.correction.items))c.correction.items=canonItems(c.correction.items);return c}
function normalizeCounts(){if(!db.countRenames||!Object.keys(db.countRenames).length)return;for(const c of Object.values(counts))canonCount(c);for(const c of Object.values(liveCounts||{}))canonCount(c);}
{const l0=loadCounts;loadCounts=async function(...a){const out=await l0.apply(this,a);try{normalizeCounts()}catch(e){}return out}}

/* ---------- Notificações no aparelho (Web Push) ---------- */
// O aparelho se inscreve (permissão do navegador + service worker) e fica ligado a quem está logado.
// O banco põe os avisos na fila e a função gav-push do Supabase entrega, mesmo com o app fechado.
const PUSH_GO=['day-summary','management-notice','profile','o-tasks','o-cash','o-orders','o-contracts','o-tickets','g-asgs','g-fixes','g-counts','g-home','w-home','home'];
let pushInfo={state:'checking'},pushRegP=null,pushKickTimer=null,pendingGo=null,pushEditPending=false;
const pushSupported=()=>typeof window!=='undefined'&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const pushIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const pushStandalone=()=>!!(window.matchMedia?.('(display-mode: standalone)')?.matches||navigator.standalone);
const pushDbMissing=e=>/^(42883|PGRST202)$/.test(e?.code||'')||/schema cache/i.test(e?.message||'');
function pushKey(s){const t=atob(String(s).replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((String(s).length+3)%4)),o=new Uint8Array(t.length);for(let i=0;i<t.length;i++)o[i]=t.charCodeAt(i);return o}
function sameKey(a,b){if(!a||!b)return false;a=new Uint8Array(a);return a.length===b.length&&a.every((v,i)=>v===b[i])}
function pushReg(){
 if(!('serviceWorker' in navigator))return Promise.resolve(null);
 if(!pushRegP)pushRegP=navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).catch(()=>{pushRegP=null;return null});
 return pushRegP;
}
async function pushSub(){const reg=await pushReg();return reg?await reg.pushManager.getSubscription():null}
const pushSave=sub=>{const j=sub.toJSON();return sb.rpc('gav_push_device',{p_op:'subscribe',p_endpoint:j.endpoint,p_p256dh:j.keys?.p256dh,p_auth:j.keys?.auth})};
const pushSettings=(data,state='on')=>({state,daily:data?.daily!==false,time:/^\d\d:\d\d$/.test(data?.time||'')?data.time:'07:30',devices:Number(data?.devices)||0});
async function pushRefresh(){
 const actor=me()?.id;
 if(!actor)return pushInfo;
 if(!pushSupported())return pushInfo={state:pushIOS()&&!pushStandalone()?'ios':'unsupported'};
 if(Notification.permission==='denied')return pushInfo={state:'denied'};
 if(Notification.permission!=='granted')return pushInfo={state:'off'};
 try{
  const reg=await pushReg();
  if(me()?.id!==actor)return pushInfo;
  if(!reg)return pushInfo={state:'unavailable'};
  const sub=await reg.pushManager.getSubscription();
  if(me()?.id!==actor)return pushInfo;
  if(!sub)return pushInfo={state:'off'};
  const {data,error}=await sb.rpc('gav_push_device',{p_op:'status',p_endpoint:sub.endpoint});
  if(me()?.id!==actor)return pushInfo;
  if(error)return pushInfo={state:pushDbMissing(error)?'nodb':'unavailable'};
  return pushInfo=pushSettings(data,data?.here?'on':'off');
 }catch(e){if(me()?.id===actor)pushInfo={state:'unavailable'};return pushInfo}
}
async function pushEnable(){
 if(!pushSupported()){toast(pushIOS()?'No iPhone, adicione o GAV à Tela de Início e abra por lá.':'Este navegador não recebe notificações.');return}
 const actor=me()?.id;if(!actor)return;
 try{const perm=await Notification.requestPermission();
 if(me()?.id!==actor)return;
 if(perm!=='granted'){toast(perm==='denied'?'As notificações foram bloqueadas. Libere nas configurações do navegador.':'As notificações não foram ativadas.');await pushRefresh();render();return}
 const reg=await pushReg();if(!reg)throw new Error('sw');
  const {data,error}=await sb.functions.invoke('gav-push',{body:{op:'key'}});
  if(error||!data?.key){toast('As notificações ainda não foram configuradas no servidor. Avise a gestão.');return}
  const key=pushKey(data.key);let sub=await reg.pushManager.getSubscription();
  if(sub&&!sameKey(sub.options?.applicationServerKey,key)){await sub.unsubscribe().catch(()=>{});sub=null}
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  if(me()?.id!==actor)return;
  const r=await pushSave(sub);if(me()?.id!==actor)return;if(r.error){toast(pushDbMissing(r.error)?'Falta atualizar o banco: execute supabase/notificacoes.sql.':'Não foi possível ativar: '+r.error.message);return}
  pushInfo=pushSettings(r.data);toast('Notificações ativadas neste aparelho.');document.querySelector('.push-cta')?.remove();render();
  await sb.rpc('gav_push_device',{p_op:'test',p_endpoint:sub.endpoint});pushKick(300)}
 catch(e){toast('Não foi possível ativar as notificações neste aparelho.')}}
async function pushDisable(){
 try{
  const sub=await pushSub();
  if(sub){
   const {error}=await sb.rpc('gav_push_device',{p_op:'unsubscribe',p_endpoint:sub.endpoint});
   if(error)throw error;
   await sub.unsubscribe().catch(()=>{});
  }
  pushInfo={state:'off'};toast('Notificações desativadas neste aparelho.');render();
 }catch(e){toast('Não foi possível desativar. Confira a conexão e tente de novo.')}
}
async function pushTest(){
 try{
  const sub=await pushSub();
  if(!sub){toast('Ative as notificações neste aparelho primeiro.');return}
  const {error}=await sb.rpc('gav_push_device',{p_op:'test',p_endpoint:sub.endpoint});
  if(error)throw error;
  pushKick(200);toast('Teste solicitado para este aparelho.');
 }catch(e){toast('Não foi possível solicitar o teste. Confira se os avisos estão ativados neste aparelho.')}
}
async function setPushDaily(change){
 if(pushEditPending)return false;
 pushEditPending=true;
 const actor=me()?.id;
 try{
  const {data,error}=await sb.rpc('gav_push_device',{p_op:'daily',...change});
  if(error)throw error;
  if(me()?.id!==actor)return false;
  pushInfo=pushSettings(data);
  toast(pushInfo.daily?`Resumo do dia às ${pushInfo.time}, horário de Brasília.`:'Resumo do dia desativado.');
  return true;
 }catch(e){toast('Não foi possível salvar a preferência. Tente de novo.');return false}
 finally{pushEditPending=false}
}
// Entrega na hora o que acabou de entrar na fila (o agendador do banco também entrega a cada minuto).
function pushKick(ms=1200){if(pushInfo.state==='nodb')return;clearTimeout(pushKickTimer);pushKickTimer=setTimeout(()=>{try{sb.functions?.invoke('gav-push',{body:{op:'run'}}).catch(()=>{})}catch(e){}},ms)}
{const s0=admSave;admSave=async function(...a){const r=await s0.apply(this,a);if(r)pushKick();return r}}
// Ao sair, este aparelho deixa de receber os avisos de quem saiu.
{const o0=signOutLocal;signOutLocal=async function(...a){
 const remove=async()=>{
  if(!pushSupported())return;
  const sub=await pushSub();
  if(!sub)return;
  const tasks=[sub.unsubscribe()];
  if(me())tasks.push(sb.rpc('gav_push_device',{p_op:'unsubscribe',p_endpoint:sub.endpoint}));
  await Promise.allSettled(tasks);
 };
 await Promise.race([remove().catch(()=>{}),new Promise(r=>setTimeout(r,1500))]);
 clearTimeout(pushKickTimer);pushInfo={state:'checking'};
 return o0.apply(this,a);
}}
// Tocar na notificação abre a tela certa após o login.
function runAction(go){if(!go)return;const t=document.createElement('button');t.dataset.action=go;t.hidden=true;document.body.append(t);t.click();t.remove()}
async function goFromPush(go){
 if(!PUSH_GO.includes(go))return false;
 if(!me()){pendingGo=go;return false}
 if(document.querySelector('.dialog'))closeModal();
 if(go==='day-summary'){navigate(startPage());showDay(true)}
 else if(go==='management-notice'){navigate('profile');await loadNotices();if(view.page==='profile'&&me()){render();showNotices(null,true)}}
 else runAction(go);
 return true;
}
try{
 const url=new URL(location.href),go=url.searchParams.get('go');
 if(PUSH_GO.includes(go)){pendingGo=go;url.searchParams.delete('go');window.gavHistory?.replaceState?.(null,'',url)}
}catch(e){}
try{navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.gavGo)void goFromPush(e.data.gavGo)})}catch(e){}
function pushCard(){const s=pushInfo.state,box=(body,tone='')=>`<div class="push-card ${tone}" id="push-card"><div class="push-head">${icon('bell')}<strong>Notificações</strong>${s==='on'?'<span class="chip done">Ativadas</span>':''}</div>${body}</div>`;
 if(s==='on')return box(`<p>Este aparelho recebe os avisos: tarefas novas, transferências, respostas${isManager()?', pagamentos, pedidos, cadastros e correções':''}.</p><div class="push-daily"><label><input type="checkbox" data-action="adm-push-daily"${pushInfo.daily?' checked':''}><span>Resumo do dia</span></label><label class="push-time${pushInfo.daily?'':' off'}"><span>às</span><input type="time" data-push-time value="${esc(pushInfo.time||'07:30')}" step="60" aria-label="Horário do resumo do dia (Brasília)"${pushInfo.daily?'':' disabled'}></label></div><div class="push-actions"><button class="button outline" data-action="adm-push-test">Enviar um teste</button><button class="text-btn" data-action="adm-push-off">Desativar neste aparelho</button></div>`,'on');
 if(s==='off')return box(`<p>Receba no celular ou no computador, mesmo com o app fechado: tarefas novas, transferências para aceitar${isManager()?', pagamentos para transferir, pedidos com pendência, cadastros e correções de contagem':''} e um resumo do dia no horário que você escolher.</p><button class="button" data-action="adm-push-on">${icon('bell')}Ativar notificações</button>`);
 if(s==='denied')return box('<p>As notificações estão bloqueadas neste navegador. Para liberar, toque no cadeado ao lado do endereço do site → Notificações → Permitir. Depois volte aqui.</p>','warn');
 if(s==='ios')return box('<p>No iPhone, as notificações funcionam com o GAV na Tela de Início: abra o site no Safari, toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>. Depois abra o GAV pelo ícone e ative aqui.</p>','warn');
 if(s==='nodb')return box(`<p>As notificações ainda não foram configuradas no servidor.${isManager()?' Execute supabase/notificacoes.sql no Supabase e publique a função gav-push (veja o README).':' Avise a gestão.'}</p>`,'warn');
 if(s==='unavailable')return box('<p>Não foi possível verificar os avisos neste aparelho.</p><button class="button outline" data-action="adm-push-retry">Tentar de novo</button>','warn');
 if(s==='unsupported')return box('<p>Este navegador não recebe notificações. Use o Chrome ou o Edge (Android e computador) ou, no iPhone, o GAV pela Tela de Início.</p>','warn');
 return box('<p class="micro">Verificando…</p>')}
{const p0=profile;profile=function(...a){return p0.apply(this,a).replace('<button class="button soft" data-action="logout">',m=>pushCard()+m)}}
function pushCta(){const s=pushInfo.state;if(s==='off'&&pushSupported()&&Notification.permission==='default')return `<div class="push-cta">${icon('bell')}<div class="grow"><strong>Receba os avisos no celular</strong><span>Tarefas novas e o resumo do dia, mesmo com o app fechado.</span></div><button class="button" data-action="adm-push-on">Ativar</button></div>`;
 if(s==='ios')return `<div class="push-cta">${icon('bell')}<div class="grow"><strong>Quer receber avisos no iPhone?</strong><span>Safari → Compartilhar → Adicionar à Tela de Início. Depois ative no Perfil.</span></div></div>`;return ''}
{const d0=dayContent;dayContent=function(...a){const h=d0.apply(this,a),c=pushCta();return c?h.replace('<div class="day-sec">',c+'<div class="day-sec">'):h}}
// Ao abrir pela notificação, vai direto para a tela (o resumo do dia fica para a próxima abertura).
{const s0=showStart;showStart=async function(){if(pendingGo&&me()){const g=pendingGo;pendingGo=null;await goFromPush(g);pushRefresh().then(()=>{if(view.page==='profile')render()}).catch(()=>{});return}
 if(me()&&pushInfo.state==='checking')await Promise.race([pushRefresh().catch(()=>{}),new Promise(r=>setTimeout(r,2000))]);if(view.page==='profile')render();return s0()}}

// Horário do resumo do dia (notificação): vale para todos os aparelhos da pessoa.
document.addEventListener('change',async e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||!i.hasAttribute('data-push-time'))return;const v=i.value;if(!/^\d\d:\d\d$/.test(v)){i.value=pushInfo.time||'07:30';return}
 i.disabled=true;
 try{if(!await setPushDaily({p_time:v}))i.value=pushInfo.time||'07:30'}
 finally{i.disabled=!pushInfo.daily}
});


/* ---------- Listas (select) no padrão do app ----------
 O campo continua o mesmo (mesmo visual e o mesmo valor no formulário); só a lista que abre é desenhada pelo app,
 no lugar da lista do navegador/sistema (que fica preta, cinza ou diferente em cada aparelho). */
{let pop=null,cur=null;
 const close=(focus)=>{if(!pop)return;pop.remove();pop=null;const s=cur;cur=null;s?.removeAttribute('data-gsel-open');if(focus&&s)try{s.focus({preventScroll:true})}catch(e){}};
 const pick=(s,v)=>{close(true);if(s.value!==v){s.value=v;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))}};
 const ok=s=>s instanceof HTMLSelectElement&&!s.multiple&&!(s.size>1)&&!s.disabled&&!s.closest('[data-native]');
 // const (e não function): declaração de função dentro do bloco vazaria para window.open e quebraria impressão e anexos.
 const open=s=>{close();cur=s;s.setAttribute('data-gsel-open','');pop=document.createElement('div');pop.className='gsel-pop';pop.setAttribute('role','listbox');pop.setAttribute('aria-label',s.labels?.[0]?.querySelector('span')?.textContent||s.getAttribute('aria-label')||'Opções');
  const row=o=>`<button type="button" role="option" class="gsel-opt${o.selected?' on':''}" data-i="${o.index}" aria-selected="${o.selected}"${(o.disabled||o.parentElement.disabled)?' disabled':''}><span>${esc(o.textContent)}</span>${o.selected?icon('check'):''}</button>`;
  pop.innerHTML=[...s.children].map(c=>c.tagName==='OPTGROUP'?`<div class="gsel-grp">${esc(c.label)}</div>${[...c.children].map(row).join('')}`:row(c)).join('');
  (s.closest('.dialog')?document.getElementById('modal-root'):document.body).appendChild(pop);const r=s.getBoundingClientRect(),vh=innerHeight,vw=innerWidth,w=Math.min(Math.max(r.width,200),vw-16),below=vh-r.bottom-12,above=r.top-12,up=below<220&&above>below;
  pop.style.width=w+'px';pop.style.left=Math.max(8,Math.min(r.left,vw-w-8))+'px';pop.style.maxHeight=Math.max(40,Math.min(360,up?above:below))+'px';if(up)pop.style.bottom=(vh-r.top+6)+'px';else pop.style.top=(r.bottom+6)+'px';
  const on=pop.querySelector('.gsel-opt.on:not([disabled])')||pop.querySelector('.gsel-opt:not([disabled])');if(on){on.scrollIntoView({block:'nearest'});on.focus({preventScroll:true})}
  pop.addEventListener('click',e=>{const b=e.target.closest('.gsel-opt');if(b&&!b.disabled)pick(s,s.options[Number(b.dataset.i)].value)});
  pop.addEventListener('keydown',e=>{const l=[...pop.querySelectorAll('.gsel-opt:not([disabled])')],i=l.indexOf(document.activeElement);
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();l[Math.max(0,Math.min(l.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()}else if(e.key==='Home'||e.key==='End'){e.preventDefault();l[e.key==='Home'?0:l.length-1]?.focus()}
   else if(e.key==='Escape'){e.preventDefault();close(true)}else if(e.key==='Tab')close(true);
   else if(e.key.length===1){const k=e.key.toLowerCase(),n=[...l.slice(i+1),...l.slice(0,i+1)].find(b=>b.textContent.trim().toLowerCase().startsWith(k));n?.focus()}})}
 // Mouse: abre a lista do app no lugar da do navegador.
 document.addEventListener('mousedown',e=>{if(pop&&!pop.contains(e.target)&&e.target!==cur)close();const s=e.target;if(!ok(s)||e.button!==0)return;e.preventDefault();if(cur===s){close(true);return}try{s.focus({preventScroll:true})}catch(x){}open(s)},true);
 // Toque (celular): idem, sem abrir a lista do sistema.
 let tY=0;document.addEventListener('touchstart',e=>{tY=e.touches[0]?.clientY||0;if(pop&&!pop.contains(e.target)&&e.target!==cur)close()},{capture:true,passive:true});
 document.addEventListener('touchend',e=>{const s=e.target;if(!ok(s))return;if(Math.abs((e.changedTouches[0]?.clientY||0)-tY)>10)return;e.preventDefault();if(cur===s){close();return}open(s)},{capture:true,passive:false});
 // Teclado: Enter, espaço ou setas abrem a lista do app.
 document.addEventListener('keydown',e=>{const s=e.target;if(pop&&!pop.isConnected)close();if(!ok(s)||pop)return;if([' ','Enter','ArrowDown','ArrowUp','F4'].includes(e.key)||(e.altKey&&e.key==='ArrowDown')){e.preventDefault();open(s)}},true);
 // Rolar a página ou mudar o tamanho da tela fecha a lista (não fica solta no lugar errado).
 document.addEventListener('scroll',e=>{if(pop&&!pop.contains(e.target))close()},true);if(typeof window.addEventListener==='function')window.addEventListener('resize',()=>close())}
