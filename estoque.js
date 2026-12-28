/* ---------- Estoque: administrativo, recreação, bar e limpeza ----------
 Itens cadastrados pela gestão. Cada movimento (baixa, entrada ou balanço) fica em stock_moves e o banco calcula o saldo.
 O administrativo registra baixas e entradas; a gestão também faz balanços e monta o pedido do mês. */
Object.assign(icons,{cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.6l2.4 11.2h11.2l2-8H6.3"/>'});
const STOCKS=[['adm','Administrativo','briefcase'],['rec','Recreação','kids'],['bar','Bar','cup'],['limp','Limpeza','spray']];
const STOCK_PAGES=['o-stock','o-stock-out','o-stock-hist','o-stock-buy','o-stock-moves','o-stock-items'];
const STOCK_WINDOW=120,ST_MARGINS=[0,10,20,30],ST_UNITS=[['UN','Unidade'],['CX','Caixa'],['PCT','Pacote'],['FD','Fardo'],['RL','Rolo'],['PAR','Par'],['PC','Peça'],['L','Litro'],['KG','Quilo'],['GL','Galão']];
let stItems=[],stMoves=[],stCfg={},stError='',stLoadedAt=0,stLoading=null,stMonthCache={},stIdx=null;
const stName=k=>STOCKS.find(s=>s[0]===k)?.[1]||k;
// Pedido do estoque administrativo: horizonte de 30 dias.
const stCover=()=>30;
const stNum=v=>Number(v)||0;
const stQ=v=>{const n=Math.round(stNum(v)*100)/100;return n.toLocaleString('pt-BR',{maximumFractionDigits:2})};
const st1=v=>v==null||!Number.isFinite(v)?'—':(Math.round(v*10)/10).toLocaleString('pt-BR',{maximumFractionDigits:1});
const stById=id=>stItems.find(i=>i.id===id);
const stActive=k=>stItems.filter(i=>i.active!==false&&(!k||k==='all'||i.stock===k)).sort((a,b)=>String(a.grp||'').localeCompare(String(b.grp||''),'pt-BR')||String(a.name).localeCompare(String(b.name),'pt-BR'));
function stErrText(error){
 const message=error?.message||'';
 if(/^(42P01|42883|PGRST20[0245])$/.test(error?.code||'')||/schema cache/i.test(message))return 'Falta atualizar o banco: execute supabase/estoque.sql no Supabase.';
 if(/fetch|network/i.test(message))return 'Sem internet. Tente de novo.';
 if(error?.code==='42501'||/row-level|permission/i.test(message))return 'Seu perfil não pode fazer isso no estoque.';
 return message||'Não foi possível salvar.';
}

function resetStock(){
 stItems=[];stMoves=[];stCfg={};stIdx=null;stError='';stLoadedAt=0;stLoading=null;stMonthCache={};
}
async function loadStock(force){
 if(!me()||!(isManager()||isOffice())){resetStock();return}
 if(stLoading){
  if(!force)return stLoading;
  const actor=authId;
  await stLoading;
  if(actor===authId)return loadStock(true);
  return;
 }
 if(!force&&stLoadedAt&&Date.now()-stLoadedAt<60000)return;
 const actor=authId,role=me().role;
 const current=()=>actor===authId&&role===me()?.role;
 const since=addDays(today(),-STOCK_WINDOW);
 const request=(async()=>{
  try{
   const [items,moves,cfg]=await Promise.all([fetchAll('stock_items','*',q=>q,'id'),fetchAll('stock_moves','*',q=>q.gte('date',since),'id'),fetchAll('stock_config','*',q=>q,'stock')]);
   if(!current())return;
   stItems=items;stMoves=moves;stCfg=Object.fromEntries(cfg.map(c=>[c.stock,c]));stIdx=null;stError='';stLoadedAt=Date.now();
  }catch(e){if(current())stError=stErrText(e)}
 })();
 stLoading=request;
 try{await request}finally{if(stLoading===request)stLoading=null}
}
{const a0=loadAdm;loadAdm=async function(...x){const [r]=await Promise.all([a0.apply(this,x),loadStock()]);return r}}
{const n0=navigate;navigate=function(page,...x){const r=n0.call(this,page,...x);if(STOCK_PAGES.includes(page)&&(!stLoadedAt||Date.now()-stLoadedAt>60000))loadStock(true).then(()=>{if(STOCK_PAGES.includes(view.page))render()});return r}}

/* ---------- Cálculos ---------- */
// Movimentos de cada item, na ordem em que aconteceram.
function stIndex(){if(stIdx&&stIdx.src===stMoves)return stIdx.map;const map=new Map();for(const m of [...stMoves].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.created_at).localeCompare(String(b.created_at)))){if(!map.has(m.item_id))map.set(m.item_id,[]);map.get(m.item_id).push(m)}stIdx={src:stMoves,map};return map}
// Só movimentos do estoque entram na média, incluindo os gravados pela integração antiga.
function stOut(moves,from,to){
 let sold=0,loss=0;
 for(const move of moves){
  if(move.date<from||move.date>to)continue;
  if(move.type==='saida')sold+=stNum(move.qty);
  else if(move.type==='ajuste'&&stNum(move.delta)<0)loss-=stNum(move.delta);
 }
 return {sold,loss,out:sold+loss};
}
function stCalc(it,margin=0){
 const t=today(),moves=stIndex().get(it.id)||[],qty=stNum(it.qty),cover=stCover(it.stock);
 // Uma janela sem movimentos é válida para itens com saldo e data de cadastro.
 const created=it.created_at?new Date(it.created_at):null;
 const first=moves[0]?.date||(qty&&created&&Number.isFinite(+created)?dateInSP(created):null);
 const start=first&&first<=t?(first>addDays(t,-29)?first:addDays(t,-29)):null;
 const n=start?diffDays(start,t)+1:0;
 const {sold,loss,out}=start?stOut(moves,start,t):{sold:0,loss:0,out:0};
 const rate=n?out/n:null;
 const usable=Math.max(0,qty),days=rate>0?usable/rate:null;
 const need=rate==null?null:rate*cover*(1+margin/100);
 const sug=need==null?0:Math.max(0,Math.ceil(need-usable-1e-9));
 const status=qty<0?'conferir':!n?'novo':qty===0&&rate>0?'zero':rate>0&&days<7?'acaba':sug>0?'pedir':rate===0&&qty>0?'parado':'ok';
 const previous=first&&first<=addDays(t,-59)?stOut(moves,addDays(t,-59),addDays(t,-30)).out/30:null;
 const trend=previous>0&&rate!=null?(rate-previous)/previous:null;
 return {it,qty,rate,n,sold,loss,days,need,sug,status,trend,short:n>0&&n<7,cover,price:stNum(it.price)};
}
const ST_RANK={conferir:-1,zero:0,acaba:1,pedir:2,ok:3,parado:4,novo:5};
const stStatusTag=s=>({conferir:`<span class="st-tag crit">Conferir saldo</span>`,zero:`<span class="st-tag crit">Zerado</span>`,acaba:`<span class="st-tag crit">Acaba em menos de 7 dias</span>`,pedir:`<span class="st-tag warn">Pedir</span>`,parado:`<span class="st-tag mute">Sem saída</span>`,novo:`<span class="st-tag mute">Sem lançamentos</span>`}[s]||'');
function stMonthMoves(m){const start=m+'-01';return start>=addDays(today(),-STOCK_WINDOW)?stMoves.filter(x=>x.date.slice(0,7)===m):stMonthCache[m]?.rows}
// Gastos do mês: consumo (baixas × preço do item) e compras (entradas × preço pago).
function stSpend(moves,k){let cons=0,buy=0;for(const m of moves||[]){const it=stById(m.item_id);if(m.count_key||!it||(k&&k!=='all'&&it.stock!==k))continue;if(m.type==='saida')cons+=stNum(m.qty)*stNum(it.price);else if(m.type==='entrada')buy+=stNum(m.qty)*stNum(m.price??it.price)}return {cons,buy}}

/* ---------- Pedaços de tela ---------- */
function stNotice(){return stError?`<div class="notice warn">${icon('info')}<div>${esc(stError)}</div></div>`:!stLoadedAt?`<p class="micro">Carregando o estoque…</p>`:''}
function stChips(cur,all,act='adm-st-stock',noBar=!isManager(),cnt=stCount){const opts=[...(all?[['all','Todos','box']]:[]),...STOCKS.filter(s=>!(noBar&&s[0]==='bar'))];return `<div class="st-chips" role="group" aria-label="Estoque">${opts.map(([k,l,ic])=>`<button class="${k===cur?'on':''}" data-action="${act}" data-v="${k}" aria-pressed="${k===cur}">${icon(ic)}${l}<b>${cnt(k)}</b></button>`).join('')}</div>`}
const stCur=(all,noBar=!isManager())=>{const v=view.stStock;return v&&(all||v!=='all')&&(v==='all'||STOCKS.some(s=>s[0]===v))&&!(noBar&&v==='bar')?v:all?'all':noBar?'adm':'bar'};
function stCount(k){return stActive(k).length}
const stCalcs=(k,margin=10)=>stActive(k).map(it=>stCalc(it,margin));
function stEmpty(k){return `<div class="empty st-empty">${icon('box')}<div>Nenhum item ${k&&k!=='all'?'em '+esc(stName(k)):'no estoque'} ainda.${isManager()?`<br><button class="button compact" data-action="adm-st-item-new" data-v="${k&&k!=='all'?k:''}">${icon('plus')}Cadastrar item</button>`:' A gestão cadastra os itens.'}</div></div>`}
function stMoveRow(m,undo){const it=stById(m.item_id),T={saida:['Baixa','out'],entrada:['Entrada','in'],ajuste:['Balanço','adj']}[m.type],d=stNum(m.delta);
 return `<div class="st-move ${T[1]}"><span class="st-mv-type">${T[0]}</span><div class="grow"><strong>${esc(it?.name||'Item removido')}</strong><small>${esc(stName(it?.stock))} · ${dateBR(m.date)}${m.created_at?' às '+timeOf(m.created_at):''} · ${esc(shortName(m.created_by_name||'—'))}${m.to_whom?' · para '+esc(m.to_whom):''}${m.count_key?' · Contagem antiga do Salão':''}${m.note?' · '+esc(m.note):''}${m.edited_at?` · <em>corrigido${m.edited_by_name&&m.edited_by_name!==m.created_by_name?' por '+esc(shortName(m.edited_by_name)):''}</em>`:''}</small></div>
 <div class="st-mv-num"><b class="${d<0?'neg':d>0?'pos':''}">${m.type==='ajuste'?(d>0?'+':'')+stQ(d):(m.type==='saida'?'−':'+')+stQ(m.qty)}</b><small>saldo ${stQ(m.balance)} ${esc(it?.unit||'')}</small></div>${undo&&stCanEdit(m)?`<button class="icon-btn" data-action="adm-st-edit" data-id="${m.id}" aria-label="Corrigir ou desfazer" title="Corrigir ou desfazer">${icon('edit')}</button>`:''}</div>`}
// Quem deu a baixa corrige ou desfaz a própria por até 3 dias; a gestão, qualquer lançamento.
const stCanEdit=m=>!m.count_key&&(isManager()||(m.created_by===authId&&spDay(m.created_at)>=addDays(today(),-3)));
const stCanUndo=stCanEdit;
const stFindMove=id=>stMoves.find(x=>x.id===id)||Object.values(stMonthCache).flatMap(x=>x.rows||[]).find(x=>x.id===id);
function stEditDialog(m){const it=stById(m.item_id),T={saida:'baixa',entrada:'entrada',ajuste:'balanço'}[m.type];
 openModal(modalHead('Corrigir '+T)+`<form id="st-edit-form"><p class="subtitle"><b>${esc(it?.name||'Item')}</b> · ${esc(stName(it?.stock))} · ${dateBR(m.date)}${m.created_at?' às '+timeOf(m.created_at):''} · lançado por ${esc(shortName(m.created_by_name||'—'))}</p>
 ${m.type==='ajuste'?`<p class="micro">${icon('info')}A quantidade de um balanço não se corrige: desfaça e faça o balanço de novo em Lançar → Balanço.</p>`:`<label class="field"><span>Quantidade (${esc(it?.unit||'')})</span><input type="number" name="qty" min="0.01" step="any" inputmode="decimal" required value="${esc(stNum(m.qty))}"></label>`}
 ${m.type==='saida'?`<label class="field"><span>Para quem / onde (opcional)</span><input name="to" maxlength="80" value="${esc(m.to_whom||'')}"></label>`:''}
 ${m.type==='entrada'?moneyInput('price',m.price,`Preço por ${esc((it?.unit||'unidade').toLowerCase())} <em>(opcional)</em>`,false):''}
 <label class="field"><span>Observação (opcional)</span><input name="note" maxlength="300" value="${esc(m.note||'')}"></label>
 <div class="dialog-actions"><button type="button" class="button outline danger" data-action="adm-st-undo" data-id="${m.id}">${icon('trash')}Desfazer ${T}</button><button class="button" type="submit">${icon('check')}Salvar correção</button></div></form>`);
 document.getElementById('st-edit-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),patch={note:String(f.get('note')||'').trim()||null};
  if(m.type!=='ajuste'){const q=Number(String(f.get('qty')||'').replace(',','.'));if(!(q>0)){toast('Informe a quantidade.');return}patch.qty=q}
  if(m.type==='saida')patch.to_whom=String(f.get('to')||'').trim()||null;
  if(m.type==='entrada'){const raw=String(f.get('price')||'').trim();if(raw===moneyText(m.price)){/* preço não mudou */}else if(raw){const pr=parseMoney(raw);if(!(pr>=0)){toast('Confira o preço.');return}patch.price=pr}else patch.price=null}
  const btn=e.target.querySelector('[type=submit]');btn.disabled=true;const {data,error}=await sb.from('stock_moves').update(patch).eq('id',m.id).select();btn.disabled=false;
  if(error||!data?.length){toast(error?stErrText(error):'Não foi possível corrigir: a baixa só pode ser corrigida por quem lançou, em até 3 dias.');return}
  for(const k of Object.keys(stMonthCache))delete stMonthCache[k];closeModal();await loadStock(true);render();toast('Lançamento corrigido. O saldo foi ajustado.')})}

/* ---------- Histórico de baixas ---------- */
// Administrativo: os próprios lançamentos (baixas e entradas; corrige ou desfaz os dos últimos 3 dias).
function oStockHist(){if(isManager())return oStockMoves();const mine=!isManager(),days=30,from=addDays(today(),-days+1),q=norm(view.stHistQ).trim(),k=stCur(true);
 const all=stMoves.filter(m=>!m.count_key&&m.date>=from&&(!mine||m.created_by===authId)&&(k==='all'||stById(m.item_id)?.stock===k)),list=all.filter(m=>!q||norm(stById(m.item_id)?.name).includes(q)||norm(m.to_whom).includes(q)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.created_at).localeCompare(String(a.created_at))),dates=[...new Set(list.map(m=>m.date))];
 return sectorTabs()+pageHead('Estoque',mine?'Meus lançamentos':'Histórico de baixas',mine?`Seus lançamentos dos últimos ${days} dias. Toque no lápis para corrigir ou desfazer um lançamento em até 3 dias.`:`Todas as baixas dos últimos ${days} dias, com quem lançou. Toque no lápis para corrigir ou desfazer.`)+stNotice()+stChips(k,true,'adm-st-hist-stock')+
 `<label class="st-search">${icon('search')}<input type="search" data-st-hist value="${esc(view.stHistQ||'')}" placeholder="Buscar item ou para quem" aria-label="Buscar no histórico"></label>
 <p class="micro">${plural(list.length,'lançamento','lançamentos')}${list.length?' · '+plural(new Set(list.map(m=>m.item_id)).size,'item diferente','itens diferentes'):''}</p>
 ${list.length?dates.map(d=>`<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${list.filter(x=>x.date===d).length}</small></div><div class="st-moves">${list.filter(x=>x.date===d).map(x=>stMoveRow(x,true)).join('')}</div>`).join(''):`<div class="empty">${icon('history')}${q?'Nada encontrado com essa busca.':mine?'Você ainda não lançou nada nestes dias.':'Nenhuma baixa nestes dias.'}</div>`}`}

/* ---------- Saldo (gestão) ---------- */
// Saldo: o que tem agora em cada estoque. O que comprar (sugestão, o que mais sai) fica só no Pedido do mês.
function oStock(){if(!isManager())return oStockOut();const k=view.stStock&&view.stStock!=='all'?stCur(false):(STOCKS.find(([x])=>stCount(x)>0)||['adm'])[0],calc=stCalcs(k,10),q=norm(view.stSalQ).trim();
 const need=calc.filter(c=>['zero','acaba','pedir'].includes(c.status)),zero=calc.filter(c=>c.status==='zero').length,qtyOf=c=>c.qty;
 const list=calc.filter(c=>!q||norm(c.it.name).includes(q)).sort((a,b)=>String(a.it.grp||'').localeCompare(String(b.it.grp||''),'pt-BR')||a.it.name.localeCompare(b.it.name,'pt-BR')),gs=[];
 for(const c of list){let x=gs.find(y=>y.g===(c.it.grp||''));if(!x)gs.push(x={g:c.it.grp||'',l:[]});x.l.push(c)}
 const tag=c=>c.status==='conferir'?stStatusTag('conferir'):c.status==='zero'?'<span class="st-tag crit">Zerado</span>':c.status==='acaba'?`<span class="st-tag crit">Dura ${st1(c.days)} dias</span>`:'';
 const row=c=>`<div class="st-sal-row${c.status==='zero'?' zero':''}" data-n="${esc(c.it.name.toLowerCase())}"><span class="grow"><strong>${esc(c.it.name)}</strong>${c.rate>0?`<small>sai ${st1(c.rate)}/dia</small>`:''}</span>${tag(c)}<span class="st-bal${qtyOf(c)<0?' neg':''}"><b>${stQ(qtyOf(c))}</b><small>${esc(c.it.unit)}</small></span></div>`;
 return sectorTabs()+pageHead('Estoque','Saldo','O saldo de cada área muda com baixas, entradas e balanços do estoque.',headBtn('o-stock-out','Lançar'))+stNotice()+stChips(k,false)+
 (need.length?`<button class="st-sal-need" data-action="adm-st-go-buy" data-v="${k}">${icon('cart')}<span class="grow"><b>${plural(need.length,'item para pedir','itens para pedir')}</b>${zero?` · ${plural(zero,'zerado','zerados')}`:''}</span><span>Ver pedido do mês</span>${icon('chevron')}</button>`:'')+
 (!calc.length?stEmpty(k):`${calc.length>8?`<label class="st-search">${icon('search')}<input type="search" data-st-sal value="${esc(view.stSalQ||'')}" placeholder="Buscar item" aria-label="Buscar item"></label>`:''}
 ${gs.length?gs.map(x=>`<section class="st-grp">${stGrpHead(x.g,x.l.length)}<div class="st-sal">${x.l.map(row).join('')}</div></section>`).join(''):`<div class="empty">${icon('search')}Nenhum item com esse nome.</div>`}`)}
document.addEventListener('input',e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||!i.hasAttribute('data-st-sal'))return;view.stSalQ=i.value;const pos=i.selectionStart;render();const n=document.querySelector('[data-st-sal]');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}}});

/* ---------- Lançar: baixa (todos), entrada e contagem (gestão) ---------- */
const ST_MODES=[['saida','Baixa','Dar baixa'],['entrada','Entrada','Registrar entrada'],['ajuste','Balanço','Salvar balanço']];
const stDraftKey=()=>`gav-estoque-rascunho:${authId}`;
function stDraft(){if(!stDraft.v||stDraft.owner!==authId){let v=null;try{v=JSON.parse(localStorage.getItem(stDraftKey())||'null')}catch(e){}stDraft.v=v&&typeof v==='object'?v:{};stDraft.owner=authId}for(const [k] of ST_MODES)if(!stDraft.v[k]||typeof stDraft.v[k]!=='object')stDraft.v[k]={};return stDraft.v}
function stDraftSave(){try{localStorage.setItem(stDraftKey(),JSON.stringify(stDraft()))}catch(e){}}
const stModes=()=>(isManager()||isOffice()&&stOfficeOn())?ST_MODES:ST_MODES.filter(m=>m[0]!=='ajuste'),stMode=()=>stModes().some(m=>m[0]===view.stMode)?view.stMode:'saida';
function stPicked(mode=stMode(),stock=stCur(false,false)){
 const draft=stDraft()[mode];
 return stActive(stock).flatMap(it=>{
  const raw=draft[it.id],v=Number(raw);
  return raw==null||raw===''||!Number.isFinite(v)||(mode==='ajuste'?v<0:v<=0)?[]:[{it,v}];
 });
}
function clearStockDraft(mode,stock){
 const draft=stDraft()[mode];
 for(const it of stActive(stock))delete draft[it.id];
 stDraftSave();
}
const ST_REVIEW={saida:'Revisar baixa',entrada:'Revisar entrada',ajuste:'Revisar balanço'};
function stFootHtml(){
 const mode=stMode(),stock=stCur(false,false),picked=stPicked(mode,stock);
 if(!picked.length)return '';
 return `<span class="st-foot-summary" role="status"><b>${plural(picked.length,'item','itens')}</b><small>${esc(stName(stock))}</small></span><button class="text-btn" data-action="adm-st-clear">Limpar</button><button class="button" data-action="adm-st-save">${ST_REVIEW[mode]}${icon('chevron')}</button>`;
}
function stFoot(){const f=document.getElementById('st-foot');if(f){f.innerHTML=stFootHtml();f.classList.toggle('on',stPicked().length>0);const cx=document.querySelector('[data-action="adm-st-cancel"]');if(cx)cx.lastChild.textContent=stPicked().length?'Cancelar':'Sair';document.querySelectorAll('.st-launch-options .st-chips button').forEach(btn=>{btn.querySelector('b').textContent=stPicked(stMode(),btn.dataset.v).length||''})}}
// Lançar: 1) o que aconteceu (administrativo: baixa ou entrada; balanço só a gestão), 2) a área, 3) os itens. O botão de salvar só aparece com algo marcado.
const ST_MODE_INFO={saida:['box','Baixa','Saiu do estoque','Toque em + nos itens que foram pegos.'],entrada:['download','Entrada','Chegou compra','Informe quanto chegou de cada item.'],ajuste:['checklist','Balanço','Conferir a prateleira','Conte o que tem de verdade e digite. O saldo passa a ser esse e a diferença fica registrada: corrige baixa esquecida ou lançada errado.']};
function oStockOut(){const mode=stMode(),k=stCur(false,false),items=stActive(k),d=stDraft()[mode],mgr=isManager(),mine=mgr?stMoves.filter(m=>!m.count_key&&(m.date===today()||spDay(m.created_at)===today())):stMoves.filter(m=>!m.count_key&&m.created_by===authId&&spDay(m.created_at)===today()),todays=[...mine].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 const groups=[];for(const it of items){const g=it.grp||'';let x=groups.find(y=>y.g===g);if(!x)groups.push(x={g,items:[]});x.items.push(it)}
 const row=it=>{const v=d[it.id]??'',low=stNum(it.qty)<=0;return `<div class="st-row${v!==''?' picked':''}" data-st-name="${esc(String(it.name).toLowerCase())}"><div class="grow"><strong>${esc(it.name)}</strong><small class="${low?'neg':''}">Tem ${stQ(it.qty)} ${esc(it.unit)}</small></div>${mode==='ajuste'?`<label class="st-count"><input type="number" min="0" step="any" inputmode="decimal" data-st-qty="${it.id}" value="${esc(v)}" placeholder="${stQ(it.qty)}" aria-label="Quantidade contada de ${esc(it.name)}"><small>${esc(it.unit)}</small></label>`:`<div class="stepper"><button type="button" data-action="adm-st-dec" data-id="${it.id}" aria-label="Diminuir quantidade de ${esc(it.name)}">−</button><input type="number" min="0" step="any" inputmode="decimal" data-st-qty="${it.id}" value="${esc(v)}" placeholder="0" aria-label="Quantidade de ${esc(it.name)}"><button type="button" data-action="adm-st-inc" data-id="${it.id}" aria-label="Aumentar quantidade de ${esc(it.name)}">+</button></div>`}</div>`};
 const modes=`<div class="st-modes${stModes().length<3?' two':''}" role="group" aria-labelledby="st-mode-title">${stModes().map(([m])=>{const [ic,l,h]=ST_MODE_INFO[m];return `<button class="st-mode${m===mode?' on':''}" data-action="adm-st-mode" data-v="${m}" aria-pressed="${m===mode}">${icon(ic)}<span><b>${l}</b><small>${h}</small></span></button>`}).join('')}</div>`;
 const hist=`<button class="text-btn" data-action="${mgr?'o-stock-moves':'o-stock-hist'}">${mgr?'Ver histórico':'Ver todas'}</button>`;
 return sectorTabs()+pageHead('Estoque','Lançar','')+stNotice()+`<div class="st-launch-options"><section><h2 id="st-mode-title">Tipo de lançamento</h2>${modes}</section><section><h2>Área do estoque</h2>${stChips(k,false,'adm-st-stock',false,area=>stPicked(mode,area).length||'')}</section></div>`+
 (items.length?`<p class="st-hint">${esc(ST_MODE_INFO[mode][3])}</p>${items.length>8?`<label class="st-search">${icon('search')}<input type="search" data-st-search placeholder="Buscar item" aria-label="Buscar item"></label>`:''}<div class="st-list">${groups.map(x=>`<div class="st-group">${(x.g||groups.length>1)?stGrpHead(x.g):''}${x.items.map(row).join('')}</div>`).join('')}<p class="empty st-none" hidden>Nenhum item com esse nome.</p></div>`:stEmpty(k))+
 `<div class="st-foot${stPicked(mode).length?' on':''}" id="st-foot">${stFootHtml()}</div>
 ${todays.length?`<div class="section-title"><h2>${mgr?'Hoje':'Seus lançamentos de hoje'}</h2>${hist}</div><div class="st-moves">${todays.slice(0,40).map(x=>stMoveRow(x,true)).join('')}</div>`:mgr?`<p class="st-more">${hist}</p>`:''}`}
function stSaveDialog(){const mode=stMode(),p=stPicked(mode);if(!p.length)return;const recent=[...new Set(stMoves.filter(m=>m.to_whom).map(m=>m.to_whom))].slice(0,20);
 const lines=p.map(({it,v})=>{const after=mode==='saida'?stNum(it.qty)-v:mode==='entrada'?stNum(it.qty)+v:v,diff=v-stNum(it.qty);
  return `<div class="st-sum-row"><div class="grow"><strong>${esc(it.name)}</strong><small>${esc(stName(it.stock))} · saldo ${stQ(it.qty)} → <b class="${after<0?'neg':''}">${stQ(after)}</b> ${esc(it.unit)}${after<0?' · <b class="neg">fica negativo: confira</b>':''}</small></div><b class="st-sum-q ${mode==='ajuste'?(diff<0?'neg':diff>0?'pos':''):''}">${mode==='ajuste'?(diff>0?'+':'')+stQ(diff):stQ(v)} <small>${esc(it.unit)}</small></b></div>`}).join('');
 const [,,btn]=ST_MODES.find(m=>m[0]===mode);
 openModal(modalHead(btn)+`<form id="st-save-form"><div class="st-sum">${lines}</div>
 ${mode==='saida'?`<label class="field"><span>Para quem / onde (opcional)</span><input name="to" maxlength="80" autocomplete="off" placeholder="Ex.: Recepção, Bar da piscina, Kids">${recent.length?`<span class="st-opts">${recent.slice(0,8).map(r=>`<button type="button" data-opt="to" data-v="${esc(r)}">${esc(r)}</button>`).join('')}</span>`:''}</label>`:''}
 <label class="field"><span>${mode==='entrada'?'Fornecedor / nota (opcional)':'Observação (opcional)'}</span><input name="note" maxlength="300"></label>
 <label class="field"><span>Data</span><input type="date" name="date" value="${today()}" max="${today()}" ${isManager()?'':`min="${addDays(today(),-3)}"`} required></label>
 <div class="dialog-actions"><button type="button" class="button outline" data-action="close-modal">Voltar</button><button class="button" type="submit">${icon('check')}${btn}</button></div></form>`);
 {const fm=document.getElementById('st-save-form');fm.addEventListener('click',e=>{const b=e.target.closest('[data-opt]');if(!b)return;fm.elements.to.value=b.dataset.v;fm.querySelectorAll('[data-opt]').forEach(x=>x.hidden=x===b)});fm.elements?.to?.addEventListener('input',()=>fm.querySelectorAll('[data-opt]').forEach(x=>x.hidden=x.dataset.v.toUpperCase()===fm.elements.to.value.trim().toUpperCase()))}
 document.getElementById('st-save-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),btnEl=e.target.querySelector('[type=submit]'),date=String(f.get('date')||today());if(date>today()){toast('A data não pode ser no futuro.');return}
  const rows=p.map(({it,v})=>{const r={item_id:it.id,type:mode,qty:v,date,note:String(f.get('note')||'').trim()||null};if(mode==='saida')r.to_whom=String(f.get('to')||'').trim()||null;return r});
  btnEl.disabled=true;const {error}=await sb.from('stock_moves').insert(rows);btnEl.disabled=false;if(error){toast(stErrText(error));return}
  for(const {it,v} of p)if(Number(stDraft()[mode][it.id])===v)delete stDraft()[mode][it.id];stDraftSave();view.stSess=false;closeModal();for(const x of Object.keys(stMonthCache))delete stMonthCache[x];await loadStock(true);render();toast(mode==='saida'?`Baixa registrada: ${plural(rows.length,'item','itens')}.`:mode==='entrada'?'Entrada registrada.':'Balanço salvo. Saldo corrigido.')})}

/* ---------- Pedido do mês ---------- */
const stBuyKey=()=>`gav-estoque-pedido:${authId}`;
function stBuyEdits(){try{const v=JSON.parse(localStorage.getItem(stBuyKey())||'null');if(v&&v.at&&Date.now()-v.at<7*864e5)return v.ed||{}}catch(e){}return {}}
function stBuySave(ed){try{localStorage.setItem(stBuyKey(),JSON.stringify({at:Date.now(),ed}))}catch(e){}}
const stMargin=()=>ST_MARGINS.includes(view.stMargin)?view.stMargin:10;
function stPlan(k){const margin=stMargin(),ed=stBuyEdits(),rows=stActive(k).map(it=>stCalc(it,margin)).sort((a,b)=>ST_RANK[a.status]-ST_RANK[b.status]||String(a.it.name).localeCompare(String(b.it.name),'pt-BR'));
 const buyOf=r=>{const e=ed[r.it.id];return e!=null&&e!==''&&Number.isFinite(Number(e))&&Number(e)>=0?Math.round(Number(e)):r.sug};return {k,margin,rows,ed,buyOf}}
function oStockBuy(){const k=stCur(false),P=stPlan(k),C=stCover(k),toBuy=P.rows.filter(r=>P.buyOf(r)>0),total=toBuy.reduce((a,r)=>a+P.buyOf(r)*r.price,0),noBase=P.rows.filter(r=>r.status==='novo'),short=P.rows.filter(r=>r.short);
 const chip=(v,l)=>`<button class="${v===P.margin?'on':''}" data-action="adm-st-margin" data-v="${v}" aria-pressed="${v===P.margin}">${l}</button>`;
 const trend=t=>t==null?'<span class="muted">—</span>':Math.abs(t)<.1?'<span class="tr flat">≈ estável</span>':t>0?`<span class="tr up">▲ ${Math.round(t*100)}%</span>`:`<span class="tr down">▼ ${Math.round(-t*100)}%</span>`;
 const dura=r=>r.days==null?'<span class="muted">—</span>':r.days<3?`<b class="st-crit">${st1(r.days)} dias</b>`:r.days<7?`<b class="st-warn">${st1(r.days)} dias</b>`:`${st1(r.days)} dias`;
 const row=r=>{const b=P.buyOf(r),edited=P.ed[r.it.id]!=null&&P.ed[r.it.id]!==''&&Number(P.ed[r.it.id])!==r.sug;return `<div class="buy-row st-buy ${r.status}"><div class="br-name"><strong>${esc(r.it.name)}</strong>${stStatusTag(r.status)}${r.short?`<span class="br-flag">média de ${plural(r.n,'dia','dias')}: ainda se firmando</span>`:''}<small>${esc(r.it.unit)}${r.it.grp?' · '+esc(r.it.grp):''}${r.loss>0?` · <b class="st-warn">${stQ(r.loss)} de diferença nos balanços</b>`:''}</small></div>
  <div class="br-cells"><span><small>Saldo do estoque</small><b class="${r.qty<0?'neg':''}">${stQ(r.qty)}</b></span><span><small>Média/dia</small><b>${r.rate==null?'—':st1(r.rate)}</b></span><span><small>Dura</small><b>${dura(r)}</b></span><span><small>Tendência</small><b>${trend(r.trend)}</b></span><span><small>Sai em ${C} dias</small><b>${r.rate==null?'—':Math.ceil(r.rate*C)}</b></span>${r.price?`<span><small>Valor</small><b>${b?brl(b*r.price):'—'}</b></span>`:''}</div>
  <label class="br-buy"><small>Comprar</small><input type="number" min="0" step="1" inputmode="numeric" data-st-buy="${r.it.id}" value="${b}" placeholder="—" aria-label="Quantidade a comprar de ${esc(r.it.name)}">${edited?`<em>sugestão ${r.sug}</em>`:''}</label></div>`};
 return sectorTabs()+pageHead('Estoque','Pedido do mês',`Compras para os próximos ${C} dias com base nos lançamentos do estoque.`,P.rows.length?`<div class="head-actions"><button class="text-btn" data-action="adm-st-copy">${icon('copy')}Copiar pedido</button><button class="button compact" data-action="adm-st-export">${icon('download')}Baixar planilha</button></div>`:'')+stNotice()+stChips(k,false)+
 `<div class="buy-sum" role="group" aria-label="Resumo do pedido"><div><strong data-st-plan-count>${toBuy.length}</strong><small>para comprar</small></div><div class="${P.rows.some(r=>r.status==='zero')?'crit':''}"><strong>${P.rows.filter(r=>r.status==='zero').length}</strong><small>zerados</small></div><div class="${P.rows.some(r=>r.status==='acaba')?'warn':''}"><strong>${P.rows.filter(r=>r.status==='acaba').length}</strong><small>acabam em 7 dias</small></div></div>
 <p class="micro buy-base" data-st-plan-price${total?'':' hidden'}>${icon('cart')}<span>Valor estimado: <b>${brl(total)}</b> (pelo último preço).</span></p>
 <div class="buy-ctrl"><small>Margem de segurança</small><div class="seg" role="group" aria-label="Margem de segurança">${ST_MARGINS.map(x=>chip(x,x?`+${x}%`:'Sem')).join('')}</div></div>
 ${noBase.length?`<p class="buy-alert">${icon('info')}<span><b>${plural(noBase.length,'item ainda não tem','itens ainda não têm')} lançamentos</b> (sem saldo inicial nem baixas): faça um balanço em Lançar → Balanço para começar.</span></p>`:''}
 ${short.length?`<p class="micro buy-base">${icon('info')}Alguns itens têm menos de 7 dias de lançamentos: a média vai se firmando a cada baixa.</p>`:''}
 ${P.rows.length?`<div class="buy-list">${P.rows.map(row).join('')}</div>`:stEmpty(k)}
 <details class="buy-how"><summary>Como os números são calculados</summary><ul>
  <li><b>Média/dia:</b> baixas e diferenças negativas nos balanços do estoque, divididas pelos dias da base (até 30). O histórico do estoque inclui as contagens antigas já registradas ali. As conferências atuais do Salão valem só para o freezer e os armários.</li>
  <li><b>Dura:</b> saldo disponível ÷ média por dia. Saldo negativo pede conferência. Abaixo de 7 dias fica em amarelo; abaixo de 3, em vermelho.</li>
  <li><b>Comprar:</b> média × os próximos 30 dias + margem de segurança − saldo.</li>
  <li><b>Pedir:</b> quando a sugestão de compra fica acima de zero com a margem escolhida.</li>
  <li><b>Tendência:</b> média dos últimos 30 dias comparada com a dos 30 anteriores.</li></ul></details>`}
function stBuyText(){const k=stCur(false),P=stPlan(k),rows=P.rows.filter(r=>P.buyOf(r)>0);if(!rows.length)return '';return [`*Pedido ${stName(k)}* (${dateBR(today())} · próximos ${stCover(k)} dias)`,'',...rows.map(r=>`• ${r.it.name}: ${stQ(P.buyOf(r))} ${r.it.unit}`)].join('\n')}
async function stExportBuy(){const k=stCur(false),P=stPlan(k);let X;try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const wb=new X.Workbook(),ws=wb.addWorksheet('Pedido '+stName(k)),navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},white={argb:'FFFFFFFF'},line={style:'thin',color:{argb:'FFBFBFBF'}},C=stCover(k);
 ws.columns=[{width:44},{width:10},{width:11},{width:12},{width:12},{width:14},{width:12},{width:12},{width:14},{width:20}];
 ws.mergeCells('A1:G1');const t=ws.getCell('A1');t.value=`PEDIDO ${stName(k).toUpperCase()} — PRÓXIMOS ${C} DIAS (${dateBR(today())})`;t.font={name:'Arial',size:14,bold:true,color:white};t.fill=navy;ws.getRow(1).height=24;
 ws.getCell('A2').value=`Média do estoque (baixas e diferenças negativas nos balanços, até 30 dias) · margem ${P.margin}% · próximos 30 dias`;ws.getCell('A2').font={name:'Arial',size:9,italic:true};
 const head=['ITEM','UNIDADE','SALDO DO ESTOQUE','MÉDIA/DIA','DIAS DE ESTOQUE','COMPRAR','STATUS'];head.forEach((h,i)=>{const c=ws.getCell(4,i+1);c.value=h;c.font={name:'Arial',size:10,bold:true,color:white};c.fill=navy;c.alignment={horizontal:'center',vertical:'middle',wrapText:true}});ws.getRow(4).height=28;
 const ST={conferir:'CONFERIR SALDO',zero:'ZERADO',acaba:'REALIZAR PEDIDO',pedir:'REALIZAR PEDIDO',ok:'OK',parado:'SEM SAÍDA',novo:'SEM LANÇAMENTOS'};
 P.rows.forEach((r,i)=>{const b=P.buyOf(r),row=ws.getRow(5+i);row.values=[r.it.name,r.it.unit,r.qty,r.rate==null?null:Math.round(r.rate*10)/10,r.days==null?null:Math.round(r.days),b,ST[r.status]];
  row.eachCell({includeEmpty:true},(c,j)=>{c.font={name:'Arial',size:10,bold:j===6,color:j===7&&ST[r.status]!=='OK'?{argb:'FFC0392B'}:undefined};c.border={bottom:line};if(j>1)c.alignment={horizontal:'center'}})});
 ws.views=[{state:'frozen',ySplit:4}];ws.autoFilter={from:'A4',to:'G4'};
 const buf=await wb.xlsx.writeBuffer(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download=`pedido-${k}-${today()}.xlsx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);toast('Planilha do pedido baixada.')}

/* ---------- Movimentações ---------- */
async function stFetchMonth(m){
 if(stMonthCache[m])return;
 const entry={};
 stMonthCache[m]=entry;
 const [y,mm]=m.split('-').map(Number),end=new Date(y,mm,0).getDate();
 try{entry.rows=await fetchAll('stock_moves','*',q=>q.gte('date',m+'-01').lte('date',`${m}-${String(end).padStart(2,'0')}`),'id')}
 catch(e){entry.error=stErrText(e)}
 if(stMonthCache[m]===entry&&isManager()&&view.page==='o-stock-moves'&&(view.stMonth||today().slice(0,7))===m)render();
}
function stHistoryControls(m,k,moves=[]){
 const countArea=stock=>stHistoryRows(moves,stock,'all').length;
 return `<div class="month-nav"><button class="icon-btn" data-action="adm-st-month" data-step="-1" aria-label="Mês anterior">${icon('back')}</button><strong>${esc(monthLabel(m))}</strong><button class="icon-btn" data-action="adm-st-month" data-step="1" aria-label="Próximo mês" ${m>=today().slice(0,7)?'disabled':''}>${icon('chevron')}</button></div>`+stChips(k,true,'adm-st-stock',false,countArea)}
function stHistoryRows(moves,stock,type){
 return moves.filter(m=>(stock==='all'||stById(m.item_id)?.stock===stock)&&(type==='all'||m.type===type));
}
function oStockMoves(){if(!isManager())return oStockHist();const m=view.stMonth||today().slice(0,7),k=stCur(true),type=['saida','entrada','ajuste'].includes(view.stType)?view.stType:'all',all=stMonthMoves(m);
 if(!all){
  void stFetchMonth(m);
  const error=stMonthCache[m]?.error;
  return sectorTabs()+pageHead('Estoque','Histórico','')+stHistoryControls(m,k)+(error?
   `<div class="notice warn" role="status"><div>${esc(error)}</div><button class="button compact" data-action="adm-st-month-retry">Tentar de novo</button></div>`:
   `<p class="micro" role="status">Carregando ${esc(monthLabel(m))}…</p>`);
 }
 const moves=all||[];
 const list=stHistoryRows(moves,k,type).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.created_at).localeCompare(String(a.created_at))),sp=stSpend(moves,k);
 const allDays=[...new Set(list.map(x=>x.date))];
 const tchip=(v,l)=>`<button class="${v===type?'on':''}" data-action="adm-st-type" data-v="${v}" aria-pressed="${v===type}">${l}</button>`,cnt=t=>stHistoryRows(moves,k,t).length;
 return sectorTabs()+pageHead('Estoque','Histórico','Tudo o que saiu (baixas), entrou e foi conferido no balanço, com quem lançou e quando. Toque no lápis para corrigir ou desfazer um lançamento.',list.length?headBtn('adm-st-moves-export','Baixar planilha','download'):'')+stNotice()+
 stHistoryControls(m,k,moves)+
 `<div class="seg st-types" role="group" aria-label="Tipo">${tchip('all','Todos')}${tchip('saida',`Baixas ${cnt('saida')}`)}${tchip('entrada',`Entradas ${cnt('entrada')}`)}${tchip('ajuste',`Balanços ${cnt('ajuste')}`)}</div>`+`
 ${(sp.cons||sp.buy)?`<p class="micro st-month-sum">${icon('wallet')}No mês: consumo de ${brl(sp.cons)} · compras de ${brl(sp.buy)} (pelo preço cadastrado)</p>`:''}
 ${list.length?allDays.map(d=>{const ms=list.filter(x=>x.date===d);return `<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${ms.length}</small></div><div class="st-moves">${ms.map(x=>stMoveRow(x,true)).join('')}</div>`}).join(''):`<div class="empty">${icon('box')}Nenhum lançamento neste mês.</div>`}`}
async function stExportMoves(){const m=view.stMonth||today().slice(0,7),k=stCur(true),list=stHistoryRows(stMonthMoves(m)||[],k,view.stType||'all').sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.created_at).localeCompare(String(b.created_at)));let X;
 try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const wb=new X.Workbook(),ws=wb.addWorksheet('Movimentações'),navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},white={argb:'FFFFFFFF'};
 ws.columns=[{header:'DATA',width:12},{header:'HORA',width:8},{header:'ESTOQUE',width:15},{header:'ITEM',width:44},{header:'UNIDADE',width:9},{header:'TIPO',width:11},{header:'QUANTIDADE',width:12},{header:'SALDO DEPOIS',width:13},{header:'PREÇO UN.',width:11},{header:'QUEM LANÇOU',width:22},{header:'PARA QUEM',width:22},{header:'OBSERVAÇÃO',width:34}];
 ws.getRow(1).eachCell(c=>{c.font={name:'Arial',bold:true,color:white};c.fill=navy});
 const T={saida:'BAIXA',entrada:'ENTRADA',ajuste:'BALANÇO'};for(const x of list){const it=stById(x.item_id);ws.addRow([dateBR(x.date),x.created_at?timeOf(x.created_at):'',stName(it?.stock),it?.name||'',it?.unit||'',T[x.type],x.type==='ajuste'?stNum(x.delta):x.type==='saida'?-stNum(x.qty):stNum(x.qty),stNum(x.balance),x.price??null,x.created_by_name||'',x.to_whom||'',[x.count_key?'Contagem antiga do Salão':'',x.note].filter(Boolean).join(' · ')])}
 ws.views=[{state:'frozen',ySplit:1}];ws.autoFilter={from:'A1',to:'L1'};
 const buf=await wb.xlsx.writeBuffer(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download=`estoque-movimentacoes-${m}.xlsx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);toast('Planilha baixada.')}

/* ---------- Itens (gestão) ---------- */
function oStockItems(){if(stCur(false)==='bar')return stBarItems();const k=stCur(false),showOff=!!view.stShowOff,items=stItems.filter(i=>i.stock===k&&(showOff||i.active!==false)).sort((a,b)=>String(a.grp||'').localeCompare(String(b.grp||''),'pt-BR')||String(a.name).localeCompare(String(b.name),'pt-BR')),off=stItems.filter(i=>i.stock===k&&i.active===false).length;
 return sectorTabs()+pageHead('Estoque','Configurar itens','Aqui você define o que é de cada área (Administrativo, Recreação, Bar e Limpeza) e a unidade e o tipo de cada item. Para mudar um item de área, abra o item e troque o estoque. O saldo muda só por lançamento (baixa, entrada ou balanço).',headBtn('adm-st-item-new','Novo item'))+stNotice()+stChips(k,false)+
 (off?`<button class="text-btn" data-action="adm-st-showoff">${showOff?'Esconder':'Mostrar'} ${plural(off,'item desativado','itens desativados')}</button>`:'')+
 (items.length?(()=>{const gs=[];for(const it of items){let x=gs.find(y=>y.g===(it.grp||''));if(!x)gs.push(x={g:it.grp||'',l:[]});x.l.push(it)}const one=it=>`<button class="st-item${it.active===false?' off':''}" data-action="adm-st-item-edit" data-id="${it.id}"><div class="grow"><strong>${esc(it.name)}</strong><small>${esc(it.unit)}${it.active===false?' · desativado':''}</small></div><span class="st-bal${stNum(it.qty)<0?' neg':''}"><b>${stQ(it.qty)}</b><small>${esc(it.unit)}</small></span>${icon('chevron','chevron')}</button>`;return gs.map(x=>`<section class="st-grp">${stGrpHead(x.g,x.l.length)}<div class="st-items">${x.l.map(one).join('')}</div></section>`).join('')})():stEmpty(k))}
/* Ícone de cada tipo, escolhido pelo nome (como os cômodos): todo tipo tem ícone, inclusive os novos. */
const ST_GRP_ICONS=[[/bebid|agua|refri|suco|cerveja|vinho|drink/,'bottle'],[/cafe|cha\b|acucar|copa|cozinha/,'cup'],[/petisc|biscoit|lanche|aliment|comida|doce|bomboni/,'cookie'],[/louc|taca|copo|vidro|prato|talher/,'glass'],
 [/descart|papel|guardanap|toalha|rolo/,'roll'],[/banheir|sanit|higien/,'bucket'],[/limp|quimic|desinf|deterg|produto/,'spray'],[/escritor|papelar|caneta|impress|toner|material/,'briefcase'],[/recrea|brinqu|kids|crianc|festa|pintur|arte|jogo|esport/,'kids'],
 [/ferrament|manuten|eletric|lampad|reparo/,'settings'],[/uniform|roupa|enxov|cama|banho/,'user'],[/document|arquiv|pasta/,'file']];
function stGrpIcon(g){const n=String(g||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return (ST_GRP_ICONS.find(([r])=>r.test(n))||[0,'box'])[1]}
function stGrpHead(g,n){return `<h2 class="st-grp-h">${icon(stGrpIcon(g))}<span>${esc(g||'Sem tipo')}</span>${n!=null?`<small>${n}</small>`:''}</h2>`}
function stGrpOpts(k,cur){const g=[...new Set(stItems.filter(i=>i.stock===k&&i.grp).map(i=>i.grp))].sort((a,b)=>a.localeCompare(b,'pt-BR'));if(cur&&!g.includes(cur))g.push(cur);
 return `<option value=""${cur?'':' selected'}>Sem tipo</option>${g.map(x=>`<option value="${esc(x)}"${x===cur?' selected':''}>${esc(x)}</option>`).join('')}<option value="__new">+ Novo tipo</option>`}
function stItemDialog(it,stock){
 const k=it?.stock||stock||stCur(false);
 if(k==='bar'){navigate('g-salon');return}

 openModal(modalHead(it?'Editar item':'Novo item')+`<form id="st-item-form">
 <label class="field"><span>Área (estoque)</span><select name="stock" aria-label="Área (estoque)">${STOCKS.filter(x=>x[0]!=='bar').map(([s,l])=>`<option value="${s}"${s===k?' selected':''}>${l}</option>`).join('')}</select></label>
 <label class="field"><span>Nome do item</span><input name="name" required maxlength="120" value="${esc(it?.name||'')}" placeholder="Ex.: ÁGUA MINERAL 500 ML"></label>
 <div class="field-row"><label class="field"><span>Unidade</span><select name="unit" aria-label="Unidade">${(()=>{const cur=it?.unit||'UN',l=ST_UNITS.some(u=>u[0]===cur)?ST_UNITS:[...ST_UNITS,[cur,cur]];return l.map(([u,n])=>`<option value="${esc(u)}"${u===cur?' selected':''}>${esc(n)}</option>`).join('')})()}</select></label>
 <label class="field"><span>Tipo (opcional)</span><select name="grp-sel" aria-label="Tipo (opcional)">${stGrpOpts(k,it?.grp||'')}</select></label></div>
 <label class="field st-newgrp" hidden><span>Nome do novo tipo</span><input name="grp-new" maxlength="60" autocomplete="off" placeholder="Ex.: Bebidas"></label>
 ${it?`<p class="micro">${icon('info')}Saldo atual: <b>${stQ(it.qty)} ${esc(it.unit)}</b>. Para corrigir, faça um balanço em Lançar → Balanço.</p>`:`<label class="field"><span>Saldo inicial (o que tem hoje)</span><input name="initial" type="number" min="0" step="any" inputmode="decimal" placeholder="0"></label>`}
 <div class="dialog-actions">${it?`<button type="button" class="button outline" data-action="adm-st-item-toggle" data-id="${it.id}">${it.active===false?'Reativar':'Desativar'}</button>`:`<button type="submit" class="button outline" name="again" value="1">Salvar e cadastrar outro</button>`}<button class="button" type="submit">${icon('check')}Salvar</button></div></form>`);
 {const fm=document.getElementById('st-item-form');if(fm?.elements){const sel=fm.elements['grp-sel'],box=fm.querySelector('.st-newgrp');
  sel.addEventListener('change',()=>{box.hidden=sel.value!=='__new';if(!box.hidden)fm.elements['grp-new'].focus()});
  fm.elements.stock.addEventListener('change',()=>{sel.innerHTML=stGrpOpts(fm.elements.stock.value,'');box.hidden=true})}}
 document.getElementById('st-item-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),again=e.submitter?.name==='again',numOrNull=v=>{const s=String(v??'').trim().replace(',','.');if(!s)return null;const n=Number(s);return Number.isFinite(n)&&n>=0?n:NaN};
  const initial=it?null:numOrNull(f.get('initial'));
  if(Number.isNaN(initial)||initial>=1000000){toast('O saldo inicial precisa ser menor que um milhão e igual ou maior que zero.');return}
  if(f.get('grp-sel')==='__new'&&!String(f.get('grp-new')||'').trim()){toast('Escreva o nome do novo tipo.');e.target.elements['grp-new']?.focus();return}
  const data={stock:String(f.get('stock')),name:String(f.get('name')||'').trim().replace(/\s+/g,' '),unit:String(f.get('unit')||'UN').trim().toUpperCase(),grp:(f.get('grp-sel')==='__new'?String(f.get('grp-new')||''):String(f.get('grp-sel')||'')).trim().replace(/\s+/g,' ')||null};
  if(!data.name){toast('Informe o nome do item.');return}if(stItems.some(x=>x.id!==it?.id&&x.stock===data.stock&&x.name.toLowerCase()===data.name.toLowerCase())){toast('Já existe um item com esse nome neste estoque.');return}
  const buttons=[...e.target.querySelectorAll('[type=submit]')];
  if(buttons.some(b=>b.disabled))return;
  buttons.forEach(b=>b.disabled=true);
  try{
   const result=it?await sb.from('stock_items').update(data).eq('id',it.id).select('id').single():
    await sb.rpc('gav_stock_create_item',{p_stock:data.stock,p_name:data.name,p_unit:data.unit,p_grp:data.grp,p_initial:initial??0});
   if(result.error)throw result.error;
  }catch(error){
   toast(error.code==='23505'?'Já existe um item com esse nome neste estoque.':stErrText(error));
   return;
  }finally{buttons.forEach(b=>b.disabled=false)}
  await loadStock(true);view.stStock=data.stock;if(again){stItemDialog(null,data.stock);toast('Item salvo. Pode cadastrar o próximo.')}else{closeModal();render();toast(it?'Item atualizado.':'Item cadastrado.')}})}

/* ---------- Ações ---------- */
{const a0=admAction;admAction=async function(a,b,e){if(!a.startsWith('adm-st-'))return a0.call(this,a,b,e);const id=b.dataset.id,v=b.dataset.v;
 if(a==='adm-st-stock'){view.stStock=v;view.stSalQ='';render();return}
 if(a==='adm-st-go-buy'){navigate('o-stock-buy',{stStock:v});return}
 if(a==='adm-st-mode'){view.stMode=v;render();return}
 if(a==='adm-st-inc'||a==='adm-st-dec'){const d=stDraft()[stMode()],cur=Number(d[id])||0,nv=Math.max(0,cur+(a==='adm-st-inc'?1:-1));if(nv)d[id]=String(nv);else delete d[id];stDraftSave();const inp=document.querySelector(`[data-st-qty="${id}"]`);if(inp){inp.value=nv||'';inp.closest('.st-row')?.classList.toggle('picked',nv>0)}stFoot();return}
 if(a==='adm-st-clear'){const mode=stMode(),stock=stCur(false,false);confirmDialog('Limpar este rascunho?',`Os itens marcados de ${stName(stock)} para este tipo de lançamento serão removidos.`,'Limpar rascunho',()=>{clearStockDraft(mode,stock);closeModal();render()});return}
 if(a==='adm-st-save'){stSaveDialog();return}
 if(a==='adm-st-edit'){const m=stFindMove(id);if(m&&stCanEdit(m))stEditDialog(m);return}
 if(a==='adm-st-hist-stock'){view.stStock=v;render();return}
 if(a==='adm-st-undo'){const m=stFindMove(id),it=m&&stById(m.item_id);if(!m)return;closeModal();
  confirmDialog(`Desfazer ${m.type==='saida'?'a baixa':m.type==='entrada'?'a entrada':'o balanço'} de ${stQ(m.type==='ajuste'?m.delta:m.qty)} ${it?.unit||''} de ${it?.name||'item'}?`,'O saldo volta ao que era antes deste lançamento.','Desfazer',async()=>{const {error,count}=await sb.from('stock_moves').delete({count:'exact'}).eq('id',id);if(error||!count){toast(error?stErrText(error):'Não foi possível desfazer: só quem lançou, em até 3 dias, ou a gestão.');return}for(const k of Object.keys(stMonthCache))delete stMonthCache[k];closeModal();await loadStock(true);render();toast('Lançamento desfeito.')});return}
 if(a==='adm-st-margin'){view.stMargin=Number(v);render();return}
 if(a==='adm-st-copy'){const txt=stBuyText();if(!txt){toast('Nada para comprar.');return}try{await navigator.clipboard.writeText(txt);toast('Pedido copiado.')}catch(err){toast('Não foi possível copiar.')}return}
 if(a==='adm-st-export'){await stExportBuy();return}
 if(a==='adm-st-month'){const m=view.stMonth||today().slice(0,7),[y,mm]=m.split('-').map(Number),d=new Date(y,mm-1+Number(b.dataset.step),1),nm=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;if(nm>today().slice(0,7))return;view.stMonth=nm;render();return}
 if(a==='adm-st-month-retry'){delete stMonthCache[view.stMonth||today().slice(0,7)];render();return}
 if(a==='adm-st-type'){view.stType=v;render();return}
 if(a==='adm-st-moves-export'){await stExportMoves();return}
 if(a==='adm-st-item-new'){if(isManager())stItemDialog(null,v||null);return}
 if(a==='adm-st-item-edit'){const it=stById(id);if(it&&isManager())stItemDialog(it);return}
 if(a==='adm-st-item-toggle'){const it=stById(id);if(!it)return;const {error}=await sb.from('stock_items').update({active:it.active===false}).eq('id',id);if(error){toast(stErrText(error));return}await loadStock(true);closeModal();render();toast(it.active===false?'Item reativado.':'Item desativado. O histórico continua guardado.');return}
 if(a==='adm-st-showoff'){view.stShowOff=!view.stShowOff;render();return}}}
let stHistT=0;
// Digitação direta da quantidade (sem redesenhar a tela) e busca.
document.addEventListener('input',e=>{const i=e.target;if(!(i instanceof HTMLInputElement))return;
 if(i.hasAttribute('data-st-qty')){const d=stDraft()[stMode()],id=i.dataset.stQty;if(i.value==='')delete d[id];else d[id]=i.value;stDraftSave();i.closest('.st-row')?.classList.toggle('picked',i.value!=='');stFoot();return}
 if(i.hasAttribute('data-st-buy')){const ed=stBuyEdits(),id=i.dataset.stBuy,r=stCalc(stById(id)||{},stMargin());if(i.value===''||Number(i.value)===r.sug)delete ed[id];else ed[id]=Math.max(0,Math.round(Number(i.value)||0));stBuySave(ed);
 const P=stPlan(stCur(false)),selected=P.rows.filter(r=>P.buyOf(r)>0);
 const summary=document.querySelector('[data-st-plan-count]'),price=document.querySelector('[data-st-plan-price]');
 if(summary)summary.textContent=selected.length;
 const total=selected.reduce((sum,r)=>sum+P.buyOf(r)*r.price,0);
 if(price){price.hidden=!total;price.querySelector('b').textContent=brl(total)}
 return}
 if(i.hasAttribute('data-st-hist')){view.stHistQ=i.value;clearTimeout(stHistT);stHistT=setTimeout(()=>{const pos=i.selectionStart;render();const n=document.querySelector('[data-st-hist]');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}},250);return}
 if(i.hasAttribute('data-st-search')){const t=i.value.trim().toLowerCase();let any=false;document.querySelectorAll('.st-row').forEach(r=>{const ok=!t||r.dataset.stName.includes(t);r.hidden=!ok;if(ok)any=true});document.querySelectorAll('.st-group').forEach(g=>{g.hidden=![...g.querySelectorAll('.st-row')].some(r=>!r.hidden)});const n=document.querySelector('.st-none');if(n)n.hidden=any}});

/* ---------- Navegação ---------- */
Object.assign(OFFICE_PAGES,{'o-stock':oStock,'o-stock-out':oStockOut,'o-stock-hist':oStockHist,'o-stock-buy':oStockBuy,'o-stock-moves':oStockMoves,'o-stock-items':oStockItems});
Object.assign(PAGE_META,{'o-stock':['Estoque','Saldo'],'o-stock-buy':['Estoque','Pedido do mês'],'o-stock-moves':['Estoque','Histórico'],'o-stock-items':['Estoque','Configurar itens'],'o-stock-hist':['Estoque','Meus lançamentos']});
function isManagerSafe(){try{return isManager()}catch(e){return false}}
Object.defineProperty(PAGE_META,'o-stock-out',{get:()=>['Estoque','Lançar'],enumerable:true,configurable:true});
ROOTS.push(...STOCK_PAGES.filter(p=>!ROOTS.includes(p)));
for(const p of STOCK_PAGES)SECTOR_OF[p]='estoque';
AREA_TABS.estoque=[['o-stock','Saldo',['o-stock']],['o-stock-out','Lançar',['o-stock-out']],['o-stock-buy','Pedido do mês',['o-stock-buy']],['o-stock-moves','Histórico',['o-stock-moves','o-stock-hist']],['o-stock-items','Configurar itens',['o-stock-items']]];
function stBarItems(){
 const items=stActive('bar');
 return sectorTabs()+pageHead('Estoque','Itens do Bar','Cadastro compartilhado com o Salão. Nesta tela você vê o saldo do estoque.',headBtn('g-salon','Editar lista compartilhada'))+
  stNotice()+stChips('bar',false)+(items.length?`<div class="st-items">${items.map(it=>`<div class="st-item"><div class="grow"><strong>${esc(it.name)}</strong><small>${esc(it.grp||'Sem tipo')}</small></div><span class="st-bal"><b>${stQ(it.qty)}</b><small>${esc(it.unit)}</small></span></div>`).join('')}</div>`:
  `<div class="empty">A lista do Bar ainda está vazia.</div>`);
}
const stOfficeOn=(u=me())=>!(Array.isArray(u?.adm_modules)&&u.adm_modules.includes('sem-estoque'));
{const p0=officePages;officePages=function(){const r=p0();if(!isManager()&&isOffice()&&stOfficeOn()){r['o-stock-out']=oStockOut;r['o-stock-hist']=oStockHist}return r}}
{const s0=sectorTabs;sectorTabs=function(...x){if(SECTOR_OF[view.page]==='estoque'&&!isManager()){const t=[['o-stock-out','Lançar'],['o-stock-hist','Meus lançamentos']];return `<nav class="area-nav nav-tabs" aria-label="Telas do estoque">${t.map(([act,l])=>{const on=view.page===act;return `<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="${act}">${l}</button>`}).join('')}</nav>`}return s0.apply(this,x)}}
// Celular da gestão: botão próprio do Estoque.
{const n0=nav;nav=function(...x){const h=n0.apply(this,x);if(!isManager()||!/manager-nav/.test(h))return h;const on=STOCK_PAGES.includes(view.page);
 return h.replace(/<button class="active"( aria-current="page")? data-action="(o-hub|g-counts)">/,m=>on?m.replace('class="active"','class=""').replace(' aria-current="page"',''):m).replace(/(<button[^>]*data-action="g-asgs")/,`<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="o-stock">${icon('box')}Estoque</button>$1`)}}
{const n0=officeNav;officeNav=function(){if(!stOfficeOn())return n0();const on=['o-stock-out','o-stock-hist'].includes(view.page);return n0().replace(/(<button[^>]*data-action="profile")/,`<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="o-stock-out">${icon('box')}Estoque</button>$1`)}}
{const g0=officeSideGroups;officeSideGroups=function(){const g=g0();if(isManager()||!isOffice()||!stOfficeOn())return g;g[0][1].push(['o-stock-out','box','Lançar no estoque',['o-stock-out']],['o-stock-hist','history','Meus lançamentos',['o-stock-hist']]);return g}}
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;
 const grp=['Estoque',[['o-stock','box','Saldo',['o-stock']],['o-stock-out','plus','Lançar',['o-stock-out']],['o-stock-buy','cart','Pedido do mês',['o-stock-buy']],['o-stock-moves','history','Histórico',['o-stock-moves','o-stock-hist']],['o-stock-items','settings','Configurar itens',['o-stock-items']]]],i=g.findIndex(x=>x[0]==='Pessoas');g.splice(i<0?g.length:i,0,grp);return g}}
// Prioriza o estoque da primeira ruptura ou, na falta dela, o de menor cobertura.
function homeStockSummary(){
 const all=stError?[]:stActive().map(it=>stCalc(it,10));
 const zero=all.filter(c=>c.status==='zero'),low=all.filter(c=>c.status==='acaba').sort((a,b)=>a.days-b.days);
 const critical=[...zero,...low],review=all.filter(c=>c.status==='conferir').length;
 const target=critical[0]?.it.stock;
 const alert=target?{
  tone:zero.length?'late':'warn',area:'Estoque',ic:'box',
  title:[zero.length?plural(zero.length,'item zerado','itens zerados'):'',low.length?plural(low.length,'acaba','acabam')+' em menos de 7 dias':''].filter(Boolean).join(' · '),
  detail:critical.filter(c=>c.it.stock===target).slice(0,3).map(c=>c.it.name).join(' · ')+` · Pedido de ${stName(target)}`,
  action:'adm-st-go-buy',value:target
 }:null;
 return {total:all.length,critical:critical.length,review,error:stError,loaded:!!stLoadedAt,alert};
}
if(typeof PUSH_GO!=='undefined')PUSH_GO.push('o-stock','o-stock-out','o-stock-buy');

/* ---------- Salão → Configurações do Bar: turnos e quem faz o balanço ---------- */
// Fica em app_state (db.barCfg): os turnos com contagem dos garçons. O balanço do administrativo é no Estoque (Lançar), separado.

function barCfg(){const c=db.barCfg&&typeof db.barCfg==='object'?db.barCfg:{};return {shifts:['day','night'].includes(c.shifts)?c.shifts:'both'}}
const barShiftsOn=()=>{const v=barCfg().shifts;return v==='day'?[['DIA','Dia']]:v==='night'?[['NOITE','Noite']]:[['DIA','Dia'],['NOITE','Noite']]};
// A contagem do Bar é dos garçons, nos turnos ligados (a gestão confere e corrige em Conferências do Bar).
function canCountShift(k){return !!me()&&isWaiter()&&barShiftsOn().some(([x])=>x===k)}
function applyBarShifts(){const want=barShiftsOn();if(SHIFTS.map(x=>x[0]).join()!==want.map(x=>x[0]).join())SHIFTS.splice(0,SHIFTS.length,...want)}

function canCount(){return barShiftsOn().some(([k])=>canCountShift(k))}
const BAR_SHIFT_OPTS=[['both','Dia e noite','Entrada e saída dos turnos do dia e da noite.','clock'],['day','Só dia','Entrada e saída do turno do dia.','sun'],['night','Só noite','Entrada e saída do turno da noite.','moon']];

function oBarCfg(){const saved=barCfg(),c={...saved,...(view.barDraft||{})},dirty=Object.keys(view.barDraft||{}).some(k=>view.barDraft[k]!==saved[k]),opt=(key,[v,l,d,ic])=>`<button type="button" class="bar-opt${c[key]===v?' on':''}" role="radio" aria-checked="${c[key]===v}" data-action="adm-bar-set" data-key="${key}" data-v="${v}"><span class="bar-opt-ic">${icon(ic)}</span><span class="grow"><strong>${l}</strong><small>${d}</small></span><i class="bar-opt-dot" aria-hidden="true"></i></button>`;
 return sectorTabs()+pageHead('Salão','Configurações do Bar','O que vale só para o Bar. Escolha e toque em Salvar; a mudança vale para toda a equipe.')+
 `<section class="bar-cfg"><h2>Turnos com contagem dos garçons</h2><div class="bar-opts" role="radiogroup" aria-label="Turnos com contagem dos garçons">${BAR_SHIFT_OPTS.map(o=>opt('shifts',o)).join('')}</div>
 ${dirty?`<div class="bar-save"><button type="button" class="button" data-action="adm-bar-save">Salvar alteração</button><button type="button" class="button outline" data-action="adm-bar-undo">Cancelar</button></div>`:''}

 <p class="micro">A equipe do Salão confere o freezer e os armários. A lista de itens é compartilhada. As quantidades desta conferência e o saldo do estoque são registrados separadamente.</p>
 </section>`}
Object.assign(OFFICE_PAGES,{'o-bar':oBarCfg});
SECTOR_OF['o-bar']='garcom';
AREA_TABS.garcom.push(['o-bar','Configurações',['o-bar']]);
Object.assign(PAGE_META,{'o-bar':['Salão','Configurações do Bar']});
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;const s=g.find(x=>x[0]==='Salão');if(s)s[1].push(['o-bar','settings','Configurações do Bar',['o-bar']]);return g}}
{const r0=render;render=function(...x){applyBarShifts();return r0.apply(this,x)}}

OFFICE_PAGES['o-stock-out']=oStockOut;
{const a0=admAction;admAction=async function(a,b,e){
 if(a==='o-bar'&&isManager()){navigate('o-bar');return}

 // Escolher só marca a opção; vale depois de Salvar e confirmar.
 if(a==='adm-bar-set'){if(!isManager())return;const k=b.dataset.key,v=b.dataset.v,d={...(view.barDraft||{}),[k]:v};if(barCfg()[k]===v)delete d[k];view.barDraft=Object.keys(d).length?d:null;render();return}
 if(a==='adm-bar-undo'){view.barDraft=null;render();return}
 if(a==='adm-bar-save'){if(!isManager()||!view.barDraft)return;const k='shifts',v=view.barDraft.shifts,from=BAR_SHIFT_OPTS.find(o=>o[0]===barCfg().shifts)?.[1],to=BAR_SHIFT_OPTS.find(o=>o[0]===v)?.[1];if(!v){view.barDraft=null;render();return}
  confirmDialog(`Mudar para “${to}”?`,`Hoje está “${from}”. A mudança vale na hora para toda a equipe do Salão.`,'Salvar alteração',async()=>{const old=db.barCfg;db.barCfg={...barCfg(),[k]:v};view.barDraft=null;closeModal();render();if(!await persist()){db.barCfg=old;render();return}
  toast(k==='shifts'?({day:'Agora os garçons contam o Bar só de dia.',night:'Agora os garçons contam o Bar só à noite.',both:'Agora os garçons contam o Bar de dia e de noite.'})[v]:'')});return}
 return a0.call(this,a,b,e)}}

// Menu do administrativo por área: rotina, as funções do administrativo e o Estoque (nada misturado).
{const g0=officeSideGroups;officeSideGroups=function(){const g=g0();if(isManager()||!isOffice())return g;const all=g.flatMap(x=>Array.isArray(x[1])?x[1]:[]),take=ids=>all.filter(it=>ids.includes(it[0]));
 const rotina=take(['o-tasks']),est=take(['o-stock-out','o-stock-hist']).map(it=>it[0]==='o-stock-out'?[it[0],it[1],'Lançar',it[3]]:it),adm=all.filter(it=>![...rotina,...est].some(x=>x[0]===it[0]));
 return [['',rotina],['Administrativo',adm],['Estoque',est]].filter(x=>x[1].length)}}

/* ---------- Cadastro: funções do administrativo (por área, com o Estoque) ---------- */
const MOD_INFO={contratos:'Confere os contratos vendidos e aponta erros.',chamados:'Abre e acompanha os chamados.',notas:'Lança notas fiscais e cuida dos parceiros.',pedidos:'Faz e acompanha os pedidos de compra.',caixas:'Controla os caixas e os pagamentos.',estoque:'Registra entradas, baixas e balanços e vê os próprios lançamentos.'};
officeModulesField=function(u,role){const saved=Array.isArray(u?.adm_modules),cur=saved?u.adm_modules:DEFAULT_MODULES[role]||[],def=DEFAULT_MODULES[role]||[];
 const card=(k,l,ic,on,isDef)=>`<label class="mod-card"><input type="checkbox" name="modules" value="${k}" ${on?'checked':''} data-def="${isDef?1:0}"><span class="mod-ic">${icon(ic)}</span><span class="mod-txt"><strong>${l}${isDef?'<em>Padrão</em>':''}</strong><small>${MOD_INFO[k]||''}</small></span><span class="mod-sw" aria-hidden="true"></span></label>`;
 return `<fieldset class="mods"><legend>O que esta pessoa faz</legend>
 <div class="mod-fixed">${icon('tasks')}<span><strong>Cronograma de tarefas</strong><small>Todo o administrativo tem.</small></span>${icon('check','mod-ok')}</div>
 <p class="mods-label">Administrativo</p><div class="mod-grid">${ADM_MODULES.map(([k,l,ic])=>card(k,l,ic,cur.includes(k),def.includes(k))).join('')}</div>
 <p class="mods-label">Estoque</p><div class="mod-grid">${card('estoque','Lançar no estoque','box',!!u&&!cur.includes('sem-estoque'),false)}</div>
 <button type="button" class="link-btn mods-reset" data-action="adm-mods-default">Voltar ao padrão da função</button></fieldset>`};
{const a0=admAction;admAction=async function(a,b,e){if(a!=='adm-mods-default')return a0.call(this,a,b,e);b.closest('.mods')?.querySelectorAll('input[name=modules]').forEach(i=>{i.checked=i.dataset.def==='1'})}}

/* ---------- Lançar em etapas: escolhe o tipo, a área (pop-up), marca os itens e confirma ---------- */
// Cada lançamento começa e termina: nada fica marcado de uma baixa para a outra sem ninguém ver.
const ST_START={saida:'Algo saiu do estoque: marque o que foi pego.',entrada:'Chegou compra: informe quanto chegou.',ajuste:'Conferir a prateleira e corrigir o saldo.'};
function stTodayList(){const mgr=isManager(),mine=mgr?stMoves.filter(m=>!m.count_key&&(m.date===today()||spDay(m.created_at)===today())):stMoves.filter(m=>!m.count_key&&m.created_by===authId&&spDay(m.created_at)===today()),list=[...mine].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))),hist=`<button class="text-btn" data-action="${mgr?'o-stock-moves':'o-stock-hist'}">${mgr?'Ver histórico':'Ver todas'}</button>`;
 return list.length?`<div class="section-title"><h2>${mgr?'Lançado hoje':'Seus lançamentos de hoje'}</h2>${hist}</div><div class="st-moves">${list.slice(0,40).map(x=>stMoveRow(x,true)).join('')}</div>`:`<p class="st-more micro">Nada lançado hoje. ${hist}</p>`}
function stStartPage(){const modes=stModesAll();
 return sectorTabs()+pageHead('Estoque','Lançar','O que aconteceu? Escolha o tipo e depois o estoque.')+stNotice()+
 `<div class="st-start">${modes.map(m=>{const [ic,l]=ST_MODE_INFO[m];return `<button class="st-start-btn" data-action="adm-st-begin" data-v="${m}">${icon(ic)}<span><b>${l==='Baixa'?'Dar baixa':l==='Entrada'?'Registrar entrada':'Fazer balanço'}</b><small>${ST_START[m]}</small></span>${icon('chevron','chevron')}</button>`}).join('')}</div>`+stTodayList()}
// Tipos de lançamento para quem tem acesso ao estoque.
function stModesAll(){const bal=isManager()||isOffice()&&stOfficeOn();return ST_MODES.map(m=>m[0]).filter(m=>m!=='ajuste'||bal)}
function stAreasFor(mode){return stModesAll().includes(mode)?STOCKS:[]}
function stBeginDialog(mode){const areas=stAreasFor(mode);if(!areas.length)return;const [,l]=ST_MODE_INFO[mode];
 if(areas.length===1){stBegin(mode,areas[0][0]);return}
 openModal(modalHead(`${l==='Baixa'?'Dar baixa':l==='Entrada'?'Registrar entrada':'Fazer balanço'}: em qual estoque?`)+`<div class="st-area-pick">${areas.map(([k,n,aic])=>{const pend=stPicked(mode,k).length;return `<button class="st-area-btn" data-action="adm-st-area-go" data-mode="${mode}" data-v="${k}">${icon(aic)}<span><b>${n}</b><small>${pend?`Continuar: ${plural(pend,'item marcado','itens marcados')}`:`${stActive(k).length} itens`}</small></span>${icon('chevron','chevron')}</button>`}).join('')}</div>`)}
function stBegin(mode,stock){view.stMode=mode;view.stStock=stock;view.stSess=true;closeModal();render();window.scrollTo({top:0,behavior:'instant'})}
function stEndSess(){view.stSess=false;render();window.scrollTo({top:0,behavior:'instant'})}
{const o0=oStockOut;oStockOut=function(...x){if(!view.stSess)return stStartPage();const h=o0.apply(this,x),mode=stMode(),k=stCur(false,false),[ic,l]=ST_MODE_INFO[mode];
 const head=`<div class="st-sess"><span class="st-sess-ic">${icon(ic)}</span><div class="grow"><small>${l==='Baixa'?'Dando baixa':l==='Entrada'?'Registrando entrada':'Fazendo balanço'} em</small><b>${esc(stName(k))}</b></div><button class="button outline compact" data-action="adm-st-cancel">${icon('close')}${stPicked(mode,k).length?'Cancelar':'Sair'}</button></div>`;
 const i=h.indexOf('<div class="st-launch-options">'),end='</section></div>',j=i<0?-1:h.indexOf(end,i);
 let out=j<0?h:h.slice(0,i)+head+h.slice(j+end.length);
 // A lista de hoje fica na tela inicial; aqui só o lançamento em andamento.
 const t=out.indexOf('<div class="section-title"><h2>'+(isManager()?'Hoje':'Seus lançamentos de hoje'));if(t>=0)out=out.slice(0,t);
 return out.replace(/<p class="st-more">[\s\S]*?<\/p>\s*$/,'')}}
OFFICE_PAGES['o-stock-out']=oStockOut;
{const a0=admAction;admAction=async function(a,b,e){
 if(a==='adm-st-begin'){stBeginDialog(b.dataset.v);return}
 if(a==='adm-st-area-go'){stBegin(b.dataset.mode,b.dataset.v);return}
 if(a==='adm-st-cancel'){const mode=stMode(),k=stCur(false,false),n=stPicked(mode,k).length;if(!n){stEndSess();return}
  confirmDialog(`Cancelar ${mode==='saida'?'esta baixa':mode==='entrada'?'esta entrada':'este balanço'}?`,`${plural(n,'item marcado','itens marcados')} em ${stName(k)} não serão lançados.`,'Cancelar lançamento',()=>{clearStockDraft(mode,k);closeModal();stEndSess()});return}
 if(a==='o-stock-out'){view.stSess=false}
 return a0.call(this,a,b,e)}}
// Configurações do Bar: escolha não salva é descartada ao sair da página.
{const n0=navigate;navigate=function(page,...x){if(page!=='o-bar')view.barDraft=null;return n0.call(this,page,...x)}}

/* ---------- Salão: auditoria da reposição ---------- */
// Reposição pelas contagens (entrada − saída anterior, em cada passagem de turno) × saída do depósito do Bar
// (baixas lançadas no Estoque e diferenças de balanço). O app não dá baixa sozinho: a diferença é o que se audita.
const AUDIT_DAYS=[7,15,30];
function barAudit(days){
 const to=today(),from=addDays(to,-(days-1)),inP=d=>d>=from&&d<=to;
 const all=Object.values(counts),ents=all.filter(c=>phaseOf(c)==='entrada'&&inP(c.date)),outs=all.filter(c=>phaseOf(c)==='saida'&&inP(c.date));
 const names=[...countItems()],key=n=>String(n).normalize('NFC').trim().toLowerCase(),byKey=Object.fromEntries(names.map(n=>[key(n),n]));
 const rows=Object.fromEntries(names.map(n=>[n,{n,rep:0,gone:0,pairs:0,skipped:0,pass:[],out:0,adj:0,moves:[],stock:false}]));
 // Passagens: cada entrada com a saída imediatamente anterior.
 let passOk=0;const passMiss=[];
 for(const e of ents.sort((a,b)=>countOrder(a).localeCompare(countOrder(b)))){
  const before=barPassageExit(e);
  if(before)passOk++;else passMiss.push(e);
  for(const n of names){
   const a=qtyOf(before,n),b=qtyOf(e,n),r=rows[n];
   if(a==null||b==null){if(a!=null||b!=null)r.skipped++;continue}
   const v=b-a;
   r.pairs++;
   if(v>0)r.rep+=v;if(v<0)r.gone+=-v;
   r.pass.push({from:before,to:e,v});
  }
 }
 const noIn=outs.filter(x=>!countOf(x.date,x.shift+':E'));
 // Depósito do Bar: baixas e balanços do período.
 const items=stItems.filter(i=>i.stock==='bar'),itemName=Object.fromEntries(items.map(i=>[i.id,byKey[key(i.name)]]));for(const i of items)if(itemName[i.id])rows[itemName[i.id]].stock=true;
 let balanceAt=null;
 for(const m of stMoves){const n=itemName[m.item_id];if(m.count_key||!n||!inP(m.date))continue;const r=rows[n];
  if(m.type==='saida'){r.out+=Number(m.qty)||0;r.moves.push(m)}
  else if(m.type==='ajuste'){const d=Number(m.delta)||0;if(d<0){r.adj-=d;r.moves.push(m)}if(!balanceAt||m.date>balanceAt)balanceAt=m.date}}
 const list=Object.values(rows).map(r=>{
  const daysWithPassage=new Set(r.pass.map(x=>x.to.date));
  const dep=r.out+r.adj,diff=r.stock&&r.pairs?r.rep-dep:null;
  const partial=diff!=null&&(r.skipped>0||r.moves.some(m=>!daysWithPassage.has(m.date)));
  return {...r,dep,diff,partial};
 });
 return {from,to,days,list,passOk,passMiss,noIn,balanceAt,hasStock:items.length>0}}
const auditPill=(d,partial)=>d==null?'<i class="var zero">Sem comparação</i>':partial?'<i class="var alert">Comparação parcial</i>':d===0?'<i class="var zero">Bate</i>':d>0?`<i class="var alert">+${d} no Bar</i>`:`<i class="var alert">${-d} a menos no Bar</i>`;
function oBarAudit(){if(!isManager())return '<div class="empty">Somente a gestão.</div>';
 const days=AUDIT_DAYS.includes(view.auditDays)?view.auditDays:7,a=barAudit(days),only=view.auditAll!==true;
 const head=sectorTabs()+pageHead('Salão','Auditoria da reposição','O que foi reposto na geladeira e nos armários (pelas contagens) comparado com o que saiu do depósito do Bar (lançamentos do Estoque).');
 if(countsError)return head+`<div class="notice">${icon('info')}<div><strong>Conferências indisponíveis</strong>${esc(countsError)}</div></div>`;
 if(stError)return head+`<div class="notice">${icon('info')}<div><strong>Estoque indisponível</strong>${esc(stError)}</div></div>`;
 if(!stLoadedAt)return head+`<div class="empty">${icon('clock')}Carregando o estoque…</div>`;
 const touched=a.list.filter(r=>r.rep||r.gone||r.dep);
 const bad=touched.filter(r=>!r.partial&&r.diff!=null&&r.diff!==0),missing=touched.filter(r=>r.partial||r.diff==null),gone=touched.filter(r=>r.gone);
 const shown=(only?touched.filter(r=>r.partial||r.diff!==0):touched).sort((x,y)=>Math.abs(y.diff)-Math.abs(x.diff)||x.n.localeCompare(y.n));
 const chips=`<div class="audit-period" role="group" aria-label="Período">${AUDIT_DAYS.map(d=>`<button class="${d===days?'on':''}" aria-pressed="${d===days}" data-action="o-audit-days" data-v="${d}">${d} dias</button>`).join('')}</div>`;
 const kpi=(n,l,cls='')=>`<div class="audit-kpi ${cls}"><b>${n}</b><span>${l}</span></div>`;
 const kpis=`<div class="audit-kpis">${kpi(touched.length-bad.length-missing.length,'itens batem','ok')}${kpi(bad.length,'com diferença',bad.length?'bad':'')}${kpi(gone.length,'diminuíram na passagem',gone.length?'bad':'')}${kpi(missing.length,'parciais ou sem comparação',missing.length?'warn':'')}</div>`;
 const notes=[!a.passOk?`<div class="notice">${icon('info')}<div><strong>Ainda sem passagens de turno no período</strong>A reposição aparece quando houver a saída de um turno e a entrada do seguinte.</div></div>`:'',
  a.noIn.length||a.passMiss.length?`<div class="notice">${icon('info')}<div><strong>Contagens faltando</strong>${plural(a.noIn.length+a.passMiss.length,'passagem ficou','passagens ficaram')} sem as duas contagens (${[...a.noIn.map(c=>`${shiftLabel(c.shift)} ${shortDate(c.date)}`),...a.passMiss.map(c=>`${shiftLabel(c.shift)} ${shortDate(c.date)}`)].slice(0,4).join(', ')}). A reposição dessas passagens não entra na conta.</div></div>`:'',
  !a.balanceAt?`<div class="notice">${icon('info')}<div><strong>Sem balanço do depósito no período</strong>A saída do depósito considera só as baixas lançadas. Um balanço do Bar em Estoque → Lançar mostra também o que saiu sem baixa.</div></div>`:''].join('');
 const row=r=>`<button class="audit-row${r.diff?' bad':''}" data-action="o-audit-item" data-v="${esc(r.n)}"><span class="audit-name"><strong>${esc(r.n)}</strong>${auditPill(r.diff,r.partial)}</span><span class="audit-nums"><span><small>Repôs (contagens)</small><b>${r.pairs?r.rep:'—'}</b></span><span><small>Saiu do depósito</small><b>${r.stock?r.dep:'—'}</b></span><span><small>Diferença</small><b class="${r.diff&&!r.partial?'neg':''}">${r.diff>0?'+':''}${r.diff??'—'}</b></span></span>${r.gone?`<span class="audit-gone">${icon('info')}Diminuiu ${r.gone} na passagem de turno</span>`:''}</button>`;
 const listHtml=shown.length?`<div class="audit-list">${shown.map(row).join('')}</div>`:`<div class="empty">${icon('check')}${touched.length?'Tudo bate no período.':'Nada foi reposto nem lançado no período.'}</div>`;
 return head+chips+`<p class="micro">${dateBR(a.from)} a ${dateBR(a.to)} · ${plural(a.passOk,'passagem de turno','passagens de turno')} com as duas contagens${a.balanceAt?` · último balanço do depósito em ${dateBR(a.balanceAt)}`:''}</p>`+kpis+notes+`<div class="section-title"><h2>${only?'Diferenças e comparações incompletas':'Todos os itens'}</h2><button class="chip-toggle${only?'':' on'}" data-action="o-audit-all" aria-pressed="${!only}">Mostrar todos</button></div>`+listHtml+
 `<details class="audit-how"><summary>Como ler</summary><ul><li><b>Repôs (contagens):</b> em cada passagem de turno, a entrada menos a saída anterior. É o que entrou na geladeira e nos armários.</li><li><b>Saiu do depósito:</b> baixas do Bar lançadas no Estoque, mais o que os balanços do depósito acharam a menos.</li><li><b>+N no Bar:</b> a reposição medida foi maior que a saída registrada do depósito.</li><li><b>N a menos no Bar:</b> a reposição medida foi menor que a saída registrada. Confira os registros e a passagem de turno.</li><li><b>Comparação parcial:</b> faltam conferências ou há lançamentos datados de dias sem passagem comparável.</li></ul></details>`}
function barAuditDialog(n){const a=barAudit(AUDIT_DAYS.includes(view.auditDays)?view.auditDays:7),r=a.list.find(x=>x.n===n);if(!r)return;
 // Por dia: reposto pelas contagens × saída do depósito. O dia que não bate fica destacado.
 const byDay={};const at=d=>byDay[d]||(byDay[d]={rep:0,gone:0,dep:0,pairs:0,moves:[]});
 for(const x of r.pass){const g=at(x.to.date);g.pairs++;if(x.v>0)g.rep+=x.v;else g.gone+=-x.v}
 for(const m of r.moves){const g=at(m.date);g.dep+=m.type==='saida'?Number(m.qty)||0:-(Number(m.delta)||0);g.moves.push(m)}
 const dayRows=Object.keys(byDay).sort().reverse().map(d=>{const g=byDay[d],df=g.pairs&&r.stock?g.rep-g.dep:null;return `<tr class="${df?'bad':''}"><td>${shortDate(d)}${g.gone?`<small class="neg">diminuiu ${g.gone} na passagem</small>`:''}${g.moves.filter(m=>m.type==='ajuste').map(m=>`<small>balanço ${Number(m.delta)>0?'+':''}${Number(m.delta)}</small>`).join('')}</td><td>${g.pairs?g.rep:'—'}</td><td>${r.stock?g.dep:'—'}</td><td>${df==null?'—':df?`<i class="var alert">${df>0?'+':''}${df}</i>`:'<i class="var zero">bate</i>'}</td></tr>`}).join('');
 openModal(modalHead(esc(n))+`<p class="subtitle">${dateBR(a.from)} a ${dateBR(a.to)}</p><div class="audit-kpis three">${[['Repôs',r.pairs?r.rep:'—'],['Saiu do depósito',r.stock?r.dep:'—'],['Diferença',(r.diff>0?'+':'')+(r.diff??'—')]].map(([l,v],i)=>`<div class="audit-kpi ${i===2&&r.diff?'bad':''}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
 <p class="micro">${r.diff==null?'Faltam dados para comparar este item.':r.partial?'Comparação parcial. Há conferências faltando ou movimentos registrados em datas sem passagem comparável. Confira também se a reposição foi registrada em um dia e conferida no seguinte.':r.diff>0?`Entrou ${r.diff} a mais na geladeira e nos armários do que saiu do depósito: confira os registros de saída do depósito e a passagem de turno.`:r.diff<0?`A reposição medida ficou ${-r.diff} abaixo da saída registrada do depósito. Confira os registros.`:'O que foi reposto bate com o que saiu do depósito.'}</p>
 <h3 class="audit-sub">Dia a dia</h3>${dayRows?`<div class="table-wrap"><table class="count-table audit-days"><thead><tr><th>Dia</th><th>Repôs</th><th>Depósito</th><th></th></tr></thead><tbody>${dayRows}</tbody></table></div>`:`<p class="micro">${r.stock?'Nada reposto nem lançado no período.':'Item sem cadastro no estoque do Bar.'}</p>`}
 <div class="space"></div><button class="button outline" data-action="close-modal">Fechar</button>`)}
OFFICE_PAGES['o-bar-audit']=oBarAudit;
SECTOR_OF['o-bar-audit']='garcom';
{const i=AREA_TABS.garcom.findIndex(x=>x[0]==='o-bar');AREA_TABS.garcom.splice(i<0?AREA_TABS.garcom.length:i,0,['o-bar-audit','Auditoria',['o-bar-audit']])}
Object.assign(PAGE_META,{'o-bar-audit':['Salão','Auditoria da reposição']});
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;const s=g.find(x=>x[0]==='Salão');if(s){const i=s[1].findIndex(x=>x[0]==='o-bar');s[1].splice(i<0?s[1].length:i,0,['o-bar-audit','chart','Auditoria da reposição',['o-bar-audit']])}return g}}
{const n0=navigate;navigate=function(page,...x){const r=n0.call(this,page,...x);if(page==='o-bar-audit'&&(!stLoadedAt||Date.now()-stLoadedAt>60000))loadStock(true).then(()=>{if(view.page==='o-bar-audit')render()});return r}}
{const a0=admAction;admAction=async function(a,b,e){
 if(a==='o-bar-audit'&&isManager()){navigate('o-bar-audit');return}
 if(a==='o-audit-days'){view.auditDays=Number(b.dataset.v);render();return}
 if(a==='o-audit-all'){view.auditAll=view.auditAll!==true;render();return}
 if(a==='o-audit-item')return barAuditDialog(b.dataset.v);
 return a0.call(this,a,b,e)}}
