/* ---------- Estoque: administrativo, recreação, bar e limpeza ----------
 Itens cadastrados pela gestão. Cada movimento (baixa, entrada ou balanço) fica em stock_moves e o banco calcula o saldo.
 O administrativo registra baixas e entradas; a gestão também faz balanços e monta o pedido do mês. */
Object.assign(icons,{cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.6l2.4 11.2h11.2l2-8H6.3"/>'});
const STOCKS=[['adm','Administrativo','briefcase'],['rec','Recreação','kids'],['bar','Bar','cup'],['limp','Limpeza','spray']];
const STOCK_PAGES=['o-stock','o-stock-out','o-stock-hist','o-stock-buy','g-buy','o-stock-moves','o-stock-items','g-salon'];
const STOCK_WINDOW=120,ST_MARGINS=[0,10,20,30],ST_UNITS=[['UN','Unidade'],['CX','Caixa'],['PCT','Pacote'],['FD','Fardo'],['RL','Rolo'],['PAR','Par'],['PC','Peça'],['L','Litro'],['KG','Quilo'],['GL','Galão']];
let stItems=[],stMoves=[],stCfg={},stError='',stLoadedAt=0,stLoading=null,stMonthCache={},stIdx=null;
const stName=k=>STOCKS.find(s=>s[0]===k)?.[1]||k;
// Pedido do mês: sempre os próximos 30 dias, como no Bar (o prazo por área saiu).
const stCover=()=>30;
const stNum=v=>Number(v)||0;
const stQ=v=>{const n=Math.round(stNum(v)*100)/100;return n.toLocaleString('pt-BR',{maximumFractionDigits:2})};
const st1=v=>v==null||!Number.isFinite(v)?'—':(Math.round(v*10)/10).toLocaleString('pt-BR',{maximumFractionDigits:1});
const stById=id=>stItems.find(i=>i.id===id);
// O Bar não usa stock_items: são os itens do salão, controlados pela contagem dos garçons.
const stActive=k=>stItems.filter(i=>i.active!==false&&(k==='bar'?i.stock==='bar':i.stock!=='bar'&&(!k||k==='all'||i.stock===k))).sort((a,b)=>String(a.grp||'').localeCompare(String(b.grp||''),'pt-BR')||String(a.name).localeCompare(String(b.name),'pt-BR'));
function stErrText(error){
 const message=error?.message||'';
 if(/^(42P01|42883|PGRST20[0245])$/.test(error?.code||'')||/schema cache/i.test(message))return 'Falta atualizar o banco: execute supabase/estoque.sql no Supabase.';
 if(/fetch|network/i.test(message))return 'Sem internet. Tente de novo.';
 if(error?.code==='42501'||/row-level|permission/i.test(message))return 'Seu perfil não pode fazer isso no estoque.';
 return message||'Não foi possível salvar.';
}

// Itens do Bar = lista da contagem: o banco mantém os dois iguais (uma vez por sessão, e quando a lista muda).
let stBarSyncSig='';async function stBarSync(){if(typeof countItems!=='function')return;const l=countItems().map(n=>({name:n,grp:typeof groupOf==='function'?groupOf(n):null})),sig=JSON.stringify(l);if(!l.length||sig===stBarSyncSig)return;try{const r=await sb.rpc('gav_stock_bar_sync',{p_items:l});if(!r.error)stBarSyncSig=sig}catch(e){}}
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
   await stBarSync();
   const [items,moves,cfg]=await Promise.all([fetchAll('stock_items','*',q=>q,'id'),fetchAll('stock_moves','*',q=>q.gte('date',since),'id'),fetchAll('stock_config','*',q=>q,'stock')]);
   if(!current())return;
   stItems=items;stMoves=moves;stCfg=Object.fromEntries(cfg.map(c=>[c.stock,c]));stIdx=null;stError='';stLoadedAt=Date.now();
  }catch(e){if(current())stError=stErrText(e)}
 })();
 stLoading=request;
 try{await request}finally{if(stLoading===request)stLoading=null}
}
{const a0=loadAdm;loadAdm=async function(...x){const r=await a0.apply(this,x);await loadStock();return r}}
{const n0=navigate;navigate=function(page,...x){const r=n0.call(this,page,...x);if(STOCK_PAGES.includes(page)&&(!stLoadedAt||Date.now()-stLoadedAt>60000))loadStock(true).then(()=>{if(STOCK_PAGES.includes(view.page))render()});return r}}

/* ---------- Cálculos ---------- */
// Movimentos de cada item, na ordem em que aconteceram.
function stIndex(){if(stIdx&&stIdx.src===stMoves)return stIdx.map;const map=new Map();for(const m of [...stMoves].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.created_at).localeCompare(String(b.created_at)))){if(!map.has(m.item_id))map.set(m.item_id,[]);map.get(m.item_id).push(m)}stIdx={src:stMoves,map};return map}
// Saída = baixas + o que sumiu nos balanços (diferença negativa). O saldo inicial (primeiro lançamento, um balanço que partiu do zero) não conta.
// Sobra no balanço (diferença positiva) não abate a média: pode ser compra que chegou sem entrada lançada (mesma regra do Bar).
function stOut(ms,from,to){let sold=0,loss=0;ms.forEach((m,i)=>{if(m.date<from||m.date>to)return;if(m.type==='saida')sold+=stNum(m.qty);else if(m.type==='ajuste'&&!(i===0&&stNum(m.delta)===stNum(m.qty))&&stNum(m.delta)<0)loss+=-stNum(m.delta)});return {sold,loss,out:sold+loss}}
function stCalc(it,margin=0){const t=today(),ms=stIndex().get(it.id)||[],first=ms.length?ms.reduce((a,m)=>m.date<a?m.date:a,ms[0].date):null,qty=stNum(it.qty),min=0,C=stCover(it.stock);
 let rate=null,n=0,sold=0,loss=0,prev=null;
 if(first){const start=first>addDays(t,-29)?first:addDays(t,-29);n=diffDays(start,t)+1;({sold,loss}=stOut(ms,start,t));rate=(sold+loss)/n;
  if(first<=addDays(t,-59)){const p=stOut(ms,addDays(t,-59),addDays(t,-30));prev=p.out/30}}
 const days=rate>0?qty/rate:null,need=rate!=null?rate*C*(1+margin/100):0;
 let sug=Math.max(0,Math.ceil(need-qty-1e-9));
 const used=rate>0||min>0,status=qty<=0&&used?'zero':rate>0&&days<7?'acaba':(rate>0&&days<C)||(min>0&&qty<min)?'pedir':!first?'novo':rate===0&&qty>0?'parado':'ok';
 const trend=prev!=null&&prev>0&&rate!=null?(rate-prev)/prev:null;
 return {it,qty,rate,n,sold,loss,days,need,sug,status,trend,short:first&&n<7,cover:C,price:stNum(it.price)}}
const ST_RANK={zero:0,acaba:1,pedir:2,ok:3,parado:4,novo:5};
const stStatusTag=s=>({zero:`<span class="st-tag crit">Zerado</span>`,acaba:`<span class="st-tag crit">Acaba em menos de 7 dias</span>`,pedir:`<span class="st-tag warn">Pedir</span>`,parado:`<span class="st-tag mute">Sem saída</span>`,novo:`<span class="st-tag mute">Sem lançamentos</span>`}[s]||'');
function stMonthMoves(m){const start=m+'-01';return start>=addDays(today(),-STOCK_WINDOW)?stMoves.filter(x=>x.date.slice(0,7)===m):stMonthCache[m]?.rows}
// Gastos do mês: consumo (baixas × preço do item) e compras (entradas × preço pago).
function stSpend(moves,k){let cons=0,buy=0;for(const m of moves||[]){const it=stById(m.item_id);if(!it||(k&&k!=='all'&&it.stock!==k))continue;if(m.type==='saida')cons+=stNum(m.qty)*stNum(it.price);else if(m.type==='entrada')buy+=stNum(m.qty)*stNum(m.price??it.price)}return {cons,buy}}

/* ---------- Pedaços de tela ---------- */
function stNotice(){return stError?`<div class="notice warn">${icon('info')}<div>${esc(stError)}</div></div>`:!stLoadedAt?`<p class="micro">Carregando o estoque…</p>`:''}
function stChips(cur,all,act='adm-st-stock',noBar=!isManager(),cnt=stCount){const opts=[...(all?[['all','Todos','box']]:[]),...STOCKS.filter(s=>!(noBar&&s[0]==='bar'))];return `<div class="st-chips" role="group" aria-label="Estoque">${opts.map(([k,l,ic])=>`<button class="${k===cur?'on':''}" data-action="${act}" data-v="${k}" aria-pressed="${k===cur}">${icon(ic)}${l}<b>${cnt(k)}</b></button>`).join('')}</div>`}
const stCur=(all,noBar=!isManager())=>{const v=view.stStock;return v&&(all||v!=='all')&&(v==='all'||STOCKS.some(s=>s[0]===v))&&!(noBar&&v==='bar')?v:all?'all':noBar?'adm':'bar'};
// Bar = itens do salão: saldo pela última contagem dos garçons; média e sugestão do pedido do salão (contagens + reposições).
function stBarRows(margin=10){if(!isManager()||typeof buyPlan!=='function')return [];let P;try{P=buyPlan(30,margin)}catch(e){return []}
 return P.rows.map(r=>{const qty=r.stockNow??r.stock,rate=r.rate,days=r.cover,status=qty===0?'zero':rate>0&&days!=null&&days<7?'acaba':rate>0&&days!=null&&days<30?'pedir':rate==null?'novo':rate===0&&qty>0?'parado':'ok';
  return {it:{id:'bar:'+r.name,stock:'bar',name:r.name,unit:'UN',grp:r.group},qty:qty??0,last:r.stock,rate,n:30,days,sug:r.suggest||0,status,price:0,bar:true}})}
function stCount(k){if(k==='bar')return stActive('bar').length||(isManager()&&typeof countItems==='function'?countItems().length:0);if(k==='all')return stActive().length+stCount('bar');return stActive(k).length}
const stCalcs=(k,margin=10)=>[...(k==='bar'?[]:stActive(k).map(it=>stCalc(it,margin))),...(k==='all'||k==='bar'?stBarRows(margin):[])];
// Telas do salão (pedido e itens da contagem) mostradas dentro do Estoque, no Bar.
function stEmbed(h,title,sub){h=h.replace(/^\s*<nav class="area-nav[\s\S]*?<\/nav>/,'').replace(/(<p class="eyebrow">)[^<]*(<\/p><h1>)[^<]*(<\/h1>)/,`$1Estoque$2${title}$3`);
 const i=h.indexOf('<p class="subtitle page-sub">'),chips=stChips('bar',false);if(i<0)return sectorTabs()+h+chips;const j=h.indexOf('</p>',i)+4;return sectorTabs()+h.slice(0,i)+`<p class="subtitle page-sub">${sub}</p>`+chips+h.slice(j)}
function stEmpty(k){return `<div class="empty st-empty">${icon('box')}<div>Nenhum item ${k&&k!=='all'?'em '+esc(stName(k)):'no estoque'} ainda.${isManager()?`<br><button class="button compact" data-action="adm-st-item-new" data-v="${k&&k!=='all'?k:''}">${icon('plus')}Cadastrar item</button>`:' A gestão cadastra os itens.'}</div></div>`}
function stMoveRow(m,undo){const it=stById(m.item_id),T={saida:['Baixa','out'],entrada:['Entrada','in'],ajuste:['Balanço','adj']}[m.type],d=stNum(m.delta);
 return `<div class="st-move ${T[1]}"><span class="st-mv-type">${T[0]}</span><div class="grow"><strong>${esc(it?.name||'Item removido')}</strong><small>${esc(stName(it?.stock))} · ${dateBR(m.date)}${m.created_at?' às '+timeOf(m.created_at):''} · ${esc(shortName(m.created_by_name||'—'))}${m.to_whom?' · para '+esc(m.to_whom):''}${m.note?' · '+esc(m.note):''}${m.edited_at?` · <em>corrigido${m.edited_by_name&&m.edited_by_name!==m.created_by_name?' por '+esc(shortName(m.edited_by_name)):''}</em>`:''}</small></div>
 <div class="st-mv-num"><b class="${d<0?'neg':d>0?'pos':''}">${m.type==='ajuste'?(d>0?'+':'')+stQ(d):(m.type==='saida'?'−':'+')+stQ(m.qty)}</b><small>saldo ${stQ(m.balance)} ${esc(it?.unit||'')}</small></div>${undo&&stCanEdit(m)?`<button class="icon-btn" data-action="adm-st-edit" data-id="${m.id}" aria-label="Corrigir ou desfazer" title="Corrigir ou desfazer">${icon('edit')}</button>`:''}</div>`}
// Quem deu a baixa corrige ou desfaz a própria por até 3 dias; a gestão, qualquer lançamento.
const stCanEdit=m=>!m.count_key&&(isManager()||(m.created_by===authId&&(m.type==='saida'||m.type==='entrada')&&spDay(m.created_at)>=addDays(today(),-3)));
const stCanUndo=stCanEdit;
const stFindMove=id=>stMoves.find(x=>x.id===id)||Object.values(stMonthCache).flat().find(x=>x.id===id);
function stEditDialog(m){const it=stById(m.item_id),T={saida:'baixa',entrada:'entrada',ajuste:'balanço'}[m.type];
 openModal(modalHead('Corrigir '+T)+`<form id="st-edit-form"><p class="subtitle"><b>${esc(it?.name||'Item')}</b> · ${esc(stName(it?.stock))} · ${dateBR(m.date)}${m.created_at?' às '+timeOf(m.created_at):''} · lançado por ${esc(shortName(m.created_by_name||'—'))}</p>
 ${m.type==='ajuste'?`<p class="micro">${icon('info')}A quantidade de um balanço não se corrige: desfaça e faça o balanço de novo em Lançar → Balanço.</p>`:`<label class="field"><span>Quantidade (${esc(it?.unit||'')})</span><input type="number" name="qty" min="0.01" step="any" inputmode="decimal" required value="${esc(stNum(m.qty))}"></label>`}
 ${m.type==='saida'?`<label class="field"><span>Para quem / onde (opcional)</span><input name="to" maxlength="80" value="${esc(m.to_whom||'')}"></label>`:''}
 <label class="field"><span>Observação (opcional)</span><input name="note" maxlength="300" value="${esc(m.note||'')}"></label>
 <div class="dialog-actions"><button type="button" class="button outline danger" data-action="adm-st-undo" data-id="${m.id}">${icon('trash')}Desfazer ${T}</button><button class="button" type="submit">${icon('check')}Salvar correção</button></div></form>`);
 document.getElementById('st-edit-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),patch={note:String(f.get('note')||'').trim()||null};
  if(m.type!=='ajuste'){const q=Number(String(f.get('qty')||'').replace(',','.'));if(!(q>0)){toast('Informe a quantidade.');return}patch.qty=q}
  if(m.type==='saida')patch.to_whom=String(f.get('to')||'').trim()||null;
  if(m.type==='entrada'){const raw=String(f.get('price')||'').trim();if(raw){const pr=parseMoney(raw);if(!(pr>=0)){toast('Confira o preço.');return}patch.price=pr}else patch.price=null}
  const btn=e.target.querySelector('[type=submit]');btn.disabled=true;const {data,error}=await sb.from('stock_moves').update(patch).eq('id',m.id).select();btn.disabled=false;
  if(error||!data?.length){toast(error?stErrText(error):'Não foi possível corrigir: a baixa só pode ser corrigida por quem lançou, em até 3 dias.');return}
  for(const k of Object.keys(stMonthCache))delete stMonthCache[k];closeModal();await loadStock(true);render();toast('Lançamento corrigido. O saldo foi ajustado.')})}

/* ---------- Histórico de baixas ---------- */
// Administrativo: os próprios lançamentos (baixas e entradas; corrige ou desfaz os dos últimos 3 dias).
function oStockHist(){if(isManager())return oStockMoves();const mine=!isManager(),days=30,from=addDays(today(),-days+1),q=String(view.stHistQ||'').trim().toLowerCase(),k=stCur(true);
 const all=stMoves.filter(m=>(m.type==='saida'||m.type==='entrada')&&m.date>=from&&(!mine||m.created_by===authId)&&(k==='all'||stById(m.item_id)?.stock===k)),list=all.filter(m=>!q||String(stById(m.item_id)?.name||'').toLowerCase().includes(q)||String(m.to_whom||'').toLowerCase().includes(q)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.created_at).localeCompare(String(a.created_at))),dates=[...new Set(list.map(m=>m.date))];
 return sectorTabs()+pageHead('Estoque',mine?'Meus lançamentos':'Histórico de baixas',mine?`Suas baixas e entradas dos últimos ${days} dias. Errou a quantidade ou o item? Toque no lápis para corrigir ou desfazer (até 3 dias depois).`:`Todas as baixas dos últimos ${days} dias, com quem lançou. Toque no lápis para corrigir ou desfazer.`)+stNotice()+stChips(k,true,'adm-st-hist-stock')+
 `<label class="st-search">${icon('search')}<input type="search" data-st-hist value="${esc(view.stHistQ||'')}" placeholder="Buscar item ou para quem" aria-label="Buscar no histórico"></label>
 <p class="micro">${plural(list.length,'lançamento','lançamentos')}${list.length?' · '+plural(new Set(list.map(m=>m.item_id)).size,'item diferente','itens diferentes'):''}</p>
 ${list.length?dates.map(d=>`<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${list.filter(x=>x.date===d).length}</small></div><div class="st-moves">${list.filter(x=>x.date===d).map(x=>stMoveRow(x,true)).join('')}</div>`).join(''):`<div class="empty">${icon('history')}${q?'Nada encontrado com essa busca.':mine?'Você ainda não lançou nada nestes dias.':'Nenhuma baixa nestes dias.'}</div>`}`}

/* ---------- Saldo (gestão) ---------- */
// Bar: saldo real do estoque (contagem − baixas + entradas desde então); média e status vêm das contagens.
function stBarSaldo(){const rows=stBarRows(10),its=stActive('bar');if(!its.length)return rows.map(r=>({...r,qty:Math.round(stNum(r.last??r.qty))}));
 return its.map(it=>{const r=rows.find(x=>x.it.name===it.name)||{rate:null,status:'novo'},qty=stNum(it.qty),rate=r.rate,days=rate>0?qty/rate:null;
  return {...r,it:{...it,grp:it.grp||r.it?.grp},qty,rate,days,status:qty<=0&&rate>0?'zero':rate>0&&days<7?'acaba':rate>0&&days<stCover('bar')?'pedir':r.status==='novo'?'novo':'ok'}})}
// Saldo: o que tem agora em cada estoque. O que comprar (sugestão, o que mais sai) fica só no Pedido do mês.
function oStock(){if(!isManager())return oStockOut();const k=view.stStock&&view.stStock!=='all'?stCur(false):(STOCKS.find(([x])=>stCount(x)>0)||['bar'])[0],bar=k==='bar',calc=bar?stBarSaldo():stCalcs(k,10),q=String(view.stSalQ||'').trim().toLowerCase();
 const need=calc.filter(c=>['zero','acaba','pedir'].includes(c.status)),zero=calc.filter(c=>c.status==='zero').length,qtyOf=c=>c.qty;
 const list=calc.filter(c=>!q||c.it.name.toLowerCase().includes(q)).sort((a,b)=>String(a.it.grp||'').localeCompare(String(b.it.grp||''),'pt-BR')||a.it.name.localeCompare(b.it.name,'pt-BR')),gs=[];
 for(const c of list){let x=gs.find(y=>y.g===(c.it.grp||''));if(!x)gs.push(x={g:c.it.grp||'',l:[]});x.l.push(c)}
 const tag=c=>c.status==='zero'?'<span class="st-tag crit">Zerado</span>':c.status==='acaba'?`<span class="st-tag crit">Dura ${st1(c.days)} dias</span>`:'';
 const row=c=>`<div class="st-sal-row${c.status==='zero'?' zero':''}" data-n="${esc(c.it.name.toLowerCase())}"><span class="grow"><strong>${esc(c.it.name)}</strong>${c.rate>0?`<small>sai ${st1(c.rate)}/dia</small>`:''}</span>${tag(c)}<span class="st-bal${qtyOf(c)<0?' neg':''}"><b>${stQ(qtyOf(c))}</b><small>${esc(c.it.unit)}</small></span></div>`;
 return sectorTabs()+pageHead('Estoque','Saldo',bar?'O que tem no Bar: a última contagem dos garçons, menos as baixas e mais as entradas lançadas depois dela.':'O que tem agora em cada estoque. O saldo muda a cada baixa, entrada e balanço.',headBtn('o-stock-out','Lançar'))+stNotice()+stChips(k,false)+
 (need.length?`<button class="st-sal-need" data-action="adm-st-go-buy" data-v="${k}">${icon('cart')}<span class="grow"><b>${plural(need.length,'item para pedir','itens para pedir')}</b>${zero?` · ${plural(zero,'zerado','zerados')}`:''}</span><span>Ver pedido do mês</span>${icon('chevron')}</button>`:'')+
 (!calc.length?stEmpty(k):`${calc.length>8?`<label class="st-search">${icon('search')}<input type="search" data-st-sal value="${esc(view.stSalQ||'')}" placeholder="Buscar item" aria-label="Buscar item"></label>`:''}
 ${gs.length?gs.map(x=>`<section class="st-grp">${stGrpHead(x.g,x.l.length)}<div class="st-sal">${x.l.map(row).join('')}</div></section>`).join(''):`<div class="empty">${icon('search')}Nenhum item com esse nome.</div>`}`)}
document.addEventListener('input',e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||!i.hasAttribute('data-st-sal'))return;view.stSalQ=i.value;const pos=i.selectionStart;render();const n=document.querySelector('[data-st-sal]');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}}});

/* ---------- Lançar: baixa (todos), entrada e contagem (gestão) ---------- */
const ST_MODES=[['saida','Baixa','Dar baixa'],['entrada','Entrada','Registrar entrada'],['ajuste','Balanço','Salvar balanço']];
const stDraftKey=()=>`gav-estoque-rascunho:${authId}`;
function stDraft(){if(!stDraft.v||stDraft.owner!==authId){let v=null;try{v=JSON.parse(localStorage.getItem(stDraftKey())||'null')}catch(e){}stDraft.v=v&&typeof v==='object'?v:{};stDraft.owner=authId}for(const [k] of ST_MODES)if(!stDraft.v[k]||typeof stDraft.v[k]!=='object')stDraft.v[k]={};return stDraft.v}
function stDraftSave(){try{localStorage.setItem(stDraftKey(),JSON.stringify(stDraft()))}catch(e){}}
const stModes=()=>(stCur(false,false)==='bar'?isManager()||(typeof canCount==='function'&&canCount()):isManager())?ST_MODES:ST_MODES.filter(m=>m[0]!=='ajuste'),stMode=()=>stModes().some(m=>m[0]===view.stMode)?view.stMode:'saida';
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
function oStockOut(){const mode=stMode(),k=stCur(false,false),items=stActive(k),d=stDraft()[mode],mgr=isManager(),mine=mgr?stMoves.filter(m=>!m.count_key&&(m.date===today()||spDay(m.created_at)===today())):stMoves.filter(m=>m.created_by===authId&&spDay(m.created_at)===today()),todays=[...mine].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 const groups=[];for(const it of items){const g=it.grp||'';let x=groups.find(y=>y.g===g);if(!x)groups.push(x={g,items:[]});x.items.push(it)}
 const row=it=>{const v=d[it.id]??'',low=stNum(it.qty)<=0;return `<div class="st-row${v!==''?' picked':''}" data-st-name="${esc(String(it.name).toLowerCase())}"><div class="grow"><strong>${esc(it.name)}</strong><small class="${low?'neg':''}">Tem ${stQ(it.qty)} ${esc(it.unit)}</small></div>${mode==='ajuste'?`<label class="st-count"><input type="number" min="0" step="any" inputmode="decimal" data-st-qty="${it.id}" value="${esc(v)}" placeholder="${stQ(it.qty)}" aria-label="Quantidade contada de ${esc(it.name)}"><small>${esc(it.unit)}</small></label>`:`<div class="stepper"><button type="button" data-action="adm-st-dec" data-id="${it.id}" aria-label="Diminuir quantidade de ${esc(it.name)}">−</button><input type="number" min="0" step="any" inputmode="decimal" data-st-qty="${it.id}" value="${esc(v)}" placeholder="0" aria-label="Quantidade de ${esc(it.name)}"><button type="button" data-action="adm-st-inc" data-id="${it.id}" aria-label="Aumentar quantidade de ${esc(it.name)}">+</button></div>`}</div>`};
 const modes=`<div class="st-modes${stModes().length<3?' two':''}" role="group" aria-labelledby="st-mode-title">${stModes().map(([m])=>{const [ic,l,h]=ST_MODE_INFO[m];return `<button class="st-mode${m===mode?' on':''}" data-action="adm-st-mode" data-v="${m}" aria-pressed="${m===mode}">${icon(ic)}<span><b>${l}</b><small>${h}</small></span></button>`}).join('')}</div>`;
 const hist=`<button class="text-btn" data-action="${mgr?'o-stock-moves':'o-stock-hist'}">${mgr?'Ver histórico':'Ver todas'}</button>`;
 return sectorTabs()+pageHead('Estoque','Lançar','')+stNotice()+`<div class="st-launch-options"><section><h2 id="st-mode-title">Tipo de lançamento</h2>${modes}</section><section><h2>Área do estoque</h2>${stChips(k,false,'adm-st-stock',false,area=>stPicked(mode,area).length||'')}</section></div>`+
 (k==='bar'?`<p class="st-hint">${icon('checklist')}No Bar, o balanço é feito por turno${stModes().length>2?' (em Balanço)':''}. Aqui você lança baixa (algo que saiu para outro lugar) e entrada (reposição que chegou); o próximo balanço confere tudo.</p>`:'')+(items.length?`<p class="st-hint">${esc(ST_MODE_INFO[mode][3])}</p>${items.length>8?`<label class="st-search">${icon('search')}<input type="search" data-st-search placeholder="Buscar item" aria-label="Buscar item"></label>`:''}<div class="st-list">${groups.map(x=>`<div class="st-group">${(x.g||groups.length>1)?stGrpHead(x.g):''}${x.items.map(row).join('')}</div>`).join('')}<p class="empty st-none" hidden>Nenhum item com esse nome.</p></div>`:stEmpty(k))+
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
 const buyOf=r=>{const e=ed[r.it.id];return e!=null&&e!==''?Math.max(0,Number(e)||0):r.sug};return {k,margin,rows,ed,buyOf}}
function oStockBuy(){if(stCur(false)==='bar')return stBarBuy();const k=stCur(false),P=stPlan(k),C=stCover(k),toBuy=P.rows.filter(r=>P.buyOf(r)>0),total=toBuy.reduce((a,r)=>a+P.buyOf(r)*r.price,0),noBase=P.rows.filter(r=>r.status==='novo'),short=P.rows.filter(r=>r.short);
 const chip=(v,l)=>`<button class="${v===P.margin?'on':''}" data-action="adm-st-margin" data-v="${v}" aria-pressed="${v===P.margin}">${l}</button>`;
 const trend=t=>t==null?'<span class="muted">—</span>':Math.abs(t)<.1?'<span class="tr flat">≈ estável</span>':t>0?`<span class="tr up">▲ ${Math.round(t*100)}%</span>`:`<span class="tr down">▼ ${Math.round(-t*100)}%</span>`;
 const dura=r=>r.days==null?'<span class="muted">—</span>':r.days<3?`<b class="st-crit">${st1(r.days)} dias</b>`:r.days<7?`<b class="st-warn">${st1(r.days)} dias</b>`:`${st1(r.days)} dias`;
 const row=r=>{const b=P.buyOf(r),edited=P.ed[r.it.id]!=null&&P.ed[r.it.id]!==''&&Number(P.ed[r.it.id])!==r.sug;return `<div class="buy-row st-buy ${r.status}"><div class="br-name"><strong>${esc(r.it.name)}</strong>${stStatusTag(r.status)}${r.short?`<span class="br-flag">média de ${plural(r.n,'dia','dias')}: ainda se firmando</span>`:''}<small>${esc(r.it.unit)}${r.it.grp?' · '+esc(r.it.grp):''}${r.loss>0?` · <b class="st-warn">sumiu ${stQ(r.loss)} nas contagens</b>`:''}</small></div>
  <div class="br-cells"><span><small>Saldo</small><b class="${r.qty<0?'neg':''}">${stQ(r.qty)}</b></span><span><small>Média/dia</small><b>${r.rate==null?'—':st1(r.rate)}</b></span><span><small>Dura</small><b>${dura(r)}</b></span><span><small>Tendência</small><b>${trend(r.trend)}</b></span><span><small>Sai em ${C} dias</small><b>${r.rate==null?'—':Math.ceil(r.rate*C)}</b></span>${r.price?`<span><small>Valor</small><b>${b?brl(b*r.price):'—'}</b></span>`:''}</div>
  <label class="br-buy"><small>Comprar</small><input type="number" min="0" step="1" inputmode="numeric" data-st-buy="${r.it.id}" value="${b||''}" placeholder="—" aria-label="Quantidade a comprar de ${esc(r.it.name)}">${edited?`<em>sugestão ${r.sug}</em>`:''}</label></div>`};
 return sectorTabs()+pageHead('Estoque','Pedido do mês',`O que comprar para os próximos ${C} dias, com base no que sai de verdade (baixas e diferenças de balanço).`,P.rows.length?`<div class="head-actions"><button class="text-btn" data-action="adm-st-copy">${icon('copy')}Copiar pedido</button><button class="button compact" data-action="adm-st-export">${icon('download')}Baixar planilha</button></div>`:'')+stNotice()+stChips(k,false)+
 `<div class="buy-ctrl"><div><small>Margem de segurança</small><div class="seg" role="group" aria-label="Margem">${ST_MARGINS.map(x=>chip(x,x?`+${x}%`:'Sem')).join('')}</div></div></div>
 <div class="buy-kpis"><div><small>Itens para comprar</small><strong>${toBuy.length}</strong><span>de ${P.rows.length} itens</span></div><div class="${P.rows.some(r=>r.status==='acaba')?'warn':''}"><small>Acabam em 7 dias</small><strong>${P.rows.filter(r=>r.status==='acaba').length}</strong><span>${esc(P.rows.filter(r=>r.status==='acaba').slice(0,2).map(r=>r.it.name).join(', '))||'nenhum'}</span></div><div class="${P.rows.some(r=>r.status==='zero')?'crit':''}"><small>Zerados</small><strong>${P.rows.filter(r=>r.status==='zero').length}</strong><span>${esc(P.rows.filter(r=>r.status==='zero').slice(0,2).map(r=>r.it.name).join(', '))||'nenhum'}</span></div><div><small>Valor estimado</small><strong class="money">${total?brl(total):'—'}</strong><span>${total?'pelo último preço':'cadastre o preço dos itens'}</span></div></div>
 ${noBase.length?`<p class="buy-alert">${icon('info')}<span><b>${plural(noBase.length,'item ainda não tem','itens ainda não têm')} lançamentos</b> (sem saldo inicial nem baixas): faça um balanço em Lançar → Balanço para começar.</span></p>`:''}
 ${short.length?`<p class="micro buy-base">${icon('info')}Alguns itens têm menos de 7 dias de lançamentos: a média vai se firmando a cada baixa.</p>`:''}
 ${P.rows.length?`<div class="buy-list">${P.rows.map(row).join('')}</div>`:stEmpty(k)}
 <details class="buy-how"><summary>Como os números são calculados</summary><ul>
  <li><b>Média/dia:</b> baixas + o que sumiu nos balanços, nos últimos 30 dias (ou desde o primeiro lançamento do item, enquanto não completa 30), dividido pelos dias.</li>
  <li><b>Dura:</b> saldo ÷ média por dia. Abaixo de 7 dias fica em amarelo; abaixo de 3, em vermelho.</li>
  <li><b>Comprar:</b> média × os próximos 30 dias + margem de segurança − saldo.</li>
  <li><b>Pedir:</b> quando o estoque dura menos de 30 dias.</li>
  <li><b>Tendência:</b> média dos últimos 30 dias comparada com a dos 30 anteriores.</li></ul></details>`}
function stBuyText(){const k=stCur(false),P=stPlan(k),rows=P.rows.filter(r=>P.buyOf(r)>0);if(!rows.length)return '';return [`*Pedido ${stName(k)}* (${dateBR(today())} · próximos ${stCover(k)} dias)`,'',...rows.map(r=>`• ${r.it.name}: ${stQ(P.buyOf(r))} ${r.it.unit}`)].join('\n')}
async function stExportBuy(){const k=stCur(false),P=stPlan(k);let X;try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const wb=new X.Workbook(),ws=wb.addWorksheet('Pedido '+stName(k)),navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},white={argb:'FFFFFFFF'},line={style:'thin',color:{argb:'FFBFBFBF'}},C=stCover(k);
 ws.columns=[{width:44},{width:10},{width:11},{width:12},{width:12},{width:14},{width:12},{width:12},{width:14},{width:20}];
 ws.mergeCells('A1:G1');const t=ws.getCell('A1');t.value=`PEDIDO ${stName(k).toUpperCase()} — PRÓXIMOS ${C} DIAS (${dateBR(today())})`;t.font={name:'Arial',size:14,bold:true,color:white};t.fill=navy;ws.getRow(1).height=24;
 ws.getCell('A2').value=`Média dos últimos 30 dias (baixas + diferenças de balanço) · margem ${P.margin}% · próximos 30 dias`;ws.getCell('A2').font={name:'Arial',size:9,italic:true};
 const head=['ITEM','UNIDADE','SALDO','MÉDIA/DIA','DIAS DE ESTOQUE','COMPRAR','STATUS'];head.forEach((h,i)=>{const c=ws.getCell(4,i+1);c.value=h;c.font={name:'Arial',size:10,bold:true,color:white};c.fill=navy;c.alignment={horizontal:'center',vertical:'middle',wrapText:true}});ws.getRow(4).height=28;
 const ST={zero:'ZERADO',acaba:'REALIZAR PEDIDO',pedir:'REALIZAR PEDIDO',ok:'OK',parado:'SEM SAÍDA',novo:'SEM LANÇAMENTOS'};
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
function stBarNote(){return `<div class="empty">${icon('checklist')}O Bar é controlado pela contagem dos garçons: cada turno (dia e noite) é uma contagem, com as reposições que chegaram.<div class="space"></div><button class="button compact" data-action="g-counts">Ver as contagens</button></div>`}
function stBarData(m){const all=Object.values(counts).filter(c=>Array.isArray(c.items)).sort((a,b)=>countT(a)-countT(b)),rows=[];let prev=null;
 for(const c of all){const out=[],got=[];if(prev)for(const it of c.items){const q=Number(it.qty);if(!Number.isFinite(q))continue;const p=prev.items.find(x=>x.name===it.name),pq=Number(p?.qty);if(!p||!Number.isFinite(pq)||it.fix)continue;const inn=Number(it.in)||0;
   if(inn>0){got.push([it.name,inn]);const o=pq+inn-q;if(o>0)out.push([it.name,o])}else if(q>pq)got.push([it.name,q-pq]);else if(q<pq)out.push([it.name,pq-q])}
  if(String(c.date).startsWith(m))rows.push({c,out:out.sort((a,b)=>b[1]-a[1]),got,first:!prev});prev=c}
 return rows.reverse()}
function stBarRow({c,out,got,first},withArea){const tot=out.reduce((t,x)=>t+x[1],0),tag=(l,cls)=>l.map(([n,q])=>`<span class="st-bar-tag ${cls}">${esc(n)} <b>${cls==='out'?'▼':'▲'} ${esc(String(stNum(q)).replace('.',','))}</b></span>`).join('');
 return `<details class="st-bar-row"><summary><span class="st-bar-ic">${icon('checklist')}</span><span class="grow"><strong>${withArea?'Bar · contagem · ':''}${esc(shiftLabel(c.shift))} · ${esc(teamNames(c))}</strong><small>${esc(countTime(c))} · ${first?'primeira contagem':out.length?`${plural(out.length,'item saiu','itens saíram')} (${esc(String(stNum(tot)).replace('.',','))} un.)`:'nada saiu'}${got.length?` · ${plural(got.length,'reposição','reposições')}`:''}</small></span>${icon('chevron')}</summary>
  <div class="st-bar-body">${out.length?`<p><b>Saiu</b></p><div class="st-bar-tags">${tag(out,'out')}</div>`:''}${got.length?`<p><b>Chegou</b></p><div class="st-bar-tags">${tag(got,'in')}</div>`:''}${!out.length&&!got.length?'<p class="micro">Sem diferença em relação à contagem anterior.</p>':''}${c.notes?`<p class="micro">Obs.: ${esc(c.notes)}</p>`:''}</div></details>`}
// Histórico do Bar = contagens dos garçons: cada turno mostra o que saiu e o que chegou em relação à contagem anterior.
function stBarHist(m){const rows=stBarData(m);
 if(!rows.length)return `<div class="empty">${icon('checklist')}Nenhuma contagem dos garçons neste mês.<div class="space"></div><button class="button compact" data-action="g-counts">Ver as contagens</button></div>`;
 const days=[...new Set(rows.map(r=>r.c.date))];
 return `<p class="micro st-month-sum">${icon('checklist')}O Bar segue a contagem dos garçons: cada turno comparado com o anterior. ▼ saiu · ▲ chegou.</p>`+days.map(d=>`<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${plural(rows.filter(r=>r.c.date===d).length,'contagem','contagens')}</small></div><div class="st-moves">${rows.filter(r=>r.c.date===d).map(r=>stBarRow(r)).join('')}</div>`).join('')}
function stHistoryControls(m,k,moves=[]){
 const countBar=Object.values(counts).filter(c=>Array.isArray(c.items)&&String(c.date).startsWith(m)).length;
 const countArea=stock=>stHistoryRows(moves,stock,'all').length+(stock==='all'||stock==='bar'?countBar:0);
 return `<div class="month-nav"><button class="icon-btn" data-action="adm-st-month" data-step="-1" aria-label="Mês anterior">${icon('back')}</button><strong>${esc(monthLabel(m))}</strong><button class="icon-btn" data-action="adm-st-month" data-step="1" aria-label="Próximo mês" ${m>=today().slice(0,7)?'disabled':''}>${icon('chevron')}</button></div>`+stChips(k,true,'adm-st-stock',false,countArea)}
function stHistoryRows(moves,stock,type){
 return moves.filter(m=>!m.count_key&&(stock==='all'||stById(m.item_id)?.stock===stock)&&(type==='all'||m.type===type));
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
 const bars=(k==='all'||k==='bar')&&(type==='all'||type==='ajuste')?stBarData(m):[],allDays=[...new Set([...list.map(x=>x.date),...bars.map(r=>r.c.date)])].sort().reverse();
 const tchip=(v,l)=>`<button class="${v===type?'on':''}" data-action="adm-st-type" data-v="${v}" aria-pressed="${v===type}">${l}</button>`,cnt=t=>stHistoryRows(moves,k,t).length+(t==='ajuste'&&(k==='all'||k==='bar')?stBarData(m).length:0);
 return sectorTabs()+pageHead('Estoque','Histórico','Tudo o que saiu (baixas), entrou e foi conferido no balanço, com quem lançou e quando. Toque no lápis para corrigir ou desfazer um lançamento.',list.length?headBtn('adm-st-moves-export','Baixar planilha','download'):'')+stNotice()+
 stHistoryControls(m,k,moves)+
 (k==='bar'?`<p class="micro st-month-sum">${icon('checklist')}No Bar, cada contagem é o balanço: comparada com a anterior, mostra o que saiu (▼) e o que chegou (▲). Baixas e entradas lançadas aparecem junto.</p>`:'')+(`<div class="seg st-types" role="group" aria-label="Tipo">${tchip('all','Todos')}${tchip('saida',`Baixas ${cnt('saida')}`)}${tchip('entrada',`Entradas ${cnt('entrada')}`)}${tchip('ajuste',`Balanços ${cnt('ajuste')}`)}</div>`)+`
 ${k!=='bar'&&(sp.cons||sp.buy)?`<p class="micro st-month-sum">${icon('wallet')}No mês: consumo de ${brl(sp.cons)} · compras de ${brl(sp.buy)} (pelo preço cadastrado)</p>`:''}
 ${list.length||bars.length?allDays.map(d=>{const ms=list.filter(x=>x.date===d),bs=bars.filter(r=>r.c.date===d);return `<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${ms.length+bs.length}</small></div><div class="st-moves">${bs.map(r=>stBarRow(r,true)).join('')}${ms.map(x=>stMoveRow(x,true)).join('')}</div>`}).join(''):`<div class="empty">${icon('box')}Nenhum lançamento neste mês.</div>`}`}
async function stExportMoves(){const m=view.stMonth||today().slice(0,7),k=stCur(true),list=stHistoryRows(stMonthMoves(m)||[],k,view.stType||'all').sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.created_at).localeCompare(String(b.created_at)));let X;
 try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const wb=new X.Workbook(),ws=wb.addWorksheet('Movimentações'),navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},white={argb:'FFFFFFFF'};
 ws.columns=[{header:'DATA',width:12},{header:'HORA',width:8},{header:'ESTOQUE',width:15},{header:'ITEM',width:44},{header:'UNIDADE',width:9},{header:'TIPO',width:11},{header:'QUANTIDADE',width:12},{header:'SALDO DEPOIS',width:13},{header:'PREÇO UN.',width:11},{header:'QUEM LANÇOU',width:22},{header:'PARA QUEM',width:22},{header:'OBSERVAÇÃO',width:34}];
 ws.getRow(1).eachCell(c=>{c.font={name:'Arial',bold:true,color:white};c.fill=navy});
 const T={saida:'BAIXA',entrada:'ENTRADA',ajuste:'BALANÇO'};for(const x of list){const it=stById(x.item_id);ws.addRow([dateBR(x.date),x.created_at?timeOf(x.created_at):'',stName(it?.stock),it?.name||'',it?.unit||'',T[x.type],x.type==='ajuste'?stNum(x.delta):x.type==='saida'?-stNum(x.qty):stNum(x.qty),stNum(x.balance),x.price??null,x.created_by_name||'',x.to_whom||'',x.note||''])}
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
function stItemDialog(it,stock){let k=it?.stock||stock||stCur(false);if(k==='bar'&&!it){countItemDialog(null);return}if(k==='bar')k='adm';const groups=[...new Set(stItems.filter(i=>i.stock===k&&i.grp).map(i=>i.grp))].sort();
 openModal(modalHead(it?'Editar item':'Novo item')+`<form id="st-item-form">
 <label class="field"><span>Área (estoque)</span><select name="stock" aria-label="Área (estoque)">${STOCKS.filter(x=>!it||x[0]!=='bar').map(([s,l])=>`<option value="${s}"${s===k?' selected':''}>${s==='bar'?l+' (contagem dos garçons)':l}</option>`).join('')}</select></label>
 <label class="field"><span>Nome do item</span><input name="name" required maxlength="120" value="${esc(it?.name||'')}" placeholder="Ex.: ÁGUA MINERAL 500 ML"></label>
 <div class="field-row"><label class="field"><span>Unidade</span><select name="unit" aria-label="Unidade">${(()=>{const cur=it?.unit||'UN',l=ST_UNITS.some(u=>u[0]===cur)?ST_UNITS:[...ST_UNITS,[cur,cur]];return l.map(([u,n])=>`<option value="${esc(u)}"${u===cur?' selected':''}>${esc(n)}</option>`).join('')})()}</select></label>
 <label class="field"><span>Tipo (opcional)</span><select name="grp-sel" aria-label="Tipo (opcional)">${stGrpOpts(k,it?.grp||'')}</select></label></div>
 <label class="field st-newgrp" hidden><span>Nome do novo tipo</span><input name="grp-new" maxlength="60" autocomplete="off" placeholder="Ex.: Bebidas"></label>
 ${it?`<p class="micro">${icon('info')}Saldo atual: <b>${stQ(it.qty)} ${esc(it.unit)}</b>. Para corrigir, faça um balanço em Lançar → Balanço.</p>`:`<label class="field"><span>Saldo inicial (o que tem hoje)</span><input name="initial" type="number" min="0" step="any" inputmode="decimal" placeholder="0"></label>`}
 <div class="dialog-actions">${it?`<button type="button" class="button outline" data-action="adm-st-item-toggle" data-id="${it.id}">${it.active===false?'Reativar':'Desativar'}</button>`:`<button type="submit" class="button outline" name="again" value="1">Salvar e cadastrar outro</button>`}<button class="button" type="submit">${icon('check')}Salvar</button></div></form>`);
 {const fm=document.getElementById('st-item-form');fm.elements?.stock?.addEventListener('change',()=>{if(fm.elements.stock.value!=='bar')return;const n=fm.elements.name.value;countItemDialog(null);const i=document.querySelector('#ci-form [name=name]');if(i)i.value=n})}
 {const fm=document.getElementById('st-item-form');if(fm?.elements){const sel=fm.elements['grp-sel'],box=fm.querySelector('.st-newgrp');
  sel.addEventListener('change',()=>{box.hidden=sel.value!=='__new';if(!box.hidden)fm.elements['grp-new'].focus()});
  fm.elements.stock.addEventListener('change',()=>{if(fm.elements.stock.value==='bar')return;sel.innerHTML=stGrpOpts(fm.elements.stock.value,'');box.hidden=true})}}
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
 if(a==='adm-st-stock'){view.stStock=v;view.stSalQ='';if(view.page==='g-buy')navigate('o-stock-buy',{stStock:v});else if(view.page==='g-salon')navigate('o-stock-items',{stStock:v});else render();return}
 if(a==='adm-st-go-buy'){navigate('o-stock-buy',{stStock:v});return}
 if(a==='adm-st-mode'){view.stMode=v;render();return}
 if(a==='adm-st-inc'||a==='adm-st-dec'){const d=stDraft()[stMode()],cur=Number(d[id])||0,nv=Math.max(0,cur+(a==='adm-st-inc'?1:-1));if(nv)d[id]=String(nv);else delete d[id];stDraftSave();const inp=document.querySelector(`[data-st-qty="${id}"]`);if(inp){inp.value=nv||'';inp.closest('.st-row')?.classList.toggle('picked',nv>0)}stFoot();return}
 if(a==='adm-st-clear'){const mode=stMode(),stock=stCur(false,false);confirmDialog('Limpar este rascunho?',`Os itens marcados de ${stName(stock)} para este tipo de lançamento serão removidos.`,'Limpar rascunho',()=>{clearStockDraft(mode,stock);closeModal();render()});return}
 if(a==='adm-st-save'){stSaveDialog();return}
 if(a==='adm-st-edit'){const m=stFindMove(id);if(m&&stCanEdit(m))stEditDialog(m);return}
 if(a==='adm-st-hist-stock'){view.stStock=v;render();return}
 if(a==='adm-st-undo'){const m=stFindMove(id),it=m&&stById(m.item_id);if(!m)return;closeModal();
  confirmDialog(`Desfazer ${m.type==='saida'?'a baixa':m.type==='entrada'?'a entrada':'o balanço'} de ${stQ(m.type==='ajuste'?m.delta:m.qty)} ${it?.unit||''} de ${it?.name||'item'}?`,'O saldo volta ao que era antes deste lançamento.','Desfazer',async()=>{const {error,count}=await sb.from('stock_moves').delete({count:'exact'}).eq('id',id);if(error||!count){toast(error?stErrText(error):'Não foi possível desfazer: só quem lançou, em até 3 dias, ou a gestão.');return}for(const k of Object.keys(stMonthCache))delete stMonthCache[k];await loadStock(true);render();toast('Lançamento desfeito.')});return}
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
 if(i.hasAttribute('data-st-buy')){const ed=stBuyEdits(),id=i.dataset.stBuy,r=stCalc(stById(id)||{},stMargin());if(i.value===''||Number(i.value)===r.sug)delete ed[id];else ed[id]=Math.max(0,Math.round(Number(i.value)||0));stBuySave(ed);return}
 if(i.hasAttribute('data-st-hist')){view.stHistQ=i.value;clearTimeout(stHistT);stHistT=setTimeout(()=>{const pos=i.selectionStart;render();const n=document.querySelector('[data-st-hist]');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}},250);return}
 if(i.hasAttribute('data-st-search')){const t=i.value.trim().toLowerCase();let any=false;document.querySelectorAll('.st-row').forEach(r=>{const ok=!t||r.dataset.stName.includes(t);r.hidden=!ok;if(ok)any=true});document.querySelectorAll('.st-group').forEach(g=>{g.hidden=![...g.querySelectorAll('.st-row')].some(r=>!r.hidden)});const n=document.querySelector('.st-none');if(n)n.hidden=any}});

/* ---------- Navegação ---------- */
Object.assign(OFFICE_PAGES,{'o-stock':oStock,'o-stock-out':oStockOut,'o-stock-hist':oStockHist,'o-stock-buy':oStockBuy,'o-stock-moves':oStockMoves,'o-stock-items':oStockItems});
Object.assign(PAGE_META,{'o-stock':['Estoque','Saldo'],'o-stock-buy':['Estoque','Pedido do mês'],'o-stock-moves':['Estoque','Histórico'],'o-stock-items':['Estoque','Configurar itens'],'o-stock-hist':['Estoque','Meus lançamentos'],'g-buy':['Estoque','Pedido do mês · Bar'],'g-salon':['Estoque','Configurar itens · Bar']});
function isManagerSafe(){try{return isManager()}catch(e){return false}}
Object.defineProperty(PAGE_META,'o-stock-out',{get:()=>['Estoque','Lançar'],enumerable:true,configurable:true});
ROOTS.push(...STOCK_PAGES.filter(p=>!ROOTS.includes(p)));
for(const p of STOCK_PAGES)SECTOR_OF[p]='estoque';
AREA_TABS.estoque=[['o-stock','Saldo',['o-stock']],['o-stock-out','Lançar',['o-stock-out']],['o-stock-buy','Pedido do mês',['o-stock-buy','g-buy']],['o-stock-moves','Histórico',['o-stock-moves','o-stock-hist']],['o-stock-items','Configurar itens',['o-stock-items','g-salon']]];
// O pedido feito pelas contagens dos garçons (bar do salão) passa a ficar no Estoque.
// Os itens do salão são o Bar: o pedido e a lista da contagem ficam no Estoque → Bar. O Salão fica com as contagens.
AREA_TABS.garcom=AREA_TABS.garcom.filter(t=>!['g-buy','g-salon'].includes(t[0]));
const stGBuy=gBuy,stGSalon=gSalon;
function stBarBuy(){return stEmbed(stGBuy(),'Pedido do mês','O que comprar para o Bar nos próximos 30 dias. O Bar são os itens do salão: a saída vem das contagens dos garçons (dia e noite) e das reposições que eles registram.')}
function stBarItems(){return stEmbed(stGSalon(),'Configurar itens','Os itens do Bar são os mesmos que os garçons contam no salão. O que você cadastrar, editar, remover ou reordenar aqui muda a lista de contagem deles.')}
gBuy=function(){return stBarBuy()};gSalon=function(){return stBarItems()};
// O administrativo usa a tela de baixa e o histórico das próprias baixas.
// Estoque é uma função do administrativo: vem ligada; a gestão pode desligar por pessoa (fica 'sem-estoque' na lista).
const stOfficeOn=(u=me())=>!(Array.isArray(u?.adm_modules)&&u.adm_modules.includes('sem-estoque'));
{const p0=officePages;officePages=function(){const r=p0();if(!isManager()&&isOffice()&&stOfficeOn()){r['o-stock-out']=oStockOut;r['o-stock-hist']=oStockHist}return r}}
{const s0=sectorTabs;sectorTabs=function(...x){if(SECTOR_OF[view.page]==='estoque'&&!isManager()){const t=[['o-stock-out','Lançar'],['o-stock-hist','Meus lançamentos']];return `<nav class="area-nav nav-tabs" aria-label="Telas do estoque">${t.map(([act,l])=>{const on=view.page===act;return `<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="${act}">${l}</button>`}).join('')}</nav>`}return s0.apply(this,x)}}
// Celular da gestão: botão próprio do Estoque.
{const n0=nav;nav=function(...x){const h=n0.apply(this,x);if(!isManager()||!/manager-nav/.test(h))return h;const on=STOCK_PAGES.includes(view.page);
 return h.replace(/<button class="active"( aria-current="page")? data-action="(o-hub|g-counts)">/,m=>on?m.replace('class="active"','class=""').replace(' aria-current="page"',''):m).replace(/(<button[^>]*data-action="g-asgs")/,`<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="o-stock">${icon('box')}Estoque</button>$1`)}}
{const n0=officeNav;officeNav=function(){if(!stOfficeOn())return n0();const on=['o-stock-out','o-stock-hist'].includes(view.page);return n0().replace(/(<button[^>]*data-action="profile")/,`<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="o-stock-out">${icon('box')}Estoque</button>$1`)}}
{const g0=officeSideGroups;officeSideGroups=function(){const g=g0();if(isManager()||!isOffice()||!stOfficeOn())return g;g[0][1].push(['o-stock-out','box','Lançar no estoque',['o-stock-out']],['o-stock-hist','history','Meus lançamentos',['o-stock-hist']]);return g}}
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;for(const x of g)if(Array.isArray(x[1]))x[1]=x[1].filter(it=>!['g-buy','g-salon'].includes(it[0]));
 const grp=['Estoque',[['o-stock','box','Saldo',['o-stock']],['o-stock-out','plus','Lançar',['o-stock-out']],['o-stock-buy','cart','Pedido do mês',['o-stock-buy','g-buy']],['o-stock-moves','history','Histórico',['o-stock-moves','o-stock-hist']],['o-stock-items','settings','Configurar itens',['o-stock-items','g-salon']]]],i=g.findIndex(x=>x[0]==='Pessoas');g.splice(i<0?g.length:i,0,grp);return g}}
// Início da gestão: o que falta no estoque.
{const h0=homeInbox;homeInbox=function(){const items=h0();if(!isManager()||!stActive().length)return items;const cs=stActive().map(i=>stCalc(i,10)),z=cs.filter(c=>c.status==='zero'),ac=cs.filter(c=>c.status==='acaba');
 if(z.length||ac.length)items.push({tone:z.length?'late':'warn',area:'Estoque',ic:'box',title:[z.length?plural(z.length,'item zerado','itens zerados'):'',ac.length?plural(ac.length,'acaba','acabam')+' em menos de 7 dias':''].filter(Boolean).join(' · '),detail:[...z,...ac].slice(0,4).map(c=>c.it.name).join(' · '),action:'o-stock-buy',extra:''});return items}}
if(typeof PUSH_GO!=='undefined')PUSH_GO.push('o-stock','o-stock-out','o-stock-buy');

/* Novo item da contagem (Bar) também escolhe a área: trocar para outra abre o cadastro do estoque. */
{const c0=countItemDialog;countItemDialog=function(i,...a){const r=c0.call(this,i,...a);if(i!=null||!isManager())return r;const fm=document.getElementById('ci-form');if(!fm||fm.querySelector('[name=st-area]'))return r;
 fm.insertAdjacentHTML('afterbegin',`<label class="field"><span>Área (estoque)</span><select name="st-area" aria-label="Área (estoque)">${STOCKS.map(([s,l])=>`<option value="${s}"${s==='bar'?' selected':''}>${s==='bar'?l+' (contagem dos garçons)':l}</option>`).join('')}</select></label>`);
 fm.elements['st-area'].addEventListener('change',e=>{const k=e.target.value;if(k==='bar')return;const n=fm.elements.name.value;stItemDialog(null,k);const x=document.querySelector('#st-item-form [name=name]');if(x)x.value=n});return r}}

/* ---------- Salão → Configurações do Bar: turnos e quem faz o balanço ---------- */
// Fica em app_state (db.barCfg): turnos ativos e quem faz o balanço em cada turno. O banco confere o mesmo (gav_can_count_shift).
const BAR_WHO=[['garcom','Garçons','cloche'],['adm','Administrativo','briefcase']];
function barCfg(){const c=db.barCfg&&typeof db.barCfg==='object'?db.barCfg:{},old=c.countBy==='adm'?'adm':'garcom',w=k=>['garcom','adm'].includes(c.who?.[k])?c.who[k]:old;return {shifts:['day','night'].includes(c.shifts)?c.shifts:'both',who:{DIA:w('DIA'),NOITE:w('NOITE')}}}
const barShiftsOn=()=>{const v=barCfg().shifts;return v==='day'?[['DIA','Dia']]:v==='night'?[['NOITE','Noite']]:[['DIA','Dia'],['NOITE','Noite']]};
// Esta pessoa faz o balanço deste turno? (garçom nos turnos dos garçons, administrativo nos dele; a gestão confere e corrige.)
function canCountShift(k){if(!me()||!barShiftsOn().some(([x])=>x===k))return false;const w=barCfg().who[k];if(isManager())return w==='adm';return isWaiter()?w==='garcom':isOffice()?w==='adm'&&stOfficeOn():false}
function applyBarShifts(){const on=barShiftsOn(),mine=on.filter(([k])=>canCountShift(k)),want=me()&&!isManager()&&mine.length?mine:on;if(SHIFTS.map(x=>x[0]).join()!==want.map(x=>x[0]).join())SHIFTS.splice(0,SHIFTS.length,...want)}
// Quem pode fazer o balanço do Bar agora (a gestão confere e corrige em Balanços do Bar).
function canCount(){return barShiftsOn().some(([k])=>canCountShift(k))}
const BAR_SHIFT_OPTS=[['both','Dia e noite','Dois balanços por dia: um no fim do turno do dia e outro no da noite.','clock'],['day','Só dia','Um balanço por dia, no fim do turno do dia. O Bar não abre à noite.','sun'],['night','Só noite','Um balanço por dia, no fim do turno da noite. O Bar não abre de dia.','moon']];
const barWhoText=()=>{const c=barCfg(),on=barShiftsOn(),n={garcom:'pelos garçons',adm:'pelo administrativo'};return on.length>1&&c.who.DIA!==c.who.NOITE?`dia ${n[c.who.DIA]}, noite ${n[c.who.NOITE]}`:n[c.who[on[0][0]]]};
function oBarCfg(){const c=barCfg(),opt=(key,[v,l,d,ic])=>`<button type="button" class="bar-opt${c[key]===v?' on':''}" role="radio" aria-checked="${c[key]===v}" data-action="adm-bar-set" data-key="${key}" data-v="${v}"><span class="bar-opt-ic">${icon(ic)}</span><span class="grow"><strong>${l}</strong><small>${d}</small></span><i class="bar-opt-dot" aria-hidden="true"></i></button>`,
 link=(go,stock,ic,l,d,mode)=>`<button type="button" class="bar-link" data-action="adm-bar-go" data-go="${go}"${stock?` data-stock="${stock}"`:''}${mode?` data-mode="${mode}"`:''}>${icon(ic)}<span class="grow"><strong>${l}</strong><small>${d}</small></span>${icon('chevron','chevron')}</button>`;
 return sectorTabs()+pageHead('Salão','Configurações do Bar','O que vale só para o Bar. A mudança vale na hora para toda a equipe.')+
 `<section class="bar-cfg"><h2>Turnos com balanço</h2><div class="bar-opts" role="radiogroup" aria-label="Turnos com balanço">${BAR_SHIFT_OPTS.map(o=>opt('shifts',o)).join('')}</div>
 <h2>Quem faz o balanço do Bar</h2><p class="micro bar-sub">Cada turno tem um responsável. Só ele vê a tela do balanço daquele turno.</p><div class="bar-who">${barShiftsOn().map(([k,l])=>`<div class="bar-who-row"><span class="bar-who-t">${icon(k==='NOITE'?'moon':'sun')}<strong>Turno ${k==='NOITE'?'da noite':'do dia'}</strong></span><div class="seg bar-who-seg" role="radiogroup" aria-label="Quem faz o balanço ${k==='NOITE'?'da noite':'do dia'}">${BAR_WHO.map(([v,t,ic])=>`<button type="button" role="radio" aria-checked="${c.who[k]===v}" class="${c.who[k]===v?'on':''}" data-action="adm-bar-who" data-shift="${k}" data-v="${v}">${icon(ic)}${t}</button>`).join('')}</div></div>`).join('')}</div>
 <p class="micro">O balanço fixa o saldo do Bar no estoque. As baixas e entradas lançadas no Bar entram no saldo, e as entradas já aparecem como “chegou” no próximo balanço.</p>
 <h2>Atalhos do Bar</h2><div class="bar-links">${link('o-stock-items','bar','settings','Itens do Bar','Os itens que entram no balanço')}${link('o-stock-out','bar','plus','Lançar no Bar','Baixa, entrada e balanço','saida')}${link('o-stock-buy','bar','cart','Pedido do mês','O que comprar para o Bar')}${link('o-stock','bar','box','Saldo do Bar','O que tem agora')}${link('g-counts','','checklist','Balanços do Bar','Conferir e corrigir os balanços')}</div></section>`}
Object.assign(OFFICE_PAGES,{'o-bar':oBarCfg});
SECTOR_OF['o-bar']='garcom';
AREA_TABS.garcom.push(['o-bar','Configurações',['o-bar']]);
Object.assign(PAGE_META,{'o-bar':['Salão','Configurações do Bar']});
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;const s=g.find(x=>x[0]==='Salão');if(s)s[1].push(['o-bar','settings','Configurações do Bar',['o-bar']]);return g}}
// Celular da gestão: o botão Salão fica aceso também nas configurações.
{const n0=nav;nav=function(...x){const h=n0.apply(this,x);if(!isManager()||view.page!=='o-bar')return h;return h.replace(/<button class="active"( aria-current="page")? data-action="o-hub">/,'<button class="" data-action="o-hub">').replace(/<button class="[^"]*"( aria-current="page")? data-action="g-counts">/,'<button class="active" aria-current="page" data-action="g-counts">')}}
// Garçom com o balanço passado para o administrativo.
{const w0=wHome;wHome=function(...x){if(isWaiter()&&!canCount())return `<p class="eyebrow">${esc(longDate(today()))}</p><h1>${greet(me().name)}</h1><div class="lock-card" role="status"><span class="lock-ic">${icon('briefcase')}</span><h2>A contagem do Bar está com o administrativo</h2><p>A gestão passou a contagem do Bar para o administrativo. Hoje você não precisa contar.</p></div>`;return w0.apply(this,x)}}
{const r0=render;render=function(...x){applyBarShifts();return r0.apply(this,x)}}

/* ---------- Lançar → Balanço → Bar: o balanço do Bar é por turno, na mesma tela dos outros lançamentos ---------- */
let stCountsAsked=false;
// A tela dos garçons continua "Contagem"; para o administrativo, no Lançar, o nome é Balanço.
const ST_BAL_WORDS=[[/Contagem (do dia|da noite) já foi feita/g,'Balanço $1 já foi feito'],[/Contagem (do dia|da noite) enviada!/g,'Balanço $1 enviado!'],[/Contagem ainda sem itens/g,'Balanço do Bar ainda sem itens'],[/Contagem do estoque: /g,'Balanço do Bar: '],[/Enviar contagem/g,'Enviar balanço'],[/os outros garçons/g,'o resto da equipe'],[/Os outros garçons/g,'O resto da equipe']];
function stBalWords(h){return ST_BAL_WORDS.reduce((t,[a,b])=>t.replace(a,b),h)}
function stBarBalanco(){
 if(isManager())return stBarBalancoMgr();
 if(canCount()){if(!stCountsAsked){stCountsAsked=true;loadCounts().then(()=>{if(view.page==='o-stock-out')render()})}
  return `<div class="st-bar-bal">${stBalWords(wHome().replace(/^<p class="eyebrow">[\s\S]*?<\/h1>/,''))}</div>`}
 const who=barWhoText(),d=today();
 const rows=SHIFTS.map(([k,l])=>{const c=countOf(d,k),p=progressOf(d,k);return `<div class="st-bal-row${c?' ok':''}">${icon(c?'check':'clock')}<span class="grow"><strong>Balanço ${k==='NOITE'?'da noite':'do dia'}</strong><small>${c?`Feito por ${esc(teamNames(c))} às ${countTime(c)}`:p?`${esc(shortName(p.waiter_name))} está fazendo`:'Ainda não foi feito'}</small></span></div>`}).join('');
 return `<p class="st-hint">${icon('checklist')}O balanço do Bar é feito por turno: ${who}. Ele fixa o saldo do Bar, e o que mudou fica no histórico.</p><div class="st-bal-rows">${rows}</div><div class="st-bal-actions">${isManager()?`<button class="button" data-action="g-counts">${icon('checklist')}Ver e corrigir balanços</button><button class="button outline" data-action="o-bar">${icon('settings')}Quem faz e turnos</button>`:''}</div>`}
// Gestão (parte do administrativo): vê como está cada turno e faz o balanço dos turnos do administrativo.
function stBarBalancoMgr(){const c=barCfg(),d=today(),on=barShiftsOn(),mine=on.filter(([k])=>canCountShift(k));
 const rows=on.map(([k])=>{const x=countOf(d,k),p=progressOf(d,k);return `<div class="st-bal-row${x?' ok':''}">${icon(x?'check':'clock')}<span class="grow"><strong>Balanço ${k==='NOITE'?'da noite':'do dia'} <em class="st-bal-who">${c.who[k]==='adm'?'administrativo':'garçons'}</em></strong><small>${x?`Feito por ${esc(teamNames(x))} às ${countTime(x)}`:p?`${esc(shortName(p.waiter_name))} está fazendo`:'Ainda não foi feito'}</small></span></div>`}).join('');
 let form='';if(mine.length){const keep=SHIFTS.slice();if(view.shift&&!mine.some(([k])=>k===view.shift))view.shift=null;SHIFTS.splice(0,SHIFTS.length,...mine);try{form=`<div class="st-bar-bal">${stBalWords(wHome().replace(/^<p class="eyebrow">[\s\S]*?<\/h1>/,''))}</div>`}finally{SHIFTS.splice(0,SHIFTS.length,...keep)}}
 return `<p class="st-hint">${icon('checklist')}O balanço do Bar é feito por turno: ${barWhoText()}. Ele fixa o saldo do Bar, e o que mudou fica no histórico.${mine.length?' Nos turnos do administrativo, a gestão também pode fazer.':''}</p><div class="st-bal-rows">${rows}</div><div class="st-bal-actions"><button class="button outline" data-action="g-counts">${icon('checklist')}Ver e corrigir balanços</button><button class="button outline" data-action="o-bar">${icon('settings')}Quem faz e turnos</button></div>${form}`}
{const o0=oStockOut;oStockOut=function(...x){const h=o0.apply(this,x);if(stCur(false,false)!=='bar'||stMode()!=='ajuste')return h;
 const end='</section></div>',i=h.indexOf('<div class="st-launch-options">'),j=i<0?-1:h.indexOf(end,i);if(j<0)return h;return h.slice(0,j+end.length)+stBarBalanco()}}
OFFICE_PAGES['o-stock-out']=oStockOut;
{const a0=admAction;admAction=async function(a,b,e){
 if(a==='o-count'){view.stStock='bar';view.stMode='ajuste';navigate('o-stock-out');return}
 if(a==='adm-bar-go'){const go=b.dataset.go;if(b.dataset.stock)view.stStock=b.dataset.stock;if(b.dataset.mode)view.stMode=b.dataset.mode;navigate(go);return}
 if(a==='o-bar'&&isManager()){navigate('o-bar');return}
 if(a==='adm-bar-who'){if(!isManager())return;const k=b.dataset.shift,v=b.dataset.v,old=db.barCfg,c=barCfg();if(c.who[k]===v)return;db.barCfg={shifts:c.shifts,who:{...c.who,[k]:v}};render();if(!await persist()){db.barCfg=old;render();return}toast(`Balanço ${k==='NOITE'?'da noite':'do dia'}: ${v==='adm'?'administrativo':'garçons'}.`);return}
 if(a==='adm-bar-set'){if(!isManager())return;const k=b.dataset.key,v=b.dataset.v,old=db.barCfg;if(barCfg()[k]===v)return;db.barCfg={...barCfg(),[k]:v};render();if(!await persist()){db.barCfg=old;render();return}
  toast(k==='shifts'?({day:'Agora o Bar tem só o balanço do dia.',night:'Agora o Bar tem só o balanço da noite.',both:'Agora o Bar tem balanço de dia e de noite.'})[v]:'');return}
 return a0.call(this,a,b,e)}}

// Menu do administrativo por área: rotina, as funções do administrativo e o Estoque (nada misturado).
{const g0=officeSideGroups;officeSideGroups=function(){const g=g0();if(isManager()||!isOffice())return g;const all=g.flatMap(x=>Array.isArray(x[1])?x[1]:[]),take=ids=>all.filter(it=>ids.includes(it[0]));
 const rotina=take(['o-tasks']),est=take(['o-stock-out','o-stock-hist']).map(it=>it[0]==='o-stock-out'?[it[0],it[1],'Lançar',it[3]]:it),adm=all.filter(it=>![...rotina,...est].some(x=>x[0]===it[0]));
 return [['',rotina],['Administrativo',adm],['Estoque',est]].filter(x=>x[1].length)}}

/* ---------- Cadastro: funções do administrativo (por área, com o Estoque) ---------- */
const MOD_INFO={contratos:'Confere os contratos vendidos e aponta erros.',chamados:'Abre e acompanha os chamados.',notas:'Lança notas fiscais e cuida dos parceiros.',pedidos:'Faz e acompanha os pedidos de compra.',caixas:'Controla os caixas e os pagamentos.',estoque:'Dá baixa e entrada e vê os próprios lançamentos.'};
officeModulesField=function(u,role){const saved=Array.isArray(u?.adm_modules),cur=saved?u.adm_modules:DEFAULT_MODULES[role]||[],def=DEFAULT_MODULES[role]||[];
 const card=(k,l,ic,on,isDef)=>`<label class="mod-card"><input type="checkbox" name="modules" value="${k}" ${on?'checked':''} data-def="${isDef?1:0}"><span class="mod-ic">${icon(ic)}</span><span class="mod-txt"><strong>${l}${isDef?'<em>Padrão</em>':''}</strong><small>${MOD_INFO[k]||''}</small></span><span class="mod-sw" aria-hidden="true"></span></label>`;
 const bar=typeof barWhoText==='function'?`Balanço do Bar: ${barWhoText()}. O administrativo faz o dele em Estoque → Lançar → Balanço → Bar.`:'';
 return `<fieldset class="mods"><legend>O que esta pessoa faz</legend>
 <div class="mod-fixed">${icon('tasks')}<span><strong>Cronograma de tarefas</strong><small>Todo o administrativo tem.</small></span>${icon('check','mod-ok')}</div>
 <p class="mods-label">Administrativo</p><div class="mod-grid">${ADM_MODULES.map(([k,l,ic])=>card(k,l,ic,cur.includes(k),def.includes(k))).join('')}</div>
 <p class="mods-label">Estoque</p><div class="mod-grid">${card('estoque','Lançar no estoque','box',!!u&&!cur.includes('sem-estoque'),false)}</div>
 <p class="mods-note">${icon('info')}${bar} Isso vale para todos e muda em Salão → Configurações do Bar.</p>
 <button type="button" class="link-btn mods-reset" data-action="adm-mods-default">Voltar ao padrão da função</button></fieldset>`};
{const a0=admAction;admAction=async function(a,b,e){if(a!=='adm-mods-default')return a0.call(this,a,b,e);b.closest('.mods')?.querySelectorAll('input[name=modules]').forEach(i=>{i.checked=i.dataset.def==='1'})}}

/* ---------- Lançar em etapas: escolhe o tipo, a área (pop-up), marca os itens e confirma ---------- */
// Cada lançamento começa e termina: nada fica marcado de uma baixa para a outra sem ninguém ver.
const ST_START={saida:'Algo saiu do estoque: marque o que foi pego.',entrada:'Chegou compra: informe quanto chegou.',ajuste:'Conferir a prateleira e corrigir o saldo.'};
function stTodayList(){const mgr=isManager(),mine=mgr?stMoves.filter(m=>!m.count_key&&(m.date===today()||spDay(m.created_at)===today())):stMoves.filter(m=>m.created_by===authId&&spDay(m.created_at)===today()),list=[...mine].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))),hist=`<button class="text-btn" data-action="${mgr?'o-stock-moves':'o-stock-hist'}">${mgr?'Ver histórico':'Ver todas'}</button>`;
 return list.length?`<div class="section-title"><h2>${mgr?'Lançado hoje':'Seus lançamentos de hoje'}</h2>${hist}</div><div class="st-moves">${list.slice(0,40).map(x=>stMoveRow(x,true)).join('')}</div>`:`<p class="st-more micro">Nada lançado hoje. ${hist}</p>`}
function stStartPage(){const modes=stModesAll();
 return sectorTabs()+pageHead('Estoque','Lançar','O que aconteceu? Escolha o tipo e depois o estoque.')+stNotice()+
 `<div class="st-start">${modes.map(m=>{const [ic,l]=ST_MODE_INFO[m];return `<button class="st-start-btn" data-action="adm-st-begin" data-v="${m}">${icon(ic)}<span><b>${l==='Baixa'?'Dar baixa':l==='Entrada'?'Registrar entrada':'Fazer balanço'}</b><small>${ST_START[m]}</small></span>${icon('chevron','chevron')}</button>`}).join('')}</div>`+stTodayList()}
// Tipos que a pessoa pode fazer em alguma área (balanço: gestão em todas; administrativo só no Bar, nos turnos dele).
function stModesAll(){const bal=isManager()||(typeof canCount==='function'&&canCount());return ST_MODES.map(m=>m[0]).filter(m=>m!=='ajuste'||bal)}
function stAreasFor(mode){return STOCKS.filter(([k])=>mode!=='ajuste'||isManager()?true:k==='bar'&&canCount())}
function stBeginDialog(mode){const [ic,l]=ST_MODE_INFO[mode],areas=stAreasFor(mode);
 if(areas.length===1){stBegin(mode,areas[0][0]);return}
 openModal(modalHead(`${l==='Baixa'?'Dar baixa':l==='Entrada'?'Registrar entrada':'Fazer balanço'}: em qual estoque?`)+`<div class="st-area-pick">${areas.map(([k,n,aic])=>{const pend=mode==='ajuste'&&k==='bar'?0:stPicked(mode,k).length;return `<button class="st-area-btn" data-action="adm-st-area-go" data-mode="${mode}" data-v="${k}">${icon(aic)}<span><b>${n}</b><small>${mode==='ajuste'&&k==='bar'?'Balanço por turno':pend?`Continuar: ${plural(pend,'item marcado','itens marcados')}`:`${stActive(k).length} itens`}</small></span>${icon('chevron','chevron')}</button>`}).join('')}</div>`)}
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
 if(a==='o-count'){view.stSess=true}
 if(a==='adm-bar-go'&&b.dataset.go==='o-stock-out')view.stSess=true;
 return a0.call(this,a,b,e)}}
