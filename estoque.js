/* ---------- Estoque: administrativo, recreação, bar e limpeza ----------
 Itens cadastrados pela gestão. Cada movimento (baixa, entrada ou contagem) fica em stock_moves e o banco calcula o saldo.
 O administrativo dá baixa no que foi pego; a gestão vê tudo, registra entradas e contagens e monta o pedido do mês. */
Object.assign(icons,{cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.6l2.4 11.2h11.2l2-8H6.3"/>'});
const STOCKS=[['adm','Administrativo','briefcase'],['rec','Recreação','kids'],['bar','Bar','cup'],['limp','Limpeza','spray']];
const STOCK_PAGES=['o-stock','o-stock-out','o-stock-hist','o-stock-buy','g-buy','o-stock-moves','o-stock-items','g-salon'];
const STOCK_WINDOW=120,ST_MARGINS=[0,10,20,30],ST_UNITS=[['UN','Unidade'],['CX','Caixa'],['PCT','Pacote'],['FD','Fardo'],['RL','Rolo'],['PAR','Par'],['PC','Peça'],['L','Litro'],['KG','Quilo'],['GL','Galão']];
let stItems=[],stMoves=[],stCfg={},stError='',stLoadedAt=0,stLoading=null,stMonthCache={},stIdx=null;
const stName=k=>STOCKS.find(s=>s[0]===k)?.[1]||k;
const stCover=k=>Number(stCfg[k]?.cover_days)||30;
const stNum=v=>Number(v)||0;
const stQ=v=>{const n=Math.round(stNum(v)*100)/100;return n.toLocaleString('pt-BR',{maximumFractionDigits:2})};
const st1=v=>v==null||!Number.isFinite(v)?'—':(Math.round(v*10)/10).toLocaleString('pt-BR',{maximumFractionDigits:1});
const stById=id=>stItems.find(i=>i.id===id);
// O Bar não usa stock_items: são os itens do salão, controlados pela contagem dos garçons.
const stActive=k=>stItems.filter(i=>i.active!==false&&i.stock!=='bar'&&(!k||k==='all'||i.stock===k)).sort((a,b)=>String(a.grp||'').localeCompare(String(b.grp||''),'pt-BR')||String(a.name).localeCompare(String(b.name),'pt-BR'));
const stErrText=e=>/stock_|relation|schema cache|PGRST20[05]/i.test(`${e?.message} ${e?.code}`)?'Falta atualizar o banco: execute supabase/estoque.sql no Supabase.':/fetch|network/i.test(e?.message||'')?'Sem internet. Tente de novo.':/row-level|permission|não lança|Só a gestão/i.test(e?.message||'')?'Seu perfil não pode fazer isso no estoque.':(e?.message||'Não foi possível salvar.');

async function loadStock(force){if(!me()||!(isManager()||isOffice())){stItems=[];stMoves=[];stIdx=null;return}
 if(!force&&stLoadedAt&&Date.now()-stLoadedAt<60000)return;if(stLoading)return stLoading;
 stLoading=(async()=>{try{const since=addDays(today(),-STOCK_WINDOW);
  const [items,moves,cfg]=await Promise.all([fetchAll('stock_items','*',q=>q,'id'),fetchAll('stock_moves','*',q=>q.gte('date',since),'id'),fetchAll('stock_config','*',q=>q,'stock')]);
  stItems=items;stMoves=moves;stCfg=Object.fromEntries(cfg.map(c=>[c.stock,c]));stIdx=null;stError='';stLoadedAt=Date.now()}
  catch(e){stError=stErrText(e)}finally{stLoading=null}})();return stLoading}
{const a0=loadAdm;loadAdm=async function(...x){const r=await a0.apply(this,x);await loadStock();return r}}
{const n0=navigate;navigate=function(page,...x){const r=n0.call(this,page,...x);if(STOCK_PAGES.includes(page)&&(!stLoadedAt||Date.now()-stLoadedAt>60000))loadStock(true).then(()=>{if(STOCK_PAGES.includes(view.page))render()});return r}}

/* ---------- Cálculos ---------- */
// Movimentos de cada item, na ordem em que aconteceram.
function stIndex(){if(stIdx&&stIdx.src===stMoves)return stIdx.map;const map=new Map();for(const m of [...stMoves].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)))){if(!map.has(m.item_id))map.set(m.item_id,[]);map.get(m.item_id).push(m)}stIdx={src:stMoves,map};return map}
// Saída = baixas + o que sumiu nas contagens (diferença negativa). A primeira contagem do item é o saldo inicial.
function stOut(ms,from,to){let sold=0,loss=0;ms.forEach((m,i)=>{if(m.date<from||m.date>to)return;if(m.type==='saida')sold+=stNum(m.qty);else if(m.type==='ajuste'&&i>0&&stNum(m.delta)<0)loss+=-stNum(m.delta)});return {sold,loss,out:sold+loss}}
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
function stMonthMoves(m){const start=m+'-01';return start>=addDays(today(),-STOCK_WINDOW)?stMoves.filter(x=>x.date.slice(0,7)===m):stMonthCache[m]}
// Gastos do mês: consumo (baixas × preço do item) e compras (entradas × preço pago).
function stSpend(moves,k){let cons=0,buy=0;for(const m of moves||[]){const it=stById(m.item_id);if(!it||(k&&k!=='all'&&it.stock!==k))continue;if(m.type==='saida')cons+=stNum(m.qty)*stNum(it.price);else if(m.type==='entrada')buy+=stNum(m.qty)*stNum(m.price??it.price)}return {cons,buy}}

/* ---------- Pedaços de tela ---------- */
function stNotice(){return stError?`<div class="notice warn">${icon('info')}<div>${esc(stError)}</div></div>`:!stLoadedAt?`<p class="micro">Carregando o estoque…</p>`:''}
function stChips(cur,all,act='adm-st-stock',noBar=!isManager()){const opts=[...(all?[['all','Todos','box']]:[]),...STOCKS.filter(s=>!(noBar&&s[0]==='bar'))];return `<div class="st-chips" role="group" aria-label="Estoque">${opts.map(([k,l,ic])=>`<button class="${k===cur?'on':''}" data-action="${act}" data-v="${k}" aria-pressed="${k===cur}">${icon(ic)}${l}<b>${stCount(k)}</b></button>`).join('')}</div>`}
const stCur=(all,noBar=!isManager())=>{const v=view.stStock;return v&&(all||v!=='all')&&(v==='all'||STOCKS.some(s=>s[0]===v))&&!(noBar&&v==='bar')?v:all?'all':noBar?'adm':'bar'};
// Bar = itens do salão: saldo pela última contagem dos garçons; média e sugestão do pedido do salão (contagens + reposições).
function stBarRows(margin=10){if(!isManager()||typeof buyPlan!=='function')return [];let P;try{P=buyPlan(30,margin)}catch(e){return []}
 return P.rows.map(r=>{const qty=r.stockNow??r.stock,rate=r.rate,days=r.cover,status=qty===0?'zero':rate>0&&days!=null&&days<7?'acaba':rate>0&&days!=null&&days<30?'pedir':rate==null?'novo':rate===0&&qty>0?'parado':'ok';
  return {it:{id:'bar:'+r.name,stock:'bar',name:r.name,unit:'UN',grp:r.group},qty:qty??0,rate,n:30,days,sug:r.suggest||0,status,price:0,bar:true}})}
function stCount(k){if(k==='bar')return isManager()&&typeof countItems==='function'?countItems().length:0;if(k==='all')return stActive().length+stCount('bar');return stActive(k).length}
const stCalcs=(k,margin=10)=>[...(k==='bar'?[]:stActive(k).map(it=>stCalc(it,margin))),...(k==='all'||k==='bar'?stBarRows(margin):[])];
// Telas do salão (pedido e itens da contagem) mostradas dentro do Estoque, no Bar.
function stEmbed(h,title,sub){h=h.replace(/^\s*<nav class="area-nav[\s\S]*?<\/nav>/,'').replace(/(<p class="eyebrow">)[^<]*(<\/p><h1>)[^<]*(<\/h1>)/,`$1Estoque$2${title}$3`);
 const i=h.indexOf('<p class="subtitle page-sub">'),chips=stChips('bar',false);if(i<0)return sectorTabs()+h+chips;const j=h.indexOf('</p>',i)+4;return sectorTabs()+h.slice(0,i)+`<p class="subtitle page-sub">${sub}</p>`+chips+h.slice(j)}
function stEmpty(k){return `<div class="empty st-empty">${icon('box')}<div>Nenhum item ${k&&k!=='all'?'em '+esc(stName(k)):'no estoque'} ainda.${isManager()?`<br><button class="button compact" data-action="adm-st-item-new" data-v="${k&&k!=='all'?k:''}">${icon('plus')}Cadastrar item</button>`:' A gestão cadastra os itens.'}</div></div>`}
function stMoveRow(m,undo){const it=stById(m.item_id),T={saida:['Baixa','out'],entrada:['Entrada','in'],ajuste:['Contagem','adj']}[m.type],d=stNum(m.delta);
 return `<div class="st-move ${T[1]}"><span class="st-mv-type">${T[0]}</span><div class="grow"><strong>${esc(it?.name||'Item removido')}</strong><small>${esc(stName(it?.stock))} · ${dateBR(m.date)}${m.created_at?' às '+timeOf(m.created_at):''} · ${esc(shortName(m.created_by_name||'—'))}${m.to_whom?' · para '+esc(m.to_whom):''}${m.note?' · '+esc(m.note):''}${m.edited_at?` · <em>corrigido${m.edited_by_name&&m.edited_by_name!==m.created_by_name?' por '+esc(shortName(m.edited_by_name)):''}</em>`:''}</small></div>
 <div class="st-mv-num"><b class="${d<0?'neg':d>0?'pos':''}">${m.type==='ajuste'?(d>0?'+':'')+stQ(d):(m.type==='saida'?'−':'+')+stQ(m.qty)}</b><small>saldo ${stQ(m.balance)} ${esc(it?.unit||'')}</small></div>${undo&&stCanEdit(m)?`<button class="icon-btn" data-action="adm-st-edit" data-id="${m.id}" aria-label="Corrigir ou desfazer" title="Corrigir ou desfazer">${icon('edit')}</button>`:''}</div>`}
// Quem deu a baixa corrige ou desfaz a própria por até 3 dias; a gestão, qualquer lançamento.
const stCanEdit=m=>isManager()||(m.created_by===authId&&m.type==='saida'&&spDay(m.created_at)>=addDays(today(),-3));
const stCanUndo=stCanEdit;
const stFindMove=id=>stMoves.find(x=>x.id===id)||Object.values(stMonthCache).flat().find(x=>x.id===id);
function stEditDialog(m){const it=stById(m.item_id),T={saida:'baixa',entrada:'entrada',ajuste:'contagem'}[m.type];
 openModal(modalHead('Corrigir '+T)+`<form id="st-edit-form"><p class="subtitle"><b>${esc(it?.name||'Item')}</b> · ${esc(stName(it?.stock))} · ${dateBR(m.date)}${m.created_at?' às '+timeOf(m.created_at):''} · lançado por ${esc(shortName(m.created_by_name||'—'))}</p>
 ${m.type==='ajuste'?`<p class="micro">${icon('info')}A quantidade de uma contagem não se corrige: desfaça e conte de novo em Lançar → Contagem.</p>`:`<label class="field"><span>Quantidade (${esc(it?.unit||'')})</span><input type="number" name="qty" min="0.01" step="any" inputmode="decimal" required value="${esc(stNum(m.qty))}"></label>`}
 ${m.type==='saida'?`<label class="field"><span>Para quem / onde (opcional)</span><input name="to" maxlength="80" value="${esc(m.to_whom||'')}"></label>`:''}
 <label class="field"><span>Observação (opcional)</span><input name="note" maxlength="300" value="${esc(m.note||'')}"></label>
 <div class="dialog-actions"><button type="button" class="button outline danger" data-action="adm-st-undo" data-id="${m.id}">${icon('trash')}Desfazer ${T}</button><button class="button" type="submit">${icon('check')}Salvar correção</button></div></form>`);
 document.getElementById('st-edit-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),patch={note:String(f.get('note')||'').trim()||null};
  if(m.type!=='ajuste'){const q=Number(String(f.get('qty')||'').replace(',','.'));if(!(q>0)){toast('Informe a quantidade.');return}patch.qty=q}
  if(m.type==='saida')patch.to_whom=String(f.get('to')||'').trim()||null;
  if(m.type==='entrada'){const raw=String(f.get('price')||'').trim();if(raw){const pr=parseMoney(raw);if(!(pr>=0)){toast('Confira o preço.');return}patch.price=pr}else patch.price=null}
  const btn=e.target.querySelector('[type=submit]');btn.disabled=true;const {data,error}=await sb.from('stock_moves').update(patch).eq('id',m.id).select();btn.disabled=false;
  if(error||!data?.length){toast(error?stErrText(error):'Não foi possível corrigir: a baixa só pode ser corrigida por quem lançou, em até 3 dias.');return}
  for(const k of Object.keys(stMonthCache))stMonthCache[k]=stMonthCache[k].map(x=>x.id===m.id?{...x,...data[0]}:x);closeModal();await loadStock(true);render();toast('Lançamento corrigido. O saldo foi ajustado.')})}

/* ---------- Histórico de baixas ---------- */
// Administrativo: as próprias baixas (corrige ou desfaz as dos últimos 3 dias). Gestão: todas as baixas.
function oStockHist(){if(isManager())return oStockMoves();const mine=!isManager(),days=30,from=addDays(today(),-days+1),q=String(view.stHistQ||'').trim().toLowerCase(),k=stCur(true);
 const all=stMoves.filter(m=>m.type==='saida'&&m.date>=from&&(!mine||m.created_by===authId)&&(k==='all'||stById(m.item_id)?.stock===k)),list=all.filter(m=>!q||String(stById(m.item_id)?.name||'').toLowerCase().includes(q)||String(m.to_whom||'').toLowerCase().includes(q)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.created_at).localeCompare(String(a.created_at))),dates=[...new Set(list.map(m=>m.date))];
 return sectorTabs()+pageHead('Estoque',mine?'Minhas baixas':'Histórico de baixas',mine?`Tudo o que você deu baixa nos últimos ${days} dias. Errou a quantidade ou o item? Toque no lápis para corrigir ou desfazer (até 3 dias depois).`:`Todas as baixas dos últimos ${days} dias, com quem lançou. Toque no lápis para corrigir ou desfazer.`)+stNotice()+stChips(k,true,'adm-st-hist-stock')+
 `<label class="st-search">${icon('search')}<input type="search" data-st-hist value="${esc(view.stHistQ||'')}" placeholder="Buscar item ou para quem" aria-label="Buscar no histórico"></label>
 <p class="micro">${plural(list.length,'baixa','baixas')}${list.length?' · '+plural(new Set(list.map(m=>m.item_id)).size,'item diferente','itens diferentes'):''}</p>
 ${list.length?dates.map(d=>`<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${list.filter(x=>x.date===d).length}</small></div><div class="st-moves">${list.filter(x=>x.date===d).map(x=>stMoveRow(x,true)).join('')}</div>`).join(''):`<div class="empty">${icon('history')}${q?'Nada encontrado com essa busca.':mine?'Você ainda não deu baixa nestes dias.':'Nenhuma baixa nestes dias.'}</div>`}`}

/* ---------- Visão geral (gestão) ---------- */
function oStock(){if(!isManager())return oStockOut();const k=stCur(true),calc=stCalcs(k,10),items=calc,m=today().slice(0,7),sp=stSpend(stMonthMoves(m),k);
 const alert=calc.filter(c=>['zero','acaba','pedir'].includes(c.status)).sort((a,b)=>ST_RANK[a.status]-ST_RANK[b.status]||(a.days??-1)-(b.days??-1)),top=calc.filter(c=>c.rate>0).sort((a,b)=>b.rate*Math.max(b.price,1e-9)-a.rate*Math.max(a.price,1e-9)||b.rate-a.rate).slice(0,8),maxV=Math.max(...top.map(c=>c.price?c.rate*c.price:c.rate),1e-9);
 const value=calc.reduce((a,c)=>a+c.sug*c.price,0),stockVal=calc.reduce((a,c)=>a+Math.max(0,c.qty)*c.price,0),hasPrice=calc.some(c=>c.price>0),recent=[...stMoves].filter(x=>k==='all'||stById(x.item_id)?.stock===k).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,8);
 const cards=STOCKS.map(([s,l,ic])=>{const cs=stCalcs(s,10),need=cs.filter(c=>['zero','acaba','pedir'].includes(c.status)).length,v=stSpend(stMonthMoves(m),s);return `<button class="st-card${need?' warn':''}" data-action="adm-st-go-buy" data-v="${s}"><span class="st-card-top">${icon(ic)}${l}${icon('chevron','chevron')}</span><strong>${need}</strong><span>${need===1?'item para pedir':'itens para pedir'} · de ${cs.length}</span>${v.cons?`<small>Consumo no mês: ${brl(v.cons)}</small>`:''}</button>`}).join('');
 return sectorTabs()+pageHead('Estoque','Visão geral','O saldo de cada estoque, o que precisa ser pedido e quanto está sendo gasto. O administrativo dá baixa no que é pego; o app calcula a média e o pedido.',headBtn('o-stock-out','Lançar'))+stNotice()+stChips(k,true)+`
 <div class="buy-kpis st-kpis"><div><small>Itens no estoque</small><strong>${items.length}</strong><span>${plural(calc.filter(c=>c.status==='parado').length,'sem saída no mês','sem saída no mês')}</span></div>
 <div class="${alert.length?'warn':''}"><small>Para pedir</small><strong>${alert.length}</strong><span>${calc.filter(c=>c.status==='acaba').length} acabam em menos de 7 dias</span></div>
 <div class="${calc.some(c=>c.status==='zero')?'crit':''}"><small>Zerados</small><strong>${calc.filter(c=>c.status==='zero').length}</strong><span>${esc(calc.filter(c=>c.status==='zero').slice(0,2).map(c=>c.it.name).join(', '))||'nenhum'}</span></div>
 <div><small>Consumo em ${esc(monthLabel(m).split(' ')[0].toLowerCase())}</small><strong class="money">${hasPrice?brl(sp.cons):'—'}</strong><span>${hasPrice?`compras: ${brl(sp.buy)}`:'cadastre o preço dos itens'}</span></div>
 <div><small>Pedido sugerido</small><strong class="money">${hasPrice?brl(value):'—'}</strong><span>${hasPrice?`estoque parado: ${brl(stockVal)}`:'margem de 10%'}</span></div></div>
 ${k==='all'?`<div class="st-cards">${cards}</div>`:''}
 ${!items.length?stEmpty(k):''}
 ${alert.length?`<div class="section-title"><h2>Precisa de atenção</h2><small>${alert.length}</small></div><div class="st-alerts">${alert.slice(0,14).map(c=>`<button class="st-alert ${c.status}" data-action="adm-st-go-buy" data-v="${c.it.stock}"><div class="grow"><strong>${esc(c.it.name)}</strong><small>${k==='all'?esc(stName(c.it.stock))+' · ':''}saldo ${stQ(c.qty)} ${esc(c.it.unit)}${c.rate>0?` · sai ${st1(c.rate)}/dia · dura ${st1(c.days)} dias`:''}</small></div>${stStatusTag(c.status)}<span class="st-sug"><small>Comprar</small><b>${c.sug||'—'}</b></span></button>`).join('')}</div>${alert.length>14?`<button class="text-btn" data-action="adm-st-go-buy" data-v="${k==='all'?'bar':k}">Ver todos no pedido do mês</button>`:''}`:''}
 ${top.length?`<div class="section-title"><h2>O que mais sai</h2><small>${hasPrice?'por valor, ':''}últimos 30 dias</small></div><div class="buy-rank st-rank" role="list">${top.map(c=>{const v=c.price?c.rate*c.price:c.rate;return `<div class="rk" role="listitem"><span class="rk-name">${esc(c.it.name)}</span><span class="rk-bar"><i style="width:${Math.max(2,Math.round(v/maxV*100))}%"></i></span><span class="rk-val">${st1(c.rate)}/dia${c.price?` · ${brl(c.rate*30*c.price)}/mês`:''}</span></div>`}).join('')}</div>`:''}
 ${recent.length?`<div class="section-title"><h2>Últimos lançamentos</h2><button class="text-btn" data-action="o-stock-moves">Ver todos</button></div><div class="st-moves">${recent.map(x=>stMoveRow(x,false)).join('')}</div>`:''}`}

/* ---------- Lançar: baixa (todos), entrada e contagem (gestão) ---------- */
const ST_MODES=[['saida','Baixa','Dar baixa'],['entrada','Entrada','Registrar entrada'],['ajuste','Contagem','Salvar contagem']];
const stDraftKey=()=>`gav-estoque-rascunho:${authId}`;
function stDraft(){if(!stDraft.v||stDraft.owner!==authId){let v=null;try{v=JSON.parse(localStorage.getItem(stDraftKey())||'null')}catch(e){}stDraft.v=v&&typeof v==='object'?v:{};stDraft.owner=authId}for(const [k] of ST_MODES)if(!stDraft.v[k]||typeof stDraft.v[k]!=='object')stDraft.v[k]={};return stDraft.v}
function stDraftSave(){try{localStorage.setItem(stDraftKey(),JSON.stringify(stDraft()))}catch(e){}}
const stMode=()=>isManager()&&ST_MODES.some(m=>m[0]===view.stMode)?view.stMode:'saida';
function stPicked(mode=stMode()){const d=stDraft()[mode];return Object.entries(d).filter(([id,v])=>stById(id)&&v!==''&&v!=null&&Number.isFinite(Number(v))&&(mode==='ajuste'?Number(v)>=0:Number(v)>0)).map(([id,v])=>({it:stById(id),v:Number(v)}))}
function stFootHtml(){const mode=stMode(),p=stPicked(mode),[,,btn]=ST_MODES.find(m=>m[0]===mode);const one=p.length===1;return p.length?`<span><b>${plural(p.length,'item','itens')}</b> ${mode==='ajuste'?(one?'contado':'contados'):(one?'marcado':'marcados')}</span><button class="text-btn" data-action="adm-st-clear">Limpar</button><button class="button" data-action="adm-st-save">${icon('check')}${btn}</button>`:''}
function stFoot(){const f=document.getElementById('st-foot');if(f){f.innerHTML=stFootHtml();f.classList.toggle('on',stPicked().length>0)}}
// Lançar (gestão) / Dar baixa (administrativo): 1) o que aconteceu, 2) a área, 3) os itens. O botão de salvar só aparece com algo marcado.
const ST_MODE_INFO={saida:['box','Baixa','Saiu do estoque','Toque em + nos itens que foram pegos.'],entrada:['download','Entrada','Chegou compra','Informe quanto chegou de cada item.'],ajuste:['checklist','Contagem','Conferir o saldo','Digite quanto tem de verdade. O saldo é corrigido e a diferença fica registrada.']};
function oStockOut(){const mode=stMode(),k=stCur(false,true),items=stActive(k),d=stDraft()[mode],mgr=isManager(),mine=mgr?stMoves.filter(m=>m.date===today()||spDay(m.created_at)===today()):stMoves.filter(m=>m.created_by===authId&&spDay(m.created_at)===today()),todays=[...mine].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 const groups=[];for(const it of items){const g=it.grp||'';let x=groups.find(y=>y.g===g);if(!x)groups.push(x={g,items:[]});x.items.push(it)}
 const row=it=>{const v=d[it.id]??'',low=stNum(it.qty)<=0;return `<div class="st-row${v!==''?' picked':''}" data-st-name="${esc(String(it.name).toLowerCase())}"><div class="grow"><strong>${esc(it.name)}</strong><small class="${low?'neg':''}">Tem ${stQ(it.qty)} ${esc(it.unit)}</small></div>${mode==='ajuste'?`<label class="st-count"><input type="number" min="0" step="any" inputmode="decimal" data-st-qty="${it.id}" value="${esc(v)}" placeholder="${stQ(it.qty)}" aria-label="Quantidade contada de ${esc(it.name)}"><small>${esc(it.unit)}</small></label>`:`<div class="stepper"><button type="button" data-action="adm-st-dec" data-id="${it.id}" aria-label="Menos">−</button><input type="number" min="0" step="any" inputmode="decimal" data-st-qty="${it.id}" value="${esc(v)}" placeholder="0" aria-label="Quantidade de ${esc(it.name)}"><button type="button" data-action="adm-st-inc" data-id="${it.id}" aria-label="Mais">+</button></div>`}</div>`};
 const modes=mgr?`<div class="st-modes" role="group" aria-label="O que aconteceu">${ST_MODES.map(([m])=>{const [ic,l,h]=ST_MODE_INFO[m];return `<button class="st-mode${m===mode?' on':''}" data-action="adm-st-mode" data-v="${m}" aria-pressed="${m===mode}">${icon(ic)}<span><b>${l}</b><small>${h}</small></span></button>`}).join('')}</div>`:'';
 const hist=`<button class="text-btn" data-action="${mgr?'o-stock-moves':'o-stock-hist'}">${mgr?'Ver histórico':'Ver todas'}</button>`;
 return sectorTabs()+pageHead('Estoque',mgr?'Lançar':'Dar baixa',mgr?'Escolha o que aconteceu, a área e os itens.':'Marque o que você pegou do estoque. O saldo baixa na hora, com o seu nome.')+stNotice()+modes+stChips(k,false,'adm-st-stock',true)+
 (items.length?`<p class="st-hint">${esc(ST_MODE_INFO[mode][3])}</p>${items.length>8?`<label class="st-search">${icon('search')}<input type="search" data-st-search placeholder="Buscar item" aria-label="Buscar item"></label>`:''}<div class="st-list">${groups.map(x=>`<div class="st-group">${(x.g||groups.length>1)?stGrpHead(x.g):''}${x.items.map(row).join('')}</div>`).join('')}<p class="empty st-none" hidden>Nenhum item com esse nome.</p></div>`:stEmpty(k))+
 `<div class="st-foot${stPicked(mode).length?' on':''}" id="st-foot">${stFootHtml()}</div>
 ${todays.length?`<div class="section-title"><h2>${mgr?'Hoje':'Suas baixas de hoje'}</h2>${hist}</div><div class="st-moves">${todays.slice(0,40).map(x=>stMoveRow(x,true)).join('')}</div>`:mgr?`<p class="st-more">${hist}</p>`:''}`}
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
  stDraft()[mode]={};stDraftSave();closeModal();await loadStock(true);render();toast(mode==='saida'?`Baixa registrada: ${plural(rows.length,'item','itens')}.`:mode==='entrada'?'Entrada registrada.':'Contagem salva. Saldo corrigido.')})}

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
 return sectorTabs()+pageHead('Estoque','Pedido do mês',`O que comprar para os próximos ${C} dias, com base no que sai de verdade (baixas e diferenças de contagem).`,P.rows.length?`<div class="head-actions"><button class="text-btn" data-action="adm-st-copy">${icon('copy')}Copiar pedido</button><button class="button compact" data-action="adm-st-export">${icon('download')}Baixar planilha</button></div>`:'')+stNotice()+stChips(k,false)+
 `<div class="buy-ctrl"><div><small>Margem de segurança</small><div class="seg" role="group" aria-label="Margem">${ST_MARGINS.map(x=>chip(x,x?`+${x}%`:'Sem')).join('')}</div></div><div><small>Prazo para pedido</small><button class="button outline compact" data-action="adm-st-cover" data-v="${k}">${icon('calendar')}${C} dias</button></div></div>
 <div class="buy-kpis"><div><small>Itens para comprar</small><strong>${toBuy.length}</strong><span>de ${P.rows.length} itens</span></div><div class="${P.rows.some(r=>r.status==='acaba')?'warn':''}"><small>Acabam em 7 dias</small><strong>${P.rows.filter(r=>r.status==='acaba').length}</strong><span>${esc(P.rows.filter(r=>r.status==='acaba').slice(0,2).map(r=>r.it.name).join(', '))||'nenhum'}</span></div><div class="${P.rows.some(r=>r.status==='zero')?'crit':''}"><small>Zerados</small><strong>${P.rows.filter(r=>r.status==='zero').length}</strong><span>${esc(P.rows.filter(r=>r.status==='zero').slice(0,2).map(r=>r.it.name).join(', '))||'nenhum'}</span></div><div><small>Valor estimado</small><strong class="money">${total?brl(total):'—'}</strong><span>${total?'pelo último preço':'cadastre o preço dos itens'}</span></div></div>
 ${noBase.length?`<p class="buy-alert">${icon('info')}<span><b>${plural(noBase.length,'item ainda não tem','itens ainda não têm')} lançamentos</b> (sem saldo inicial nem baixas): faça uma contagem em Lançar → Contagem para começar.</span></p>`:''}
 ${short.length?`<p class="micro buy-base">${icon('info')}Alguns itens têm menos de 7 dias de lançamentos: a média vai se firmando a cada baixa.</p>`:''}
 ${P.rows.length?`<div class="buy-list">${P.rows.map(row).join('')}</div>`:stEmpty(k)}
 <details class="buy-how"><summary>Como os números são calculados</summary><ul>
  <li><b>Média/dia:</b> baixas + o que sumiu nas contagens, nos últimos 30 dias (ou desde o primeiro lançamento do item, enquanto não completa 30), dividido pelos dias.</li>
  <li><b>Dura:</b> saldo ÷ média por dia. Abaixo de 7 dias fica em amarelo; abaixo de 3, em vermelho.</li>
  <li><b>Comprar:</b> média × prazo para pedido (${C} dias) + margem de segurança − saldo.</li>
  <li><b>Pedir:</b> quando o estoque dura menos que o prazo para pedido.</li>
  <li><b>Tendência:</b> média dos últimos 30 dias comparada com a dos 30 anteriores.</li></ul></details>`}
function stBuyText(){const k=stCur(false),P=stPlan(k),rows=P.rows.filter(r=>P.buyOf(r)>0);if(!rows.length)return '';return [`*Pedido ${stName(k)}* (${dateBR(today())} · próximos ${stCover(k)} dias)`,'',...rows.map(r=>`• ${r.it.name}: ${stQ(P.buyOf(r))} ${r.it.unit}`)].join('\n')}
async function stExportBuy(){const k=stCur(false),P=stPlan(k);let X;try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const wb=new X.Workbook(),ws=wb.addWorksheet('Pedido '+stName(k)),navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},white={argb:'FFFFFFFF'},line={style:'thin',color:{argb:'FFBFBFBF'}},C=stCover(k);
 ws.columns=[{width:44},{width:10},{width:11},{width:12},{width:12},{width:14},{width:12},{width:12},{width:14},{width:20}];
 ws.mergeCells('A1:G1');const t=ws.getCell('A1');t.value=`PEDIDO ${stName(k).toUpperCase()} — PRÓXIMOS ${C} DIAS (${dateBR(today())})`;t.font={name:'Arial',size:14,bold:true,color:white};t.fill=navy;ws.getRow(1).height=24;
 ws.getCell('A2').value=`Média dos últimos 30 dias (baixas + diferenças de contagem) · margem ${P.margin}% · prazo ${C} dias`;ws.getCell('A2').font={name:'Arial',size:9,italic:true};
 const head=['ITEM','UNIDADE','SALDO','MÉDIA/DIA','DIAS DE ESTOQUE','COMPRAR','STATUS'];head.forEach((h,i)=>{const c=ws.getCell(4,i+1);c.value=h;c.font={name:'Arial',size:10,bold:true,color:white};c.fill=navy;c.alignment={horizontal:'center',vertical:'middle',wrapText:true}});ws.getRow(4).height=28;
 const ST={zero:'ZERADO',acaba:'REALIZAR PEDIDO',pedir:'REALIZAR PEDIDO',ok:'OK',parado:'SEM SAÍDA',novo:'SEM LANÇAMENTOS'};
 P.rows.forEach((r,i)=>{const b=P.buyOf(r),row=ws.getRow(5+i);row.values=[r.it.name,r.it.unit,r.qty,r.rate==null?null:Math.round(r.rate*10)/10,r.days==null?null:Math.round(r.days),b,ST[r.status]];
  row.eachCell({includeEmpty:true},(c,j)=>{c.font={name:'Arial',size:10,bold:j===6,color:j===7&&ST[r.status]!=='OK'?{argb:'FFC0392B'}:undefined};c.border={bottom:line};if(j>1)c.alignment={horizontal:'center'}})});
 ws.views=[{state:'frozen',ySplit:4}];ws.autoFilter={from:'A4',to:'G4'};
 const buf=await wb.xlsx.writeBuffer(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download=`pedido-${k}-${today()}.xlsx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);toast('Planilha do pedido baixada.')}

/* ---------- Movimentações ---------- */
async function stFetchMonth(m){const [y,mm]=m.split('-').map(Number),end=new Date(y,mm,0).getDate();try{stMonthCache[m]=await fetchAll('stock_moves','*',q=>q.gte('date',m+'-01').lte('date',`${m}-${String(end).padStart(2,'0')}`),'id')}catch(e){stMonthCache[m]=[];toast(stErrText(e))}if(view.page==='o-stock-moves')render()}
function stBarNote(){return `<div class="empty">${icon('checklist')}O Bar é controlado pela contagem dos garçons: cada turno (dia e noite) é uma contagem, com as reposições que chegaram.<div class="space"></div><button class="button compact" data-action="g-counts">Ver as contagens</button></div>`}
// Histórico do Bar = contagens dos garçons: cada turno mostra o que saiu e o que chegou em relação à contagem anterior.
function stBarHist(m){const all=Object.values(counts).filter(c=>Array.isArray(c.items)).sort((a,b)=>countT(a)-countT(b)),rows=[];let prev=null;
 for(const c of all){const out=[],got=[];if(prev)for(const it of c.items){const q=Number(it.qty);if(!Number.isFinite(q))continue;const p=prev.items.find(x=>x.name===it.name),pq=Number(p?.qty);if(!p||!Number.isFinite(pq)||it.fix)continue;const inn=Number(it.in)||0;
   if(inn>0){got.push([it.name,inn]);const o=pq+inn-q;if(o>0)out.push([it.name,o])}else if(q>pq)got.push([it.name,q-pq]);else if(q<pq)out.push([it.name,pq-q])}
  if(String(c.date).startsWith(m))rows.push({c,out:out.sort((a,b)=>b[1]-a[1]),got,first:!prev});prev=c}
 if(!rows.length)return `<div class="empty">${icon('checklist')}Nenhuma contagem dos garçons neste mês.<div class="space"></div><button class="button compact" data-action="g-counts">Ver as contagens</button></div>`;
 rows.reverse();const days=[...new Set(rows.map(r=>r.c.date))],tag=(l,cls)=>l.map(([n,q])=>`<span class="st-bar-tag ${cls}">${esc(n)} <b>${cls==='out'?'▼':'▲'} ${esc(String(stNum(q)).replace('.',','))}</b></span>`).join('');
 return `<p class="micro st-month-sum">${icon('checklist')}O Bar segue a contagem dos garçons: cada turno comparado com o anterior. ▼ saiu · ▲ chegou.</p>`+days.map(d=>`<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${plural(rows.filter(r=>r.c.date===d).length,'contagem','contagens')}</small></div><div class="st-moves">${rows.filter(r=>r.c.date===d).map(({c,out,got,first})=>{const tot=out.reduce((t,x)=>t+x[1],0);
  return `<details class="st-bar-row"><summary><span class="st-bar-ic">${icon('checklist')}</span><span class="grow"><strong>${esc(shiftLabel(c.shift))} · ${esc(teamNames(c))}</strong><small>${esc(countTime(c))} · ${first?'primeira contagem':out.length?`${plural(out.length,'item saiu','itens saíram')} (${esc(String(stNum(tot)).replace('.',','))} un.)`:'nada saiu'}${got.length?` · ${plural(got.length,'reposição','reposições')}`:''}</small></span>${icon('chevron')}</summary>
  <div class="st-bar-body">${out.length?`<p><b>Saiu</b></p><div class="st-bar-tags">${tag(out,'out')}</div>`:''}${got.length?`<p><b>Chegou</b></p><div class="st-bar-tags">${tag(got,'in')}</div>`:''}${!out.length&&!got.length?'<p class="micro">Sem diferença em relação à contagem anterior.</p>':''}${c.notes?`<p class="micro">Obs.: ${esc(c.notes)}</p>`:''}</div></details>`}).join('')}</div>`).join('')}
function oStockMoves(){if(!isManager())return oStockHist();const m=view.stMonth||today().slice(0,7),k=stCur(true),type=['saida','entrada','ajuste'].includes(view.stType)?view.stType:'all',all=stMonthMoves(m);
 if(!all){stFetchMonth(m);return sectorTabs()+pageHead('Estoque','Histórico','')+`<p class="micro">Carregando ${esc(monthLabel(m))}…</p>`}
 const list=all.filter(x=>(k==='all'||stById(x.item_id)?.stock===k)&&(type==='all'||x.type===type)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.created_at).localeCompare(String(a.created_at))),days=[...new Set(list.map(x=>x.date))],sp=stSpend(all,k);
 const tchip=(v,l)=>`<button class="${v===type?'on':''}" data-action="adm-st-type" data-v="${v}" aria-pressed="${v===type}">${l}</button>`,cnt=t=>all.filter(x=>(k==='all'||stById(x.item_id)?.stock===k)&&x.type===t).length;
 return sectorTabs()+pageHead('Estoque','Histórico','Tudo o que saiu (baixas), entrou e foi contado, com quem lançou e quando. Toque no lápis para corrigir ou desfazer um lançamento.',list.length?headBtn('adm-st-moves-export','Baixar planilha','download'):'')+stNotice()+
 `<div class="month-nav"><button class="icon-btn" data-action="adm-st-month" data-step="-1" aria-label="Mês anterior">${icon('back')}</button><strong>${esc(monthLabel(m))}</strong><button class="icon-btn" data-action="adm-st-month" data-step="1" aria-label="Próximo mês" ${m>=today().slice(0,7)?'disabled':''}>${icon('chevron')}</button></div>`+stChips(k,true)+
 (k==='bar'?stBarHist(m):`<div class="seg st-types" role="group" aria-label="Tipo">${tchip('all','Todos')}${tchip('saida',`Baixas ${cnt('saida')}`)}${tchip('entrada',`Entradas ${cnt('entrada')}`)}${tchip('ajuste',`Contagens ${cnt('ajuste')}`)}</div>`)+`
 ${k!=='bar'&&(sp.cons||sp.buy)?`<p class="micro st-month-sum">${icon('wallet')}No mês: consumo de ${brl(sp.cons)} · compras de ${brl(sp.buy)} (pelo preço cadastrado)</p>`:''}
 ${k==='bar'?'':list.length?days.map(d=>`<div class="section-title"><h2>${esc(longDate(d).replace(/^./,c=>c.toUpperCase()))}</h2><small>${list.filter(x=>x.date===d).length}</small></div><div class="st-moves">${list.filter(x=>x.date===d).map(x=>stMoveRow(x,true)).join('')}</div>`).join(''):`<div class="empty">${icon('box')}Nenhum lançamento neste mês.</div>`}`}
async function stExportMoves(){const m=view.stMonth||today().slice(0,7),k=stCur(true),list=(stMonthMoves(m)||[]).filter(x=>k==='all'||stById(x.item_id)?.stock===k).sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.created_at).localeCompare(String(b.created_at)));let X;
 try{toast('Gerando a planilha…');X=await loadExcel()}catch(e){toast('Não foi possível gerar a planilha. Confira a internet e tente de novo.');return}
 const wb=new X.Workbook(),ws=wb.addWorksheet('Movimentações'),navy={type:'pattern',pattern:'solid',fgColor:{argb:'FF160678'}},white={argb:'FFFFFFFF'};
 ws.columns=[{header:'DATA',width:12},{header:'HORA',width:8},{header:'ESTOQUE',width:15},{header:'ITEM',width:44},{header:'UNIDADE',width:9},{header:'TIPO',width:11},{header:'QUANTIDADE',width:12},{header:'SALDO DEPOIS',width:13},{header:'PREÇO UN.',width:11},{header:'QUEM LANÇOU',width:22},{header:'PARA QUEM',width:22},{header:'OBSERVAÇÃO',width:34}];
 ws.getRow(1).eachCell(c=>{c.font={name:'Arial',bold:true,color:white};c.fill=navy});
 const T={saida:'BAIXA',entrada:'ENTRADA',ajuste:'CONTAGEM'};for(const x of list){const it=stById(x.item_id);ws.addRow([dateBR(x.date),x.created_at?timeOf(x.created_at):'',stName(it?.stock),it?.name||'',it?.unit||'',T[x.type],x.type==='ajuste'?stNum(x.delta):x.type==='saida'?-stNum(x.qty):stNum(x.qty),stNum(x.balance),x.price??null,x.created_by_name||'',x.to_whom||'',x.note||''])}
 ws.views=[{state:'frozen',ySplit:1}];ws.autoFilter={from:'A1',to:'L1'};
 const buf=await wb.xlsx.writeBuffer(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download=`estoque-movimentacoes-${m}.xlsx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);toast('Planilha baixada.')}

/* ---------- Itens (gestão) ---------- */
function oStockItems(){if(stCur(false)==='bar')return stBarItems();const k=stCur(false),showOff=!!view.stShowOff,items=stItems.filter(i=>i.stock===k&&(showOff||i.active!==false)).sort((a,b)=>String(a.grp||'').localeCompare(String(b.grp||''),'pt-BR')||String(a.name).localeCompare(String(b.name),'pt-BR')),off=stItems.filter(i=>i.stock===k&&i.active===false).length;
 return sectorTabs()+pageHead('Estoque','Configurar itens','Aqui você define o que é de cada área (Administrativo, Recreação, Bar e Limpeza) e a unidade e o tipo de cada item. Para mudar um item de área, abra o item e troque o estoque. O saldo muda só por lançamento (baixa, entrada ou contagem).',headBtn('adm-st-item-new','Novo item'))+stNotice()+stChips(k,false)+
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
 <label class="field"><span>Área (estoque)</span><select name="stock">${STOCKS.filter(x=>!it||x[0]!=='bar').map(([s,l])=>`<option value="${s}"${s===k?' selected':''}>${s==='bar'?l+' (contagem dos garçons)':l}</option>`).join('')}</select></label>
 <label class="field"><span>Nome do item</span><input name="name" required maxlength="120" value="${esc(it?.name||'')}" placeholder="Ex.: ÁGUA MINERAL 500 ML"></label>
 <div class="field-row"><label class="field"><span>Unidade</span><select name="unit">${(()=>{const cur=it?.unit||'UN',l=ST_UNITS.some(u=>u[0]===cur)?ST_UNITS:[...ST_UNITS,[cur,cur]];return l.map(([u,n])=>`<option value="${esc(u)}"${u===cur?' selected':''}>${esc(n)}</option>`).join('')})()}</select></label>
 <label class="field"><span>Tipo (opcional)</span><select name="grp-sel">${stGrpOpts(k,it?.grp||'')}</select></label></div>
 <label class="field st-newgrp" hidden><span>Nome do novo tipo</span><input name="grp-new" maxlength="60" autocomplete="off" placeholder="Ex.: Bebidas"></label>
 ${it?`<p class="micro">${icon('info')}Saldo atual: <b>${stQ(it.qty)} ${esc(it.unit)}</b>. Para corrigir, faça uma contagem em Lançar → Contagem.</p>`:`<label class="field"><span>Saldo inicial (o que tem hoje)</span><input name="initial" type="number" min="0" step="any" inputmode="decimal" placeholder="0"></label>`}
 <div class="dialog-actions">${it?`<button type="button" class="button outline" data-action="adm-st-item-toggle" data-id="${it.id}">${it.active===false?'Reativar':'Desativar'}</button>`:`<button type="submit" class="button outline" name="again" value="1">Salvar e cadastrar outro</button>`}<button class="button" type="submit">${icon('check')}Salvar</button></div></form>`);
 {const fm=document.getElementById('st-item-form');fm.elements?.stock?.addEventListener('change',()=>{if(fm.elements.stock.value!=='bar')return;const n=fm.elements.name.value;countItemDialog(null);const i=document.querySelector('#ci-form [name=name]');if(i)i.value=n})}
 {const fm=document.getElementById('st-item-form');if(fm?.elements){const sel=fm.elements['grp-sel'],box=fm.querySelector('.st-newgrp');
  sel.addEventListener('change',()=>{box.hidden=sel.value!=='__new';if(!box.hidden)fm.elements['grp-new'].focus()});
  fm.elements.stock.addEventListener('change',()=>{if(fm.elements.stock.value==='bar')return;sel.innerHTML=stGrpOpts(fm.elements.stock.value,'');box.hidden=true})}}
 document.getElementById('st-item-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),again=e.submitter?.name==='again',numOrNull=v=>{const s=String(v??'').trim().replace(',','.');if(!s)return null;const n=Number(s);return Number.isFinite(n)&&n>=0?n:NaN};
  const price=it?.price??null,min=null,pack=null,initial=it?null:numOrNull(f.get('initial'));
  if([min,pack,initial].some(Number.isNaN)||(price!==null&&!(price>=0))){toast('Confira os números.');return}
  if(f.get('grp-sel')==='__new'&&!String(f.get('grp-new')||'').trim()){toast('Escreva o nome do novo tipo.');e.target.elements['grp-new']?.focus();return}
  const data={stock:String(f.get('stock')),name:String(f.get('name')||'').trim().replace(/\s+/g,' '),unit:String(f.get('unit')||'UN').trim().toUpperCase(),grp:(f.get('grp-sel')==='__new'?String(f.get('grp-new')||''):String(f.get('grp-sel')||'')).trim().replace(/\s+/g,' ')||null,min_qty:min,pack,price};
  if(!data.name){toast('Informe o nome do item.');return}if(stItems.some(x=>x.id!==it?.id&&x.stock===data.stock&&x.name.toLowerCase()===data.name.toLowerCase())){toast('Já existe um item com esse nome neste estoque.');return}
  const q=it?sb.from('stock_items').update(data).eq('id',it.id):sb.from('stock_items').insert(data);const {data:row,error}=await q.select().maybeSingle();if(error||!row){toast(/duplicate|unique/i.test(error?.message||'')?'Já existe um item com esse nome neste estoque.':stErrText(error));return}
  if(!it&&initial>0){const r=await sb.from('stock_moves').insert({item_id:row.id,type:'ajuste',qty:initial,note:'Saldo inicial'});if(r.error)toast('Item salvo, mas o saldo inicial não: '+stErrText(r.error))}
  await loadStock(true);view.stStock=data.stock;if(again){stItemDialog(null,data.stock);toast('Item salvo. Pode cadastrar o próximo.')}else{closeModal();render();toast(it?'Item atualizado.':'Item cadastrado.')}})}

/* ---------- Ações ---------- */
{const a0=admAction;admAction=async function(a,b,e){if(!a.startsWith('adm-st-'))return a0.call(this,a,b,e);const id=b.dataset.id,v=b.dataset.v;
 if(a==='adm-st-stock'){view.stStock=v;if(view.page==='g-buy')navigate('o-stock-buy',{stStock:v});else if(view.page==='g-salon')navigate('o-stock-items',{stStock:v});else render();return}
 if(a==='adm-st-go-buy'){navigate('o-stock-buy',{stStock:v});return}
 if(a==='adm-st-mode'){view.stMode=v;render();return}
 if(a==='adm-st-inc'||a==='adm-st-dec'){const d=stDraft()[stMode()],cur=Number(d[id])||0,nv=Math.max(0,cur+(a==='adm-st-inc'?1:-1));if(nv)d[id]=String(nv);else delete d[id];stDraftSave();const inp=document.querySelector(`[data-st-qty="${id}"]`);if(inp){inp.value=nv||'';inp.closest('.st-row')?.classList.toggle('picked',nv>0)}stFoot();return}
 if(a==='adm-st-clear'){stDraft()[stMode()]={};stDraftSave();render();return}
 if(a==='adm-st-save'){stSaveDialog();return}
 if(a==='adm-st-edit'){const m=stFindMove(id);if(m&&stCanEdit(m))stEditDialog(m);return}
 if(a==='adm-st-hist-stock'){view.stStock=v;render();return}
 if(a==='adm-st-undo'){const m=stFindMove(id),it=m&&stById(m.item_id);if(!m)return;closeModal();
  confirmDialog(`Desfazer ${m.type==='saida'?'a baixa':m.type==='entrada'?'a entrada':'a contagem'} de ${stQ(m.type==='ajuste'?m.delta:m.qty)} ${it?.unit||''} de ${it?.name||'item'}?`,'O saldo volta ao que era antes deste lançamento.','Desfazer',async()=>{const {error,count}=await sb.from('stock_moves').delete({count:'exact'}).eq('id',id);if(error||!count){toast(error?stErrText(error):'Não foi possível desfazer: só quem lançou, em até 3 dias, ou a gestão.');return}for(const k of Object.keys(stMonthCache))stMonthCache[k]=stMonthCache[k].filter(x=>x.id!==id);await loadStock(true);render();toast('Lançamento desfeito.')});return}
 if(a==='adm-st-margin'){view.stMargin=Number(v);render();return}
 if(a==='adm-st-cover'){if(!isManager())return;openModal(modalHead('Prazo para pedido · '+esc(stName(v)))+`<form id="st-cover-form"><p class="subtitle">Quantos dias de estoque o pedido deve cobrir (o "prazo para pedido" da planilha). Também é o limite para o item aparecer como “Pedir”.</p><label class="field"><span>Dias</span><input type="number" name="days" min="7" max="120" required value="${stCover(v)}"></label><div class="dialog-actions"><button class="button" type="submit">${icon('check')}Salvar</button></div></form>`);
  document.getElementById('st-cover-form').addEventListener('submit',async e=>{e.preventDefault();const n=Math.round(Number(new FormData(e.target).get('days')));if(!(n>=7&&n<=120)){toast('Use de 7 a 120 dias.');return}const {error}=await sb.from('stock_config').upsert({stock:v,cover_days:n,updated_at:new Date().toISOString()});if(error){toast(stErrText(error));return}stCfg[v]={stock:v,cover_days:n};closeModal();render();toast('Prazo atualizado.')});return}
 if(a==='adm-st-copy'){const txt=stBuyText();if(!txt){toast('Nada para comprar.');return}try{await navigator.clipboard.writeText(txt);toast('Pedido copiado.')}catch(err){toast('Não foi possível copiar.')}return}
 if(a==='adm-st-export'){await stExportBuy();return}
 if(a==='adm-st-month'){const m=view.stMonth||today().slice(0,7),[y,mm]=m.split('-').map(Number),d=new Date(y,mm-1+Number(b.dataset.step),1),nm=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;if(nm>today().slice(0,7))return;view.stMonth=nm;render();return}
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
Object.assign(PAGE_META,{'o-stock':['Estoque','Visão geral'],'o-stock-buy':['Estoque','Pedido do mês'],'o-stock-moves':['Estoque','Histórico'],'o-stock-items':['Estoque','Configurar itens'],'o-stock-hist':['Estoque','Minhas baixas'],'g-buy':['Estoque','Pedido do mês · Bar'],'g-salon':['Estoque','Configurar itens · Bar']});
function isManagerSafe(){try{return isManager()}catch(e){return false}}
Object.defineProperty(PAGE_META,'o-stock-out',{get:()=>['Estoque',isManagerSafe()?'Lançar':'Dar baixa'],enumerable:true,configurable:true});
ROOTS.push(...STOCK_PAGES.filter(p=>!ROOTS.includes(p)));
for(const p of STOCK_PAGES)SECTOR_OF[p]='estoque';
AREA_TABS.estoque=[['o-stock','Visão geral',['o-stock']],['o-stock-out','Lançar',['o-stock-out']],['o-stock-buy','Pedido do mês',['o-stock-buy','g-buy']],['o-stock-moves','Histórico',['o-stock-moves','o-stock-hist']],['o-stock-items','Configurar itens',['o-stock-items','g-salon']]];
// O pedido feito pelas contagens dos garçons (bar do salão) passa a ficar no Estoque.
// Os itens do salão são o Bar: o pedido e a lista da contagem ficam no Estoque → Bar. O Salão fica com as contagens.
AREA_TABS.garcom=AREA_TABS.garcom.filter(t=>!['g-buy','g-salon'].includes(t[0]));
const stGBuy=gBuy,stGSalon=gSalon;
function stBarBuy(){return stEmbed(stGBuy(),'Pedido do mês','O que comprar para o Bar nos próximos 30 dias. O Bar são os itens do salão: a saída vem das contagens dos garçons (dia e noite) e das reposições que eles registram.')}
function stBarItems(){return stEmbed(stGSalon(),'Configurar itens','Os itens do Bar são os mesmos que os garçons contam no salão. O que você cadastrar, editar, remover ou reordenar aqui muda a lista de contagem deles.')}
gBuy=function(){return stBarBuy()};gSalon=function(){return stBarItems()};
// O administrativo usa a tela de baixa e o histórico das próprias baixas.
{const p0=officePages;officePages=function(){const r=p0();if(!isManager()&&isOffice()){r['o-stock-out']=oStockOut;r['o-stock-hist']=oStockHist}return r}}
{const s0=sectorTabs;sectorTabs=function(...x){if(SECTOR_OF[view.page]==='estoque'&&!isManager()){const t=[['o-stock-out','Dar baixa'],['o-stock-hist','Minhas baixas']];return `<nav class="area-nav nav-tabs" aria-label="Telas do estoque">${t.map(([act,l])=>{const on=view.page===act;return `<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="${act}">${l}</button>`}).join('')}</nav>`}return s0.apply(this,x)}}
// Celular da gestão: botão próprio do Estoque.
{const n0=nav;nav=function(...x){const h=n0.apply(this,x);if(!isManager()||!/manager-nav/.test(h))return h;const on=STOCK_PAGES.includes(view.page);
 return h.replace(/<button class="active"( aria-current="page")? data-action="(o-hub|g-counts)">/,m=>on?m.replace('class="active"','class=""').replace(' aria-current="page"',''):m).replace(/(<button[^>]*data-action="g-asgs")/,`<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="o-stock">${icon('box')}Estoque</button>$1`)}}
{const n0=officeNav;officeNav=function(){const on=['o-stock-out','o-stock-hist'].includes(view.page);return n0().replace(/(<button[^>]*data-action="profile")/,`<button class="${on?'active':''}"${on?' aria-current="page"':''} data-action="o-stock-out">${icon('box')}Estoque</button>$1`)}}
{const g0=officeSideGroups;officeSideGroups=function(){const g=g0();if(isManager()||!isOffice())return g;g[0][1].push(['o-stock-out','box','Dar baixa no estoque',['o-stock-out']],['o-stock-hist','history','Minhas baixas',['o-stock-hist']]);return g}}
{const s0=sideGroups;sideGroups=function(){const g=s0();if(!isManager())return g;for(const x of g)if(Array.isArray(x[1]))x[1]=x[1].filter(it=>!['g-buy','g-salon'].includes(it[0]));
 const grp=['Estoque',[['o-stock','box','Visão geral',['o-stock']],['o-stock-out','plus','Lançar',['o-stock-out']],['o-stock-buy','cart','Pedido do mês',['o-stock-buy','g-buy']],['o-stock-moves','history','Histórico',['o-stock-moves','o-stock-hist']],['o-stock-items','settings','Configurar itens',['o-stock-items','g-salon']]]],i=g.findIndex(x=>x[0]==='Pessoas');g.splice(i<0?g.length:i,0,grp);return g}}
// Início da gestão: o que falta no estoque.
{const h0=homeInbox;homeInbox=function(){const items=h0();if(!isManager()||!stActive().length)return items;const cs=stActive().map(i=>stCalc(i,10)),z=cs.filter(c=>c.status==='zero'),ac=cs.filter(c=>c.status==='acaba');
 if(z.length||ac.length)items.push({tone:z.length?'late':'warn',area:'Estoque',ic:'box',title:[z.length?plural(z.length,'item zerado','itens zerados'):'',ac.length?plural(ac.length,'acaba','acabam')+' em menos de 7 dias':''].filter(Boolean).join(' · '),detail:[...z,...ac].slice(0,4).map(c=>c.it.name).join(' · '),action:'o-stock-buy',extra:''});return items}}
if(typeof PUSH_GO!=='undefined')PUSH_GO.push('o-stock','o-stock-out','o-stock-buy');

/* Novo item da contagem (Bar) também escolhe a área: trocar para outra abre o cadastro do estoque. */
{const c0=countItemDialog;countItemDialog=function(i,...a){const r=c0.call(this,i,...a);if(i!=null||!isManager())return r;const fm=document.getElementById('ci-form');if(!fm||fm.querySelector('[name=st-area]'))return r;
 fm.insertAdjacentHTML('afterbegin',`<label class="field"><span>Área (estoque)</span><select name="st-area">${STOCKS.map(([s,l])=>`<option value="${s}"${s==='bar'?' selected':''}>${s==='bar'?l+' (contagem dos garçons)':l}</option>`).join('')}</select></label>`);
 fm.elements['st-area'].addEventListener('change',e=>{const k=e.target.value;if(k==='bar')return;const n=fm.elements.name.value;stItemDialog(null,k);const x=document.querySelector('#st-item-form [name=name]');if(x)x.value=n});return r}}
