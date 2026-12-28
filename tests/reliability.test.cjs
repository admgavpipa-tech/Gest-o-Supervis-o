const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const main=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1],reliable=fs.readFileSync(path.join(root,'reliability.js'),'utf8'),adminJs=fs.readFileSync(path.join(root,'admin.js'),'utf8'),estoqueJs=fs.readFileSync(path.join(root,'estoque.js'),'utf8'),avisosJs=fs.readFileSync(path.join(root,'avisos.js'),'utf8');
const cfg={rooms:[{id:'r',name:'Salão'}],tasks:[{id:'t',roomId:'r',title:'Lavar',photoRequired:false}],lists:[{id:'l',name:'Lista',asgIds:['u'],items:[]}]};
function fixture(sb={rpc:async()=>({data:{version:1,records:[]}})},storage=new Map(),useGavCatalog=true){
 const element=()=>({setAttribute(){},appendChild(){},classList:{contains(){return false}},dataset:{},style:{},innerHTML:'',hidden:false});
 const document={head:element(),body:element(),addEventListener(){},createElement:element,getElementById:()=>element(),querySelector:()=>null,querySelectorAll:()=>[]};
 const c=vm.createContext({window:{supabase:{createClient:()=>sb},GAV_OPERATION:{supabaseUrl:'https://example.test',supabaseKey:'public-test',useGavCatalog}},navigator:{userAgent:'Node',platform:'Node'},document,console:{error(){}},crypto:require('node:crypto').webcrypto,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},setTimeout:()=>0,clearTimeout(){},requestAnimationFrame(){},URL,Blob,Intl,Date});
 vm.runInContext(main,c);vm.runInContext(reliable,c);vm.runInContext(adminJs,c);vm.runInContext(estoqueJs,c);vm.runInContext(avisosJs,c);
 vm.runInContext(`view.shiftOk=countDay();render=()=>{};renderSyncNotice=()=>{};closeModal=()=>{};var notices=[];toast=x=>notices.push(x);authId='u';db={users:[{id:'u',name:'Pessoa',active:true,role:'asg'}],...${JSON.stringify(cfg)},records:{},picks:{},closed:{}};configVersion=1;synced=snapshot();`,c);
 return {c,storage,run:s=>vm.runInContext(s,c)};
}
test('nomes dos perfis são exibidos com capitalização uniforme',async()=>{
 const f=fixture({rpc:async()=>({data:[]}),from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:{data:cfg,version:1}}}})});
 f.run(`fetchAll=async table=>table==='profiles'?[{id:'u',name:'  ánA   LUIZA DOS SANTOS  ',role:'analista',active:true}]:[]`);
 await f.run('loadAll()');
 assert.equal(f.run('me().name'),'Ána Luiza dos Santos');
 assert.equal(f.run(`personName("joÃO d'ÁVILA duarte-SILVA III")`),"João D'Ávila Duarte-Silva III");
 assert.equal(f.run(`personName('ANA  DE LIMA E COSTA')`),'Ana de Lima e Costa');
});
test('todos os scripts passam na análise de sintaxe',()=>{for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);new vm.Script(reliable)});
test('atraso de tarefa única continua disponível após 20 e 400 dias',()=>{const f=fixture();for(const days of [20,400]){f.run(`db.lists[0].items=[{id:'i',taskId:'t',active:true,start:addDays(today(),-${days}),created:addDays(today(),-${days})+'T12:00:00Z',repeat:{type:'once'}}]`);assert.equal(f.run(`tasksForList(db.lists[0]).filter(t=>t.overdue).length`),1)}});
test('atividade de hoje não gera cobrança duplicada',()=>{const f=fixture();f.run(`db.lists[0].items=[{id:'i',taskId:'t',active:true,start:addDays(today(),-20),created:addDays(today(),-20)+'T12:00:00Z',repeat:{type:'daily',every:1}}]`);assert.equal(f.run(`tasksForList(db.lists[0]).length`),1);assert.equal(f.run(`tasksForList(db.lists[0])[0].overdue`),false)});
test('atraso limpo pela gestão deixa de ser cobrado',()=>{const f=fixture();f.run(`var old=addDays(today(),-5);db.lists[0].items=[{id:'i',taskId:'t',active:true,start:old,created:old+'T12:00:00Z',repeat:{type:'once'}}]`);assert.equal(f.run(`tasksForList(db.lists[0]).filter(t=>t.overdue).length`),1);f.run(`db.records[old+':i']={status:'missed',date:old,aid:'i',dismissed:today()}`);assert.equal(f.run(`tasksForList(db.lists[0]).length`),0);assert.equal(f.run(`tasksForList(db.lists[0],addDays(today(),-1)).filter(t=>t.overdue).length`),1)});
test('última ocorrência mensal respeita o fim de fevereiro',()=>{const f=fixture();assert.equal(f.run(`previousOccurrence({start:'2026-01-31',repeat:{type:'monthly',day:31,every:1}},'2026-03-20')`),'2026-02-28')});
test('histórico de programação é preservado após excluir cadastros',()=>{const f=fixture();f.run(`var oldDay=addDays(today(),-1);db.lists[0].items=[{id:'i',taskId:'t',active:true,start:oldDay,created:oldDay+'T12:00:00Z',repeat:{type:'once'}}];configHistory=[{version:1,recorded_at:oldDay+'T12:00:00Z',data:JSON.parse(JSON.stringify(db))}];var oldList=db.lists[0];db.rooms=[];db.tasks=[];db.lists=[];`);assert.equal(f.run(`tasksForList(oldList,oldDay)[0].title`),'Lavar')});
test('conclusão mantém texto e lista após exclusão no mesmo dia',()=>{const f=fixture();f.run(`var d=today();db.rooms=[];db.tasks=[];db.lists=[];db.records[d+':i']={date:d,by:'u',status:'done',snapshot:{key:d+':i',date:d,aid:'i',listId:'l',listName:'Lista antiga',local:'Salão',title:'Texto executado'}}`);assert.equal(f.run(`listsForDate(today())[0].name`),'Lista antiga');assert.equal(f.run(`tasksFor('u')[0].title`),'Texto executado')});
test('só confirma conclusão depois da resposta do servidor',async()=>{let complete;const f=fixture({rpc:()=>new Promise(resolve=>complete=resolve)});const promise=f.run(`saveRecord({key:today()+':i',aid:'i',date:today(),listId:'l'},'done',{photo:null})`);assert.equal(f.run('notices.length'),0);assert.equal(f.run('pendingSave'),true);complete({data:{version:1,records:[]},error:null});assert.equal(await promise,true);assert.match(f.run('notices[0]'),/salva no servidor/)});
test('falha de conexão conserva edição para nova tentativa e reinício',async()=>{const shared=new Map(),f=fixture({rpc:async()=>({error:{message:'offline'}})},shared);assert.equal(await f.run(`saveRecord({key:today()+':i',aid:'i',date:today(),listId:'l'},'done',{photo:null})`),false);assert.equal(f.run('pendingSave'),true);assert.equal(f.run('Object.keys(synced.records).length'),0);const restored=fixture(undefined,shared);restored.run('restoreJournal()');assert.equal(restored.run('Object.keys(db.records).length'),1);assert.equal(await restored.run('persist()'),true);assert.equal(shared.has('gav-pendente:u'),false)});
test('conflito não sobrescreve a configuração remota',async()=>{let writes=0;const f=fixture({rpc:async()=>{writes++;return {error:{code:'40001',message:'conflict'}}}});f.run(`db.users[0].role='gestor';db.rooms.push({id:'r2',name:'Copa'});loadAll=async()=>{db.rooms=[{id:'remote',name:'Outra edição'}];synced=snapshot();}`);assert.equal(await f.run('persist()'),false);assert.equal(writes,1);assert.equal(f.run('db.rooms[0].id'),'remote');assert.equal(f.run('conflictDraft.rooms[1].name'),'Copa')});
test('paginação traz mais de 1.000 registros mesmo com limite menor por página',async()=>{const rows=Array.from({length:1205},(_,key)=>({key}));const f=fixture({from(){return {select(){return this},order(){return this},async range(start,end){return {data:rows.slice(start,Math.min(end+1,start+100)),error:null}}}}});const got=await f.run(`fetchAll('records')`);assert.equal(got.length,1205);assert.equal(got.at(-1).key,1204)});
test('links públicos antigos são convertidos em caminhos privados',()=>{const f=fixture();assert.equal(f.run(`photoPath(SUPABASE_URL+'/storage/v1/object/public/fotos/2026-10-29/foto.jpg')`),'2026-10-29/foto.jpg');assert.equal(f.run(`photoPath('https://outro.example/imagem.jpg')`),null)});
test('data operacional usa São Paulo mesmo com horário UTC do dia seguinte',()=>{const f=fixture();assert.equal(f.run(`dateInSP(new Date('2026-10-30T01:00:00Z'))`),'2026-10-29')});
test('recarregamento iniciado antes de uma gravação não substitui a edição',async()=>{
 let release;const hold=new Promise(resolve=>release=resolve);
 const sb={from(){return {select(){return this},eq(){return this},async maybeSingle(){await hold;return {data:{data:cfg,version:1}}}}},rpc:async()=>({data:{version:1,records:[]}})};
 const f=fixture(sb);f.c.hold=()=>hold;
 f.run(`fetchAll=async table=>{await hold();return table==='profiles'?db.users:[]}`);
 const read=f.run('loadAll()');f.run(`db.rooms.push({id:'r2',name:'Edição atual'});dataEpoch++`);release();
 assert.equal(await read,false);assert.equal(f.run('db.rooms[1].name'),'Edição atual');
});
test('garçom entra direto na contagem, com os 29 itens, sem histórico',()=>{const f=fixture();f.run(`db.users[0].role='garcom';view.page=startPage()`);assert.equal(f.run('view.page'),'w-home');
 const html=f.run('wHome()');assert.equal((html.match(/data-item=/g)||[]).length,29);assert.match(html,/Faltam 29 itens/);assert.doesNotMatch(f.run('nav()'),/Histórico/);assert.match(f.run('nav()'),/Contagem/)});
test('turno enviado por mim: pedido de correção vai para a gestão aprovar',()=>{const f=fixture();f.run(`db.users[0].role='garcom';counts[countDay()+':DIA']={key:countDay()+':DIA',date:countDay(),shift:'DIA',waiter_id:authId,waiter_name:'BRUNO NASCIMENTO',team:[{id:authId,name:'BRUNO NASCIMENTO'}],items:countItems().map(name=>({name,qty:1})),created_at:new Date().toISOString()};view.shift='DIA'`);
 let html=f.run('wHome()');assert.match(html,/Contagem de saída do dia enviada/);assert.match(html,/Pedir correção/);assert.match(html,/só pode ser pedida hoje/);f.run(`view.editing='DIA'`);html=f.run('wHome()');assert.match(html,/Pedido de correção/);assert.match(html,/Conferir correção/);assert.match(html,/data-mode="fix"/);
 f.run(`view.editing=null;counts[countDay()+':DIA'].correction={items:[],notes:null,waiter_name:'BRUNO',requested_at:new Date().toISOString()}`);html=f.run('wHome()');assert.match(html,/Correção aguardando a gestão/);assert.match(html,/Refazer o pedido/);assert.match(html,/em análise/i);
 f.run(`db.users[0].role='gestor'`);assert.match(f.run('gHome()'),/1 correção de contagem para aprovar/);f.run(`view.cDay=countDay()`);html=f.run('gCounts()');assert.match(html,/fix-ok/);assert.match(html,/fix-no/)});
test('um turno, uma contagem: outro garçom acompanha e pode continuar de onde parou',()=>{const f=fixture();f.run(`db.users[0].role='garcom';liveCounts[countDay()+':NOITE']={key:countDay()+':NOITE',date:countDay(),shift:'NOITE',waiter_id:'outro',waiter_name:'PEDRO ALVES',items:[{name:'AGUA 500ML',qty:4}],team:[{id:'outro',name:'PEDRO ALVES'}],updated_at:new Date().toISOString()};view.shift='NOITE'`);
 let html=f.run('wHome()');assert.match(html,/Pedro está fazendo esta contagem/);assert.match(html,/1 de 29 itens/);assert.match(html,/w-take/);assert.doesNotMatch(html,/count-form/);assert.match(html,/com Pedro/i);
 f.run(`counts[countDay()+':DIA']={key:countDay()+':DIA',date:countDay(),shift:'DIA',waiter_id:'outro',waiter_name:'PEDRO ALVES',items:[],created_at:new Date().toISOString()};view.shift='DIA'`);html=f.run('wHome()');assert.match(html,/já foi feita/);assert.doesNotMatch(html,/w-edit|count-form/);
 f.run(`liveCounts[countDay()+':NOITE'].waiter_id=authId;liveCounts[countDay()+':NOITE'].team.push({id:authId,name:'BRUNO'});view.shift='NOITE'`);html=f.run('wHome()');assert.match(html,/Você continuou a contagem de Pedro/);assert.match(html,/data-mode="new"/);assert.match(html,/value="4"/)});
test('gestão vê entrada e saída de cada turno: uso, reposição e o que não fecha',()=>{const f=fixture();f.run(`db.users[0].role='gestor';var d=today();const mk=(k,ph,q)=>counts[d+':'+k]={key:d+':'+k,date:d,shift:k.split(':')[0],phase:ph,waiter_name:'BRUNO NASCIMENTO',items:[{name:'AGUA 500ML',qty:q[0]},{name:'COCA LATA',qty:q[1]}]};mk('DIA:E','entrada',[230,40]);mk('DIA','saida',[206,30]);mk('NOITE:E','entrada',[250,28]);mk('NOITE','saida',[150,28])`);
 const html=f.run('gCounts()');assert.match(html,/<b>206<\/b>[\s\S]*?<\/button><i class="var use">usou 24<\/i>/);assert.match(html,/<b>250<\/b>[\s\S]*?<\/button><i class="var up">\+44 repôs<\/i>/);assert.match(html,/<b>150<\/b>[\s\S]*?<\/button><i class="var use">usou 100<\/i>/);
 assert.match(html,/Mais usados no dia/);assert.match(html,/Diferenças a conferir/);assert.match(html,/COCA LATA<small>Passagem para noite: diminuiu/);assert.match(html,/▼ 2 sumiu/);
 assert.match(f.run('nav()'),/Salão/);assert.match(html,/Conferências/);assert.equal((f.run(`view.page='g-counts';gCounts()`).match(/area-nav/g)||[]).length,1);assert.match(f.run('gRecords()'),/data-action="g-counts"/);
 const home=f.run('gHome()');assert.match(home,/Mais usado hoje/);assert.match(home,/AGUA 500ML/);assert.match(home,/usou 124/)});
test('cadastro pendente fica fora da equipe e aparece para aprovação',()=>{const f=fixture();f.run(`db.users[0].role='gestor';db.users.push({id:'p',name:'Nova Pessoa',email:'n@x',role:'garcom',active:false,pending:true})`);
 assert.equal(f.run('waiters().length'),0);const html=f.run('gAsgs()');assert.match(html,/Aguardando aprovação/);assert.match(html,/approve-person/);assert.match(f.run('gHome()'),/aguardando aprovação/)});
test('tela de cadastro oferece ASG e garçom, sem gestor',()=>{const f=fixture();const html=f.run('signupPage()');assert.match(html,/value="asg"/);assert.match(html,/value="garcom"/);assert.doesNotMatch(html,/value="gestor"/)});
test('gestão edita os itens da contagem e os garçons passam a ver a nova lista',()=>{const f=fixture();f.run(`db.users[0].role='gestor'`);assert.equal(f.run('countItems().length'),29);assert.match(f.run('gSalon()'),/Itens contados/);
 f.run(`db.countItems=['GELO','PIRES']`);assert.match(f.run('snapshot().cfg'),/"countItems":\["GELO","PIRES"\]/);f.run(`db.users[0].role='garcom'`);const html=f.run('wHome()');assert.equal((html.match(/data-item=/g)||[]).length,2);assert.match(html,/GELO/)});
test('todas as telas do gestor, da ASG e do garçom abrem sem erro',()=>{const f=fixture();f.run(`db.users[0].role='gestor';db.tasks.push({id:'t2',roomId:'r',title:'Balcão',instructions:'',materials:'',repeat:{type:'daily',every:1}})`);
 for(const fn of ['gHome','gLists','gRooms','gRecords','gCounts','gSalon','gAsgs','profile'])assert.ok(f.run(`${fn}()`).length>100,fn);
 f.run(`view.query='balc'`);assert.match(f.run('gRooms()'),/Balcão/);
 f.run(`db.users[0].role='asg'`);for(const fn of ['home','history','profile'])assert.ok(f.run(`${fn}()`).length>50,fn);
 f.run(`db.users[0].role='garcom'`);for(const fn of ['wHome','profile'])assert.ok(f.run(`${fn}()`).length>50,fn)});
test('menu lateral do computador não aparece na barra do celular',()=>{const css=html.match(/\.bottom-nav \.nav-brand,\.bottom-nav \.nav-user\{display:none\}/);assert.ok(css,'regra base')});
test('itens da contagem são agrupados como o garçom percorre o salão',()=>{const f=fixture();assert.equal(f.run(`groupOf('TAÇA DE CERVEJA')`),'Louças e taças');assert.equal(f.run(`groupOf('FILTRO DE PAPEL PARA CAFÉ')`),'Café e açúcar');assert.equal(f.run(`groupOf('SUCO DE LARANJA 1L')`),'Bebidas');assert.equal(f.run(`groupOf('ITEM NOVO')`),'Outros');assert.equal(f.run('groupedItems().reduce((n,g)=>n+g.items.length,0)'),29)});
test('contagem retomada avisa o garçom e protege contra sair sem enviar',()=>{const shared=new Map(),f=fixture(undefined,shared);f.run(`db.users[0].role='garcom';view.shift='DIA';saveCountDraft('DIA',{'AGUA 500ML':5})`);const html=f.run('wHome()');assert.match(html,/Continuando a contagem/);assert.match(html,/data-dirty="1"/);assert.match(html,/1 de 29 itens/)});
test('passo a passo inicial existe para ASG e garçom e pede contagem de verdade',()=>{const f=fixture();assert.equal(f.run('TOURS.asg.length'),5);assert.equal(f.run('TOURS.garcom.length'),6);assert.match(f.run('JSON.stringify(TOURS.garcom)'),/Nada de print/);f.run(`db.users[0].role='garcom'`);assert.match(f.run('profile()'),/tour-start/);f.run(`db.users[0].role='gestor'`);assert.doesNotMatch(f.run('profile()'),/tour-start/)});
test('Bar: quantidade lida do formulário respeita o limite da conferência, inclusive zero',()=>{
 const f=fixture();
 assert.equal(f.run('validQty(0)'),true);
 assert.equal(f.run('validQty(1000000)'),true);
 for(const v of ['','1000001','-1','1.5'])assert.equal(f.run(`validQty(${JSON.stringify(v)})`),false);
 assert.equal(f.run(`JSON.stringify(readCountForm({querySelectorAll:()=>[
  {value:'0',dataset:{item:'a'}},{value:'1000001',dataset:{item:'b'}}]}))`),'{"a":0}');
});
test('Bar: sincronizações do mesmo turno são enviadas na ordem',async()=>{
 const f=fixture();let release;
 f.c.hold=new Promise(r=>{release=r});
 f.run(`var sent=[];syncCountProgress=async(shift,take)=>{sent.push(take);if(!take)await hold;return shift}`);
 const first=f.run("syncProgress('DIA')");
 const next=f.run("syncProgress('DIA',true)");
 assert.equal(f.run('sent.join()'),'false');
 release();
 assert.deepEqual(await Promise.all([first,next]),['DIA','DIA']);
 assert.equal(f.run('sent.join()'),'false,true');
});
test('Bar: trocar para o dia preserva os dois rascunhos se já houver contagem começada',async()=>{
 const f=fixture();f.run(`db.users[0].role='garcom';saveCountDraft('DIA',{copo:25});saveCountDraft('NOITE',{copo:9});`);
 await f.run("admAction('adm-night-to-day',{dataset:{}})");
 assert.equal(f.run("countDraft('DIA').copo"),25);
 assert.equal(f.run("countDraft('NOITE').copo"),9);
 assert.match(f.run('notices.at(-1)'),/O dia já tem um rascunho/);
});
test('garçom é lembrado de contar olhando e a gestão vê contagem copiada',()=>{const f=fixture();f.run(`db.users[0].role='garcom';view.shift='DIA'`);assert.match(f.run('wHome()'),/Conte olhando cada item/);
 f.run(`db.users[0].role='gestor';var d=today(),y=addDays(d,-1),it=countItems().map(name=>({name,qty:3}));counts[y+':NOITE']={key:y+':NOITE',date:y,shift:'NOITE',waiter_name:'A',items:it};counts[d+':DIA']={key:d+':DIA',date:d,shift:'DIA',waiter_name:'B',items:it};view.cDay=d`);
 assert.match(f.run('gCounts()'),/29 de 29 números iguais aos da contagem anterior/)});
test('banco antigo sem a versão nova da função: a contagem é enviada mesmo sem observação',async()=>{const calls=[];const sb={rpc:async(n,a)=>{calls.push(Object.keys(a).length);if('p_notes' in a)return {error:{code:'PGRST202',message:'Could not find the function public.gav_save_count(p_items, p_notes, p_shift)'}};return {data:{key:'k:NOITE',date:'k',shift:'NOITE',items:[],waiter_name:'M'}}}};
 const f=fixture(sb);f.run(`db.users[0].role='garcom';window.scrollTo=()=>{}`);await f.run(`sendCount('NOITE',Object.fromEntries(countItems().map(n=>[n,1])),'')`);assert.deepEqual(calls,[3,2]);assert.equal(f.run(`counts['k:NOITE'].shift`),'NOITE');assert.doesNotMatch(f.run('notices.join()'),/Falta atualizar/)});
test('itens da contagem aparecem por tipo para a gestão e o tipo escolhido vale para o garçom',()=>{const f=fixture();f.run(`db.users[0].role='gestor'`);const html=f.run('gSalon()');for(const g of ['Bebidas','Café e açúcar','Petiscos','Louças e taças','Descartáveis'])assert.match(html,new RegExp(`ci-group-head">[^]*?${g}`));
 f.run(`db.countItems=['GELO','PIRES'];db.countGroups={GELO:'Bebidas'}`);assert.equal(f.run(`groupOf('GELO')`),'Bebidas');assert.match(f.run('snapshot().cfg'),/"countGroups":\{"GELO":"Bebidas"\}/);f.run(`db.users[0].role='garcom'`);assert.match(f.run('wHome()'),/Bebidas[^]*GELO[^]*Louças e taças[^]*PIRES/)});
test('administrativo: cada perfil vê só a própria parte e todas as telas abrem',()=>{const f=fixture();
 f.run(`db.users.push({id:'p2',name:'Pedro Analista',email:'p@x',role:'analista',active:true});var mk=(kind,data,id)=>({id:id||crypto.randomUUID(),kind,data,created_by:'u',created_by_name:'Pessoa',created_at:new Date().toISOString(),updated_at:new Date().toISOString()});
  adm=[mk('tarefa',{title:'Checklist da sala',assignees:['u'],repeat:{type:'daily',every:1},start:addDays(today(),-3)},'t1'),mk('chamado',{number:'12660',openedAt:today(),description:'Fechadura',status:'aberto'}),mk('parceiro',{name:'Parceiro X',type:'parceiro',active:true},'pa'),mk('nota',{partner:'pa',month:today().slice(0,7),steps:{recebida:{date:today(),by:'Pessoa'}}}),mk('pedido',{month:today().slice(0,7),status:'nao_conforme',issues:'Faltou copo',comments:[]},'pe'),mk('caixa',{name:'Caixa SPIF',teams:[{id:'a',name:'Captação A',amount:1000},{id:'b',name:'Captação B',amount:1000}]},'cx'),mk('pagamento',{caixa:'cx',team:'a',month:today().slice(0,7),date:today(),recipient:'Ana',value:250.5,action:'Ação X',status:'pago'})];adm[0].created_at=addDays(today(),-5)+'T12:00:00Z'`);
 f.run(`db.users[0].role='contratos';view.page=startPage()`);assert.equal(f.run('view.page'),'o-tasks');assert.equal(f.run('Object.keys(officePages()).join()'),'o-tasks,o-contracts,o-tickets,o-stock-out,o-stock-hist');let html=f.run('oTasks()');assert.match(html,/Checklist da sala/);assert.match(html,/Atrasadas/);assert.match(f.run('officeNav()'),/Chamados/);assert.doesNotMatch(f.run('officeNav()'),/Caixas/);
 f.run(`db.users[0].role='analista'`);assert.equal(f.run('Object.keys(officePages()).join()'),'o-tasks,o-notes,o-partners,o-orders,o-order,o-cash,o-stock-out,o-stock-hist');assert.doesNotMatch(f.run('officeNav()'),/Chamados/);
 html=f.run(`view.cash='cx';oCash()`);assert.match(html,/R\$\s?1\.749,50/);assert.match(html,/Captação A/);assert.match(f.run('oNotes()'),/Parceiro X/);assert.match(f.run('oOrders()'),/Com pendência/);f.run(`view.order='pe'`);assert.match(f.run('oOrder()'),/Faltou copo/);
 f.run(`db.users[0].role='gestor'`);for(const k of f.run('Object.keys(OFFICE_PAGES)'))assert.ok(f.run(`OFFICE_PAGES['${k}']()`).length>50,k);assert.match(f.run('oHub()'),/hub-list/);assert.match(f.run('sideNav()'),/Administrativo/);
 assert.equal(f.run('extenso(1250.5)'),'mil, duzentos e cinquenta reais e cinquenta centavos');assert.equal(f.run('extenso(1000)'),'mil reais');assert.equal(f.run('extenso(21.01)'),'vinte e um reais e um centavo');assert.equal(f.run(`parseMoney('1.250,50')`),1250.5);assert.equal(f.run(`parseMoney('300')`),300);assert.equal(f.run(`parseMoney('1.500')`),1500,'ponto de milhar');assert.equal(f.run(`parseMoney('R$ 2.000,00')`),2000);assert.equal(f.run(`parseMoney('12.5')`),12.5);assert.equal(f.run(`moneyText(1500)`).replace(/\s/g,' '),'1.500,00')});
test('auditoria de contratos: cor do contrato é a do pior item (quem lançou também pode auditar)',()=>{const f=fixture();f.run(`db.users[0].role='contratos';var m=today().slice(0,7);adm=[
 {id:'c1',kind:'contrato',data:{cliente:'CLIENTE UM',dataVenda:today(),turno:'DIURNO',cotas:2,lancamento:{name:'PESSOA',id:'u'}},created_at:'1'},
 {id:'c2',kind:'contrato',data:{cliente:'CLIENTE DOIS',dataVenda:today(),turno:'NOTURNO',cotas:1,lancamento:{name:'OUTRA'},audit:{date:today(),by:'PESSOA'},checks:{erro:{level:'ok'},boletos:{level:'na'},uau:{level:'medio',note:'Valor da parcela errado'},crm:{level:'ok'},flow:{level:'ok',value:'SIM'}}},created_at:'2'},
 {id:'c3',kind:'contrato',data:{cliente:'CLIENTE TRES',dataVenda:today(),turno:'NOTURNO',cotas:3,lancamento:{name:'OUTRA'},audit:{date:today(),by:'PESSOA'},checks:{erro:{level:'grave',note:'Cliente saiu sem assinar'},uau:{level:'medio',note:'x'}}},created_at:'3'}]`);
 assert.equal(f.run(`adm.map(contractLevel).join()`),'pendente,medio,grave');const html=f.run('oContracts()');assert.match(html,/ck-medio">Valor da parcela errado/);assert.match(html,/ck-grave">Cliente saiu sem assinar/);assert.match(html,/6 cotas no mês · 2 de 3 auditados/);
 assert.match(html,/class="contract-audit-status"><b class="ok-text">SIM<\/b><small>PESSOA<\/small>/);
 assert.match(html,/Auditoria por PESSOA/);
 f.run(`view.contractFilter='grave'`);assert.doesNotMatch(f.run('oContracts()'),/CLIENTE DOIS/);
 f.run(`openModal=h=>globalThis.auditDetail=h;contractView(adm[1])`);
 assert.match(f.run('auditDetail'),/<dt>Responsável pela auditoria<\/dt><dd>PESSOA<\/dd>/);
 f.run(`contractView(adm[0])`);assert.doesNotMatch(f.run('auditDetail'),/Responsável pela auditoria/);
 assert.equal(f.run('contractAuditor({byId:authId})'),f.run('me().name'));
 assert.equal(f.run('contractAuditor({})'),'Responsável não registrado');
});
test('tarefa criada à noite (já é outro dia em UTC) aparece no cronograma de hoje',()=>{const f=fixture();f.run(`db.users[0].role='analista';adm=[{id:'t',kind:'tarefa',data:{title:'Checklist',assignees:['u'],repeat:{type:'daily',every:1},start:today()},created_at:new Date(today()+'T22:30:00-03:00').toISOString()}]`);
 assert.equal(f.run('tasksOn(today(),"u").length'),1);assert.match(f.run('oTasks()'),/Checklist/)});
test('tarefa pontual fica na lista até alguém concluir; prazo vencido aparece como atraso',()=>{const f=fixture();f.run(`db.users[0].role='analista';var ca=addDays(today(),-3)+'T12:00:00Z';adm=[{id:'p1',kind:'tarefa',data:{title:'Rasgar caixas',mode:'pontual',due:addDays(today(),-1),assignees:['u']},created_at:ca},{id:'p2',kind:'tarefa',data:{title:'Organizar arquivo',mode:'pontual',assignees:['u']},created_at:ca}]`);
 assert.equal(f.run('tasksOn(today(),"u").length'),2);assert.equal(f.run('tasksOn(addDays(today(),1),"u").length'),0);assert.equal(f.run('lateTasks("u").length'),0);assert.equal(f.run('pontualLate("u").length'),1);assert.match(f.run('oTasks()'),/prazo vencido/);
 f.run(`adm.push({id:'d',kind:'tarefa_feita',data:{task:'p2',date:addDays(today(),-1)},created_at:ca})`);assert.equal(f.run('tasksOn(today(),"u").map(t=>t.id).join()'),'p1','concluída em outro dia sai da lista')});
test('notas: o que falta cobrar inclui voucher não entregue',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'a',kind:'parceiro',data:{name:'Sabor',type:'parceiro'}},{id:'b',kind:'parceiro',data:{name:'Limpa',type:'parceiro'}},{id:'c',kind:'parceiro',data:{name:'Ok',type:'parceiro'}},
 {id:'n1',kind:'nota',data:{partner:'b',month:m,steps:{recebida:{date:today()},vouchers:{missing:true,reason:'manda em dezembro'}}}},{id:'n2',kind:'nota',data:{partner:'c',month:m,steps:{recebida:{date:today()},vouchers:{date:today()}}}}]`);
 const t=f.run(`chargeText('parceiro',today().slice(0,7))`);assert.match(t,/Sabor: falta nota fiscal e voucher/);assert.match(t,/Limpa: falta voucher \(não entregou: manda em dezembro\)/);assert.doesNotMatch(t,/• Ok/);assert.match(f.run('oNotes()'),/Voucher não entregue/);assert.match(f.run('oNotes()'),/Pendentes com problema/)});
test('gestão vê painel de contratos e aviso de erros novos até abrir',()=>{const f=fixture();f.run(`db.users[0].role='gestor';var now=new Date().toISOString();adm=[{id:'c',kind:'contrato',data:{cliente:'X',dataVenda:today(),cotas:1,lancamento:{name:'ANA'},audit:{date:today(),by:'IRIS'},checks:{erro:{level:'grave',note:'Sem assinatura'}}},updated_at:now}]`);
 assert.equal(f.run('newContractErrors().length'),1);assert.match(f.run('gHome()'),/1 erro novo de contrato/);const html=f.run(`view.contractMonth=today().slice(0,7);oContracts()`);assert.match(html,/Onde estão os erros/);assert.match(html,/Sem assinatura/);
 f.run(`localStorage.setItem(seenKey(),new Date(Date.now()+1000).toISOString())`);assert.equal(f.run('newContractErrors().length'),0)});
test('gestão libera funções extras por pessoa e cada um cria tarefa para si',()=>{const f=fixture();f.run(`db.users[0].role='contratos'`);assert.equal(f.run('Object.keys(officePages()).join()'),'o-tasks,o-contracts,o-tickets,o-stock-out,o-stock-hist');
 f.run(`db.users[0].adm_modules=['contratos','chamados','notas']`);assert.equal(f.run('Object.keys(officePages()).join()'),'o-tasks,o-contracts,o-tickets,o-notes,o-partners,o-stock-out,o-stock-hist');assert.match(f.run('officeNav()'),/Notas/);
 assert.match(f.run('officeModulesField(db.users[0],"contratos")'),/value="notas" checked/);assert.match(f.run('oTasks()'),/Criar tarefa/);var html='';f.run(`openModal=x=>{globalThis.__m=x};admTaskDialog()`);assert.match(f.run('__m'),/name="assignees" value="u" checked/)});
test('parceiro que sai da lista some dos meses seguintes, mas o histórico fica',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'a',kind:'parceiro',data:{name:'Velho',type:'parceiro',since:shiftMonth(m,-3),inactiveFrom:m}},{id:'n',kind:'nota',data:{partner:'a',month:shiftMonth(m,-1),steps:{recebida:{date:addDays(today(),-30)}}}},{id:'b',kind:'parceiro',data:{name:'Novo',type:'parceiro',since:m}}]`);
 assert.equal(f.run(`partnersIn('parceiro',today().slice(0,7)).map(p=>p.data.name).join()`),'Novo');assert.equal(f.run(`partnersIn('parceiro',shiftMonth(today().slice(0,7),-1)).map(p=>p.data.name).join()`),'Velho');assert.equal(f.run(`pendingPartners().map(p=>p.data.name).join()`),'Novo');
 f.run(`adm.push({id:'n2',kind:'nota',data:{partner:'b',month:today().slice(0,7),steps:{recebida:{none:true}}}})`);assert.equal(f.run('pendingPartners().length'),0,'sem nota no mês sai dos pendentes')});
test('chamado novo avisa a gestão; pedido resolvido aparece como resolvido e entra no resumo do mês',()=>{const f=fixture();f.run(`db.users[0].role='gestor';adm=[{id:'t',kind:'chamado',data:{number:'12660',description:'Fechadura',status:'aberto',openedAt:today()},created_at:new Date().toISOString()},{id:'o',kind:'pedido',data:{month:today().slice(0,7),arrivedAt:today(),status:'nao_conforme',issues:'Faltou copo',resolved:true,resolvedBy:'Ana',resolvedAt:today(),comments:[]}}]`);
 assert.match(f.run('gHome()'),/1 chamado novo/);f.run('markTicketsSeen()');assert.doesNotMatch(f.run('gHome()'),/chamado novo/);
 const o=f.run(`view.order='o';oOrder()`);assert.match(o,/Pendência resolvida/);assert.doesNotMatch(o,/Pendência em aberto/);assert.match(f.run('oOrders()'),/1 resolvidos · 0 em aberto/)});
test('voucher abre pelo armazenamento privado, tem link se a nova aba for bloqueada e baixa com o nome do arquivo',async()=>{
 const paths=[],urls=[];
 let missing=false,clicked;
 const f=fixture({storage:{from(bucket){assert.equal(bucket,'vouchers');return {async download(path){
  paths.push(path);
  return missing?{error:{statusCode:'404'}}:{data:new Blob(['arquivo'],{type:'application/octet-stream'})};
 }}}}});
 f.c.fileUrl=blob=>{assert.equal(blob.type,'application/pdf');const url=URL.createObjectURL(blob);urls.push(url);return url};
 f.c.onDownload=name=>{clicked=name};
 f.run(`URL={createObjectURL:fileUrl};var voucher={path:'parceiro/2026-12/x.pdf',name:'Baixa de dezembro.pdf'},
  ready={hidden:true,focus(){}},button={dataset:voucher,closest:()=>({querySelector:()=>ready})},
  tab={closed:false,location:{replace(url){tab.url=url}},close(){tab.closed=true}};
  window.open=()=>tab;document.createElement=()=>({click(){onDownload(this.download)},remove(){}})`);
 try{
  assert.match(f.run('vfileHtml(voucher)'),/data-action="adm-vfile-download"/);
  await f.run("admAction('adm-vfile-open',button)");
  assert.match(f.run('tab.url'),/^blob:/);
  assert.equal(f.run('tab.opener'),null);
  f.run('window.open=()=>null');
  await f.run("admAction('adm-vfile-open',button)");
  assert.equal(f.run('ready.hidden'),false);
  assert.match(f.run('ready.href'),/^blob:/);
  await f.run("admAction('adm-vfile-download',button)");
  assert.equal(clicked,'Baixa de dezembro.pdf');
  missing=true;
  f.run('window.open=()=>tab');
  await f.run("admAction('adm-vfile-open',button)");
  assert.match(f.run('notices.at(-1)'),/Anexo indisponível/);
  assert.equal(f.run('tab.closed'),true);
  assert.equal(f.run('button.disabled'),false);
  assert.deepEqual(paths,Array(4).fill('parceiro/2026-12/x.pdf'));
 }finally{for(const url of urls)URL.revokeObjectURL(url)}
});
test('voucher anterior só é apagado depois que a nova versão da nota for salva',async()=>{
 const f=fixture();
 f.run(`var d=today(),removed=[],saveOK=false,msg='';
  adm=[{id:'n',kind:'nota',data:{steps:{vouchers:{date:d,file:{path:'antigo.pdf'}}}}}];
  admSave=async()=>saveOK;dropAdmFile=(b,p)=>removed.push(p);
  var form={dataset:{kind:'nota',id:'n',partner:'p',month:d.slice(0,7),type:'parceiro'},querySelector:()=>null};
  var fields={get:k=>({vouchers:d,voucherFile:JSON.stringify({path:'novo.pdf'})}[k])};
  var submitNote=()=>admSubmit(form,fields,m=>{msg=m})`);
 await f.run("form.dataset.voucherUploading='1';submitNote()");
 assert.match(f.run('msg'),/Aguarde o envio/);
 await f.run('delete form.dataset.voucherUploading;submitNote()');
 assert.equal(f.run('removed.length'),0);
 await f.run('saveOK=true;submitNote()');
 assert.equal(f.run('removed.join()'),'antigo.pdf');
});
test('cronograma: dias do mês salvam uma atividade e só aparecem nas datas escolhidas',async()=>{
 const f=fixture();
 f.run(`db.users[0].role='analista';var month=shiftMonth(today().slice(0,7),1),days=[month+'-03',month+'-16'],saved=null,msg='';
  admSave=async(kind,data)=>{saved={id:'nova',kind,data,created_at:new Date().toISOString()};adm=[saved];return saved};
  var form={dataset:{kind:'tarefa'},querySelector:()=>null}, fields={get:k=>({tmode:'dates',taskMonth:month,title:'Revisar vouchers'}[k]),getAll:k=>k==='assignees'?['u']:[]};
  var submitTask=()=>admSubmit(form,fields,m=>{msg=m})`);
 await f.run('submitTask()');assert.match(f.run('msg'),/Marque pelo menos um dia/);
 await f.run("fields.getAll=k=>k==='assignees'?['u']:[days[1],days[0],days[0],'2024-02-29'];submitTask()");
 assert.equal(f.run("saved.data.repeat.dates.join()"),f.run('days.join()'));
 assert.equal(f.run("tasksOn(days[0],'u').length"),1);
 assert.equal(f.run("tasksOn(addDays(days[0],1),'u').length"),0);
 assert.equal(f.run("tasksOn(days[1],'u').length"),1);
 assert.equal(f.run("tasksOn(shiftMonth(month,1)+'-03','u').length"),0);
 assert.equal(f.run("taskMonthDays('2028-02').at(-1)"),'2028-02-29');
 f.run("openModal=h=>globalThis.taskHtml=h;admTaskDialog(saved)");
 assert.match(f.run('taskHtml'),/name="tmode" value="dates" checked/);
 assert.match(f.run('taskHtml'),/name="taskDates" value="[^"]+-03" aria-label="[^"]+" checked/);
});
test('nota com problema fica pendente até resolver; painel sem a parte de pagas',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'a',kind:'parceiro',data:{name:'Sabor',type:'parceiro'}},{id:'n',kind:'nota',data:{partner:'a',month:m,problem:{text:'Valor errado',by:'Ana'},steps:{recebida:{date:today()},vouchers:{date:today()}}}}]`);
 assert.equal(f.run('pendingPartners().length'),1);const h=f.run('oNotes()');assert.match(h,/Nota com problema/);assert.match(h,/Valor errado/);assert.doesNotMatch(h,/Pagas/);assert.match(f.run(`chargeText('parceiro',today().slice(0,7))`),/correção da nota \(Valor errado\)/);
 f.run(`adm[1].data.problem.resolved=true`);assert.equal(f.run('pendingPartners().length'),0)});
test('cadastro pelo site aceita assistente de contratos e analista',async()=>{const calls=[];const sb={rpc:async(n,a)=>{calls.push([n,a]);return {data:null,error:null}},auth:{signUp:async()=>({data:{user:{id:'x',identities:[{}]},session:{user:{id:'x'}}},error:null}),signOut:async()=>({})}};const f=fixture(sb);
 const html=f.run('signupPage()');for(const r of ['asg','garcom','contratos','analista'])assert.match(html,new RegExp(`value="${r}"`));assert.match(f.run(`view.signupDone=true;view.signupRole='analista';view.signupName='Pedro Alves';signupPage()`),/Tudo certo, Pedro![^]*Analista administrativo/);
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');assert.match(src,/\['asg','garcom',\.\.\.OFFICE_ROLES\]\.includes\(role\)\)\{err\('Escolha a sua função/)});
test('gestão vê o cronograma de todos com atrasadas por pessoa; pedido curto com etapas depois',()=>{const f=fixture();f.run(`db.users[0].role='gestor';db.users.push({id:'a1',name:'Ana Analista',role:'analista',active:true},{id:'c1',name:'Cris Contratos',role:'contratos',active:true});var ca=addDays(today(),-5)+'T12:00:00Z';
 adm=[{id:'t1',kind:'tarefa',data:{title:'Checklist',assignees:['a1'],repeat:{type:'daily',every:1},start:addDays(today(),-5)},created_at:ca},{id:'t2',kind:'tarefa',data:{title:'Rasgar caixas',mode:'pontual',due:addDays(today(),-1),assignees:['c1']},created_at:ca},{id:'o',kind:'pedido',data:{month:today().slice(0,7),supplier:'Distribuidora X',arrivedAt:today(),invoiceAt:today(),invoiceWith:'sim',status:'conforme',comments:[]}}]`);
 const h=f.run('oTasks()');assert.match(h,/Ana[^]*5 atrasadas/);assert.match(h,/Cris[^]*1 atrasada/);f.run(`view.taskPerson='c1'`);const h2=f.run('oTasks()');assert.doesNotMatch(h2.slice(0,h2.indexOf('Tarefas cadastradas')),/Checklist/);assert.match(h2,/Rasgar caixas/);
 const o=f.run(`view.order='o';oOrder()`);assert.match(o,/Distribuidora X/);assert.match(o,/Lançado no Zeev[^]*Registrar/);assert.doesNotMatch(o,/Pagamento programado no Zeev/,'pagamento faz parte da etapa do Zeev');f.run(`openModal=x=>{globalThis.__m=x};orderStepDialog(admOf('pedido')[0],'zeevAt')`);assert.match(f.run('__m'),/Pagamento programado para/);f.run(`openModal=x=>{globalThis.__m=x};orderDialog()`);const dlg=f.run('__m');assert.match(dlg,/Fornecedor/);assert.match(dlg,/nota fiscal chegou junto/);assert.doesNotMatch(dlg,/zeevAt/)});
test('recibo sem dados padrão: campos vazios saem como linha para preencher',()=>{const f=fixture();f.run(`db.users[0].role='gestor';adm=[{id:'c',kind:'caixa',data:{name:'Caixa',teams:[{id:'t',name:'Geral',amount:100}]}},{id:'p',kind:'pagamento',data:{caixa:'c',team:'t',month:today().slice(0,7),date:today(),recipient:'Ana',value:50,action:'x'}}];location={href:'http://x/'}`);
 const h=f.run(`receiptHtml(adm[1])`);assert.doesNotMatch(h,/GAV RESORTS|Tibau/);assert.match(h,/Recebi\(emos\) de <b>_{10,}/);
 f.run(`adm[0].data.payer='EMPRESA X';adm[0].data.payerDoc='11.111.111/0001-11';adm[0].data.city='Natal'`);const h2=f.run(`receiptHtml(adm[1])`);assert.match(h2,/EMPRESA X/);assert.match(h2,/Natal,/)});
test('pagamento: lançado e pago são marcações independentes; gestão é avisada do que falta pagar',()=>{const f=fixture();f.run(`db.users[0].role='analista';adm=[{id:'cx',kind:'caixa',data:{name:'Caixa',teams:[{id:'t',name:'Geral',amount:500}]}},{id:'p',kind:'pagamento',data:{caixa:'cx',team:'t',month:today().slice(0,7),date:today(),recipient:'Ana',value:50,action:'x'}},{id:'old',kind:'pagamento',data:{caixa:'cx',team:'t',month:today().slice(0,7),date:today(),recipient:'Legado',value:10,action:'y',status:'lancado'}}];view.cash='cx'`);
 let h=f.run('oCash()');assert.match(h,/Não lançado/);assert.match(h,/Aguardando pagamento/);assert.match(h,/Marcar como lançado/);assert.match(h,/Marcar como pago/,'quem tem o caixa confirma o pagamento');assert.doesNotMatch(h,/comprovante/i);
 assert.equal(f.run(`!!payLaunched(adm[2])+','+!!payPaid(adm[2])`),'true,false','registro antigo continua valendo');
 f.run(`openModal=x=>{globalThis.__m=x};payDialog()`);let d=f.run('__m');assert.match(d,/name="launched"/);assert.match(d,/name="paid"/);assert.match(d,/Nota ou recibo[\s\S]*name="docUpload"/,'pede a nota ou o recibo');
 f.run(`db.users[0].role='gestor'`);h=f.run('oCash()');assert.match(h,/Marcar como pago/);f.run('payDialog()');assert.match(f.run('__m'),/name="paid"/);assert.match(f.run('gHome()'),/2 pagamentos aguardando a sua transferência/);assert.doesNotMatch(f.run('gHome()'),/sem nota ou recibo/,'sem aviso de anexo no início');
 assert.match(f.run('oCash()'),/Anexar nota ou recibo/);
 });
test('caixa: filtro por equipe, menu Mais e relatório da equipe',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'cx',kind:'caixa',data:{name:'Caixa SPIFF',teams:[{id:'a',name:'Captação A',amount:1000},{id:'b',name:'Consultoria A',amount:1000}]}},{id:'p1',kind:'pagamento',data:{caixa:'cx',team:'a',month:m,date:today(),recipient:'Maria',value:100,action:'x',status:'pago'},created_by_name:'Ana'},{id:'p2',kind:'pagamento',data:{caixa:'cx',team:'b',month:m,date:today(),recipient:'João',value:200,action:'y',status:'pendente'},created_by_name:'Ana'}];view.cash='cx'`);
 let h=f.run('oCash()');assert.match(h,/Maria/);assert.match(h,/João/);assert.match(h,/<summary>Mais<\/summary>/);f.run(`view.cashTeam='a'`);h=f.run('oCash()');assert.match(h,/Maria/);assert.doesNotMatch(h,/João/);
 f.run(`var __w='';window.open=()=>({document:{write:x=>{__w+=x},close(){}}});printCashReport()`);const r=f.run('__w');assert.match(r,/Prestação de contas · Caixa SPIFF · Captação A/);assert.match(r,/Maria/);assert.doesNotMatch(r,/João/);assert.match(r,/data:image\/jpeg;base64/)});
test('contrato: lançamento e aprovador escolhidos na lista do administrativo; lançamento vem com quem está lançando',()=>{const f=fixture();f.run(`db.users[0].role='contratos';db.users.push({id:'g',name:'Carlos Santos',role:'gestor',active:true},{id:'a',name:'Ana Analista',role:'analista',active:true},{id:'w',name:'Bruno',role:'garcom',active:true});openModal=x=>{globalThis.__m=x};contractDialog()`);
 const d=f.run('__m');assert.match(d,/<select name="lancamento"[^]*<option value="u" selected>Pessoa/);assert.match(d,/Carlos Santos · gestor/);assert.match(d,/Ana Analista · analista administrativo/);assert.doesNotMatch(d,/Bruno/);
 f.run(`contractDialog({id:'c',data:{cliente:'X',lancamento:{name:'ITAMARA'},aprovador:'IRIS'}})`);assert.match(f.run('__m'),/ITAMARA \(registro antigo\)/)});
test('funções do administrativo não substituem as da limpeza (editar tarefa do cômodo e linha da ASG)',()=>{const f=fixture();f.run(`db.users[0].role='gestor';openModal=x=>{globalThis.__m=x};taskDialog(db.tasks[0])`);assert.match(f.run('__m'),/id="task-form"/);assert.match(f.run('__m'),/value="Lavar"/);
 f.run(`db.users[0].role='asg'`);assert.equal(f.run('typeof taskRow'),'function');assert.doesNotMatch(f.run('String(taskRow)'),/adm-done/)});
test('admin.js não redefine funções de index.html ou reliability.js', () => {
 const names=src=>new Set([...src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(m=>m[1]));
 const base=new Set([...names(main),...names(reliable)]),own=[...names(adminJs)].filter(n=>base.has(n));assert.deepEqual(own,[])});
test('itens zerados na conferência aparecem só como aviso do Salão',()=>{const f=fixture();f.run(`db.users[0].role='gestor';var d=today();counts[d+':DIA']={key:d+':DIA',date:d,shift:'DIA',waiter_name:'BRUNO',items:countItems().map((name,i)=>({name,qty:i<2?0:5}))}`);
 const z=f.run('zeroItems().items.join()');assert.equal(z.split(',').length,2);assert.match(f.run('gHome()'),/2 itens zerados no freezer e nos armários/);assert.match(f.run(`view.page='g-counts';gCounts()`),/Zerados no freezer e nos armários/);assert.match(f.run('zeroText(zeroItems())'),/Itens zerados no freezer e nos armários/)});
test('cômodo: ícone escolhido pela gestão, ou automático pelo nome',()=>{const f=fixture();f.run(`db.users[0].role='gestor';openModal=x=>{globalThis.__m=x};roomDialog(db.rooms[0])`);const d=f.run('__m');assert.match(d,/name="icon" value="kids"/);assert.match(d,/value="Salão"/);
 assert.equal(f.run(`localIcon('Salão')`),'bucket');f.run(`db.rooms[0].icon='kids'`);assert.equal(f.run(`localIcon('Salão')`),'kids')});
test('lista assumida por duas ASGs é conjunta: o que uma conclui aparece concluído para a outra, com o nome',()=>{const f=fixture();f.run(`db.users[0].role='asg';db.users.push({id:'m',name:'Maria',role:'asg',active:true});db.lists[0].asgIds=['u','m'];db.lists[0].items=[{id:'i1',taskId:'t',active:true,start:addDays(today(),-1),repeat:{type:'daily',every:1}}];db.picks[today()+':u']={lists:['l']};db.picks[today()+':m']={lists:['l']};
 db.records[today()+':i1']={status:'done',aid:'i1',date:today(),by:'m',byName:'Maria',asgId:'m',at:new Date().toISOString()}`);
 const ts=f.run('JSON.stringify(getTasks().map(t=>[t.key,rec(t).status]))');assert.match(ts,/"done"/);assert.match(f.run('home()'),/Lista em conjunto com Maria/);assert.match(f.run('taskRow(getTasks()[0])'),/Concluída por Maria/)});
test('contrato com turno de volta e painel da gestão separado por diurno e noturno',()=>{const f=fixture();f.run(`db.users[0].role='gestor';openModal=x=>{globalThis.__m=x};contractDialog()`);assert.match(f.run('__m'),/name="turno" value="DIURNO"/);
 f.run(`adm=[{id:'a',kind:'contrato',data:{cliente:'A',dataVenda:today(),turno:'DIURNO',cotas:2,lancamento:{name:'X'},audit:{date:today(),by:'Y'},checks:{erro:{level:'grave',note:'n'}}},updated_at:'1'},{id:'b',kind:'contrato',data:{cliente:'B',dataVenda:today(),turno:'NOTURNO',cotas:3,lancamento:{name:'X'}},updated_at:'1'}];view.contractMonth=today().slice(0,7)`);
 const h=f.run('oContracts()');assert.match(h,/Diurno<\/strong>[^]*Cotas lançadas<\/small><b>2<\/b>[^]*1<\/span>|Diurno<\/strong>[^]*<b>2<\/b>/);assert.match(h,/Noturno<\/strong>[^]*<b>3<\/b>/);assert.match(h,/Erros em: Erro \(1\)/)});
test('salvar junta comentários de quem editou ao mesmo tempo; títulos de janelas são protegidos',async()=>{const server={id:'o',kind:'pedido',data:{comments:[{at:'2026-11-01T10:00:00Z',by:'Ana',text:'primeiro'},{at:'2026-11-01T10:05:00Z',by:'Cris',text:'da Cris'}]}};let saved=null;
 const q={select(){return q},eq(){return q},update(o){saved=o.data;return q},maybeSingle:async()=>saved?{data:{...server,data:saved},error:null}:{data:server,error:null}};const sb={rpc:async()=>({data:{version:1,records:[]}}),from:()=>q};const f=fixture(sb);
 await f.run(`admSave('pedido',{comments:[{at:'2026-11-01T10:00:00Z',by:'Ana',text:'primeiro'},{at:'2026-11-01T10:06:00Z',by:'Ana',text:'da Ana'}]},'o')`);assert.equal(saved.comments.map(c=>c.text).join('|'),'primeiro|da Cris|da Ana');
 f.run(`openModal=x=>{globalThis.__m=x};confirmDialog('Excluir <img src=x onerror=alert(1)>?','b','ok',()=>{})`);assert.doesNotMatch(f.run('__m'),/<img/)});
test('planilhas exportadas: texto digitado não vira fórmula no Excel',()=>{const f=fixture();
 assert.equal(f.run(`csvCell('=HYPERLINK("http://x","clique")')`),`"'=HYPERLINK(""http://x"",""clique"")"`);
 for(const v of ['+1+cmd','-2+3','@SUM(A1)'])assert.ok(f.run(`csvCell(${JSON.stringify(v)})`).startsWith(`"'`),v);
 assert.equal(f.run(`csvCell('-10,50')`),'"-10,50"','número negativo continua número');assert.equal(f.run(`csvCell(12)`),'"12"');assert.equal(f.run(`csvCell(null)`),'""')});
test('parceiro dos dois tipos: aparece em parceiros e em alimentação PJ, com nota própria em cada um',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'a',kind:'parceiro',data:{name:'Fases',type:'parceiro',types:['parceiro','alimentacao'],since:'2020-01'}},{id:'b',kind:'parceiro',data:{name:'Velho',type:'alimentacao',since:'2020-01'}},{id:'n',kind:'nota',data:{partner:'a',month:m,type:'parceiro',steps:{recebida:{date:today()}}}}]`);
 assert.deepEqual(JSON.parse(f.run(`JSON.stringify([partnersOf('parceiro').map(p=>p.id),partnersOf('alimentacao').map(p=>p.id)])`)),[['a'],['a','b']]);
 assert.equal(f.run(`notePending(noteOf('a',m,'parceiro'))`),false,'nota de parceiro recebida');assert.equal(f.run(`notePending(noteOf('a',m,'alimentacao'))`),true,'a de alimentação continua pendente');
 assert.equal(f.run(`noteCharges('alimentacao',m).length`),2);assert.equal(f.run(`noteCharges('parceiro',m).filter(x=>x.miss.includes('nota fiscal')).length`),0)});
test('CPF e CNPJ ganham pontos, barra e traço automaticamente',()=>{const f=fixture();const m=v=>f.run(`docMask(${JSON.stringify(v)})`);
 assert.equal(m('12345678901'),'123.456.789-01');assert.equal(m('40831644001703'),'40.831.644/0017-03');assert.equal(m('123.456.789-01'),'123.456.789-01');
 assert.equal(m('1234'),'123.4');assert.equal(m('1234567'),'123.456.7');assert.equal(m('123456789'),'123.456.789');assert.equal(m('1234567890'),'123.456.789-0');
 assert.equal(m('123456789012'),'12.345.678/9012');assert.equal(m('1234567890123'),'12.345.678/9012-3');assert.equal(m(''),'');assert.equal(m('isento'),'isento')});
test('parceiro marcado "sem nota este mês" sai da cobrança (nota e voucher)',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'a',kind:'parceiro',data:{name:'Fases',type:'parceiro',since:'2020-01'}},{id:'n',kind:'nota',data:{partner:'a',month:m,type:'parceiro',steps:{recebida:{none:true}}}}]`);
 assert.equal(f.run(`noteCharges('parceiro',m).length`),0);assert.equal(f.run('pendingPartners().length'),0);assert.doesNotMatch(f.run('oNotes()'),/Pendentes em/)});
test('tarefa pontual concluída sai de "Todas as tarefas"; continua no dia em que foi feita',()=>{const f=fixture();f.run(`var d=today();adm=[{id:'t1',kind:'tarefa',data:{title:'ENVIAR RELATORIO',mode:'pontual',assignees:['x']},created_at:d+'T12:00:00Z',created_by:'x'},{id:'t2',kind:'tarefa',data:{title:'CHECKLIST DIARIO',assignees:['x'],repeat:{type:'daily',every:1},start:d},created_at:d+'T12:00:00Z'},{id:'f1',kind:'tarefa_feita',data:{task:'t1',date:d},created_at:d+'T15:00:00Z',created_by_name:'Ana'}]`);
 const h=f.run('oTasksManager()');const todas=h.slice(h.indexOf('Tarefas cadastradas'));assert.doesNotMatch(todas,/ENVIAR RELATORIO/);assert.match(todas,/CHECKLIST DIARIO/);assert.match(h.slice(0,h.indexOf('Tarefas cadastradas')),/ENVIAR RELATORIO/,'aparece feita no dia')});
test('parceiro com mais de uma nota no mês: primeira recebida tira da pendência; cada nota cobra o próprio voucher',()=>{const f=fixture();f.run(`db.users[0].role='analista';var m=today().slice(0,7);adm=[{id:'a',kind:'parceiro',data:{name:'Fases',type:'parceiro',since:'2020-01'}},{id:'n1',kind:'nota',data:{partner:'a',month:m,type:'parceiro',number:'10',steps:{recebida:{date:today()},vouchers:{date:today()},zeev:{date:today()}}},created_at:'1'}]`);
 assert.equal(f.run(`noteSummary('parceiro',m).pend`),0);assert.equal(f.run(`noteSummary('parceiro',m).launched`),1);assert.match(f.run('oNotes()'),/Outra nota deste parceiro/);
 f.run(`adm.push({id:'n2',kind:'nota',data:{partner:'a',month:m,type:'parceiro',number:'11',steps:{recebida:{date:today()}}},created_at:'2'})`);
 assert.equal(f.run(`noteSummary('parceiro',m).pend`),0,'segunda recebida não volta a pendente');assert.equal(f.run(`noteSummary('parceiro',m).launched`),0,'falta lançar a segunda');
 assert.deepEqual(JSON.parse(f.run(`JSON.stringify(noteCharges('parceiro',m)[0].miss)`)),['voucher (nota nº 11)']);
 const h=f.run('oNotes()');assert.match(h,/nota nº 10/);assert.match(h,/nota nº 11/);assert.equal(f.run(`notesOf('a',m,'parceiro').length`),2)});
test('transferência: a tarefa vai para a colega só naquele dia (pontual: até concluir)',()=>{const f=fixture();f.run(`var d=today(),am=addDays(d,1);db.users.push({id:'ana',name:'Ana',role:'contratos',active:true},{id:'eli',name:'Elisa',role:'contratos',active:true});authId='ana';
 adm=[{id:'t1',kind:'tarefa',data:{title:'CHECKLIST',assignees:['ana'],repeat:{type:'daily',every:1},start:d},created_at:d+'T09:00:00Z'},{id:'t2',kind:'tarefa',data:{title:'RELATORIO',mode:'pontual',assignees:['ana']},created_at:d+'T09:00:00Z'},
 {id:'x1',kind:'tarefa_transf',data:{task:'t1',date:d,from:'ana',to:'eli'},created_at:'1',created_by:'ana',created_by_name:'Ana'},{id:'x2',kind:'tarefa_transf',data:{task:'t2',date:d,from:'ana',to:'eli'},created_at:'2',created_by:'ana',created_by_name:'Ana'}]`);
 const ids=x=>JSON.parse(f.run(`JSON.stringify(tasksOn(${x}).map(t=>t.id))`));
 assert.deepEqual(ids(`d,'eli'`),['t1','t2']);assert.deepEqual(ids(`d,'ana'`),[]);assert.deepEqual(ids(`am,'ana'`),['t1'],'amanhã volta para Ana');
 assert.match(f.run(`admTaskRow(admById('t1'),d,false,'eli')`),/Transferida de Ana/);assert.match(f.run(`admTaskRow(admById('t1'),d,false,'eli')`),/desfazer/)});
test('transferência para outra pessoa só vale depois do aceite; novidades avisam quem recebe e quem enviou',()=>{const f=fixture();f.run(`var d=today();db.users[0].role='contratos';db.users[0].id='eli';db.users[0].name='Elisa';db.users.push({id:'ana',name:'Ana',role:'contratos',active:true});authId='eli';
 adm=[{id:'t1',kind:'tarefa',data:{title:'CHECKLIST',assignees:['ana'],repeat:{type:'daily',every:1},start:d},created_at:d+'T09:00:00Z',created_by:'g'},{id:'t9',kind:'tarefa',data:{title:'NOVA PRA ELISA',mode:'pontual',assignees:['eli']},created_at:d+'T10:00:00Z',created_by:'g',created_by_name:'Carlos'},
 {id:'x1',kind:'tarefa_transf',data:{task:'t1',title:'CHECKLIST',date:d,from:'ana',to:'eli',status:'pendente'},created_at:'1',created_by:'ana',created_by_name:'Ana'}]`);
 const ids=w=>JSON.parse(f.run(`JSON.stringify(tasksOn(today(),'${w}').map(t=>t.id))`));
 assert.deepEqual(ids('ana'),['t1'],'pendente: continua com Ana');assert.deepEqual(ids('eli'),['t9']);
 assert.match(f.run('incomingHtml()'),/Para aceitar[\s\S]*CHECKLIST[\s\S]*Aceitar/);assert.match(f.run(`admTaskRow(admById('t1'),today(),false,'ana')`),/Aguardando Elisa aceitar/);
 const news=JSON.parse(f.run('JSON.stringify(admNews().map(x=>x.key))'));assert.ok(news.includes('t:t9'));assert.ok(news.includes('x:x1:pendente'));
 f.run(`adm[2].data.status='aceita';adm[2].data.answeredAt='x'`);assert.deepEqual(ids('eli').sort(),['t1','t9']);assert.deepEqual(ids('ana'),[]);
 f.run(`authId='ana'`);assert.ok(JSON.parse(f.run('JSON.stringify(admNews().map(x=>x.key))')).includes('x:x1:aceita'),'Ana é avisada do aceite');
 f.run(`adm[2].data.status='recusada'`);assert.deepEqual(ids('ana'),['t1'],'recusada: volta para Ana')});
test('index.html carrega a versão atual de admin.css, reliability.js e admin.js (sem cache velho)',()=>{const fs=require('fs'),path=require('path'),crypto=require('crypto'),root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 for(const f of ['operation.js','admin.css','reliability.js','admin.js','estoque.js','avisos.js']){const v=crypto.createHash('sha1').update(fs.readFileSync(path.join(root,f))).digest('hex').slice(0,10);assert.ok(html.includes(`${f}?v=${v}`),`${f} desatualizado no index.html: rode npm run versao`)}});
test('observação do pagamento é opcional e não sai no recibo, no relatório nem na planilha',()=>{const f=fixture();f.run(`adm=[{id:'cx',kind:'caixa',data:{name:'Caixa',teams:[{id:'t',name:'Geral',amount:500}]}},{id:'p',kind:'pagamento',data:{caixa:'cx',team:'t',month:today().slice(0,7),date:today(),recipient:'Ana',value:50,action:'x',obs:'OBS-SECRETA-123'}}];view.cash='cx'`);
 assert.match(f.run('oCash()'),/OBS-SECRETA-123/);assert.doesNotMatch(f.run(`receiptHtml(adm[1])`),/OBS-SECRETA/);
 const src=require('fs').readFileSync(require('path').join(__dirname,'..','admin.js'),'utf8'),body=n=>{const i=src.indexOf('function '+n);return src.slice(i,src.indexOf('\nfunction ',i+10))};
 for(const n of ['printCashReport','exportCash','receiptHtml'])assert.doesNotMatch(body(n),/\.obs\b/,n+' não usa a observação')});
test('Controle separa execução de hoje, atrasos e conferências de turnos ativos',()=>{
 const f=fixture();
 f.run(`db.users[0].role='gestor';spHour=()=>16;
  var done={key:'done',title:'Checklist',overdue:false},just={key:'just',title:'Vidros',overdue:false},late={key:'late',title:'Piso antigo',overdue:true};
  db.records={done:{status:'done'},just:{status:'justified'}};allToday=()=>[done,just,late];db.barCfg={shifts:'night'};applyBarShifts();`);
 let h=f.run('gHome()');
 assert.match(h,/1<small>\/2<\/small><\/strong><span class="control-caption">Tarefas concluídas hoje/);
 assert.match(h,/1 justificada · 1 atraso anterior/);
 assert.match(h,/data-action="home-late-cleaning"/);
 assert.doesNotMatch(h,/Conferência do dia ainda não enviada/);
 f.run("db.barCfg={shifts:'day'};applyBarShifts()");
 assert.match(f.run('gHome()'),/Conferência do dia ainda não enviada/);
 f.run("countsError='offline';admError='offline';stError='offline'");
 h=f.run('gHome()');
 assert.match(h,/Dados indisponíveis em Salão, Administrativo e Estoque/);
 assert.doesNotMatch(h,/Conferência do dia ainda não enviada/);
 assert.match(h,/Conferências indisponíveis/);
});
test('Controle prioriza alertas e preserva o contexto do pedido e do caixa',async()=>{
 const f=fixture();stockSetup(f);
 f.run(`var m=today().slice(0,7);adm=[{id:'p',kind:'pedido',data:{supplier:'Fornecedor',month:'2021-02',status:'nao_conforme'}},
  {id:'cash',kind:'caixa',data:{name:'Equipe'}},
  {id:'pay',kind:'pagamento',data:{caixa:'cash',date:'2021-02-01',recipient:'Pessoa',value:10}}];
  db.users.push({id:'pend',name:'Cadastro',pending:true,active:false,role:'asg'});
  stById('copo').stock='rec';`);
 assert.equal(f.run("homeInbox().find(x=>x.area==='Estoque').value"),'rec');
 const h=f.run('gHome()');
 assert.ok(h.indexOf('Urgente')<h.indexOf('cadastro aguardando'));
 assert.match(h,/data-action="adm-home-orders" data-v="2021-02"/);
 assert.match(h,/data-action="adm-home-cash" data-v="cash\|2021-02"/);
 f.run('navigate=(page,params)=>Object.assign(view,{page,...params})');
 await f.run("admAction('adm-home-cash',{dataset:{v:'cash|2021-02'}})");
 assert.equal(f.run("view.page+':'+view.cash+':'+view.cashMonth"),'o-cash:cash:2021-02');
});
test('início da gestão não traz aviso de parceiros a cobrar',()=>{const f=fixture();f.run(`adm=[{id:'a',kind:'parceiro',data:{name:'FASES',type:'parceiro',since:'2020-01'}}];db.users[0].role='gestor'`);assert.doesNotMatch(f.run('gHome()'),/a cobrar/)});
test('pagamento vai para o mês da data: mudar a data para dezembro leva o pagamento para dezembro',()=>{const f=fixture();f.run(`adm=[{id:'cx',kind:'caixa',data:{name:'Adm',teams:[{id:'t',name:'Geral',amount:500}]}},{id:'p',kind:'pagamento',data:{caixa:'cx',team:'t',month:'2026-11',date:'2026-12-03',recipient:'Ana',value:50,action:'x'}},{id:'q',kind:'pagamento',data:{caixa:'cx',team:'t',month:'2026-11',recipient:'Sem data',value:10,action:'y'}}]`);
 assert.deepEqual(JSON.parse(f.run(`JSON.stringify([paysOf('cx','2026-11').map(p=>p.id),paysOf('cx','2026-12').map(p=>p.id)])`)),[['q'],['p']]);
 assert.equal(f.run(`cashSummary(admById('cx'),'2026-12').spent`),50)});
test('caixa de valor fixo: a sobra passa para o mês seguinte e a reposição completa o valor',()=>{const f=fixture();f.run(`db.users[0].role='gestor';adm=[{id:'cx',kind:'caixa',data:{name:'Adm',teams:[{id:'t',name:'Geral',amount:4000}]},created_at:'2026-11-01T12:00:00Z'},
 {id:'p1',kind:'pagamento',data:{caixa:'cx',team:'t',month:'2026-11',date:'2026-11-10',recipient:'A',value:1500}},{id:'p2',kind:'pagamento',data:{caixa:'cx',team:'t',month:'2026-11',date:'2026-11-20',recipient:'B',value:500}},
 {id:'p3',kind:'pagamento',data:{caixa:'cx',team:'t',month:'2026-12',date:'2026-12-03',recipient:'C',value:300}}];view.cash='cx'`);
 const sm=m=>JSON.parse(f.run(`JSON.stringify((({start,refill,spent,left,due})=>({start,refill,spent,left,due}))(cashSummary(admById('cx'),'${m}')))`));
 assert.deepEqual(sm('2026-11'),{start:4000,refill:0,spent:2000,left:2000,due:0},'primeiro mês começa cheio');
 assert.deepEqual(sm('2026-12'),{start:2000,refill:0,spent:300,left:1700,due:2000},'dezembro começa com a sobra e falta repor 2.000');
 f.run(`adm.push({id:'r1',kind:'reposicao',data:{caixa:'cx',team:'t',date:'2026-12-05',value:2000},created_by_name:'Carlos'})`);
 assert.deepEqual(sm('2026-12'),{start:2000,refill:2000,spent:300,left:3700,due:0});assert.deepEqual(sm('2027-01'),{start:3700,refill:0,spent:0,left:3700,due:300});
 f.run(`view.cashMonth='2026-12'`);const h=f.run('oCash()');assert.match(h,/Saldo anterior/);assert.match(h,/reposto em 05\/12\/2026/);assert.match(h,/Registrar reposição/);
 f.run(`view.cashMonth='2027-01'`);assert.match(f.run('oCash()'),/Falta repor R\$\s?300,00/);
 f.run(`db.users[0].role='analista'`);assert.doesNotMatch(f.run('oCash()'),/data-action="adm-refill-new"/,'analista não registra reposição')});
test('segurança: texto digitado com código nunca vira HTML em nenhuma tela ou janela da área administrativa',()=>{const f=fixture();
 const X='"\'><img src=x onerror=alert(1)><script>alert(2)</script>';f.run(`globalThis.X=${JSON.stringify(X)}`);
 f.run(`var d=today(),m=d.slice(0,7),ts=d+'T12:00:00Z';db.users=[{id:'u',name:'Gestor'+X,role:'gestor',active:true},{id:'a',name:'Ana'+X,role:'contratos',active:true},{id:'e',name:'Eli'+X,role:'analista',active:true}];
 const file={path:'p/'+X,name:'nota'+X+'.pdf',by:'Quem'+X,at:ts,size:10};const log=[{at:ts,by:'Q'+X,text:'mudou'+X}],cm=[{at:ts,by:'B'+X,text:'c'+X},{at:ts,by:'S'+X,text:'s'+X,sys:true}];
 const it=(id,kind,data,by='u')=>({id,kind,data,created_at:ts,updated_at:ts,created_by:by,created_by_name:'Autor'+X,updated_by_name:'Ed'+X});
 adm=[it('t1','tarefa',{title:'T'+X,notes:'N'+X,assignees:['u','a','e'],pending:['e'],answers:[{id:'a',name:'Ana'+X,ok:false}],repeat:{type:'daily',every:1},start:d,log},'a'),
  it('t2','tarefa',{title:'P'+X,mode:'pontual',due:'2020-01-01',assignees:['a'],log}),it('tf','tarefa_feita',{task:'t1',date:d,title:'T'+X}),
  it('x1','tarefa_transf',{task:'t2',title:'P'+X,date:d,from:'a',to:'u',status:'pendente',note:X},'a'),it('x2','tarefa_transf',{task:'t1',title:'T'+X,date:d,from:'e',to:'a',status:'recusada',answeredAt:ts},'u'),
  it('ch','chamado',{number:'1'+X,openedAt:d,description:'D'+X,status:'aberto',log}),
  it('co','contrato',{cliente:'C'+X,aprovador:'A'+X,dataVenda:d,turno:'DIURNO',cotas:1,lancamento:{name:'L'+X,id:'a'},audit:{date:d,by:'Au'+X},checks:{erro:{level:'grave',note:'n'+X},uau:{level:'medio',note:'m'+X}},log}),
  it('pa','parceiro',{name:'Par'+X,type:'parceiro',types:['parceiro','alimentacao'],info:'i'+X,since:'2020-01'}),
  it('no','nota',{partner:'pa',month:m,type:'parceiro',number:'9'+X,obs:'o'+X,problem:{text:'p'+X},steps:{recebida:{date:d,reason:X},vouchers:{date:d,file}},log}),
  it('no2','nota',{partner:'pa',month:m,type:'parceiro',number:'8'+X,steps:{recebida:{date:d}}}),
  it('pe','pedido',{month:m,supplier:'F'+X,arrivedAt:d,invoiceAt:d,zeevAt:d,payAt:d,status:'nao_conforme',issues:'i'+X,invoiceFile:file,comments:cm,log}),
  it('cx','caixa',{name:'Cx'+X,payer:'Pg'+X,payerDoc:'1'+X,city:'Ci'+X,teams:[{id:'a1',name:'Eq'+X,amount:1000},{id:'b1',name:'Eq2'+X,amount:1000}]}),
  it('pg','pagamento',{caixa:'cx',team:'a1',month:m,date:d,recipient:'R'+X,recipientDoc:'9'+X,value:10,action:'Ac'+X,obs:'Ob'+X,docFile:file,log}),
  it('rp','reposicao',{caixa:'cx',team:'a1',date:d,value:50,note:'Nt'+X})];
 view.cash='cx';view.cashMonth=m;view.order='pe';view.noteMonth=m;view.contractMonth=m;globalThis.__out=[];openModal=x=>__out.push(x);`);
 const bad=h=>/<img src=x|<script>alert/i.test(String(h));
 const views=['oHub()','oTasks()','oTasksManager()','oTickets()','oNotes()','oPartners()','oOrders()','oOrder()','oCash()','oContracts()','gHome()','teamToday(today())','incomingHtml()','orderInvoiceHtml(admById("pe"))','payDocHtml(admById("pg"))','vfileHtml(admById("no").data.steps.vouchers.file)',
  'receiptHtml(admById("pg"))','JSON.stringify(admNews().map(x=>x.html))','dayContent()'];
 const dialogs=['noteDialog("pa","parceiro","no")','noteDialog("pa","parceiro",null,true)','payDialog(admById("pg"))','refillDialog(admById("cx"))','cashDialog(admById("cx"))','orderDialog(admById("pe"))','orderStepDialog(admById("pe"),"zeevAt")','transferDialog("t1",today(),"a")',
  'historyDialog(admById("pg"))','historyDialog(admById("no"))','admTaskDialog(admById("t1"))','ticketDialog(admById("ch"))','partnerDialog(admById("pa"))','contractDialog(admById("co"))','auditDialog(admById("co"))'];
 for(const role of ['gestor','contratos','analista']){f.run(`db.users[0].role='${role}'`);
  for(const v of views){let h;try{h=f.run(v)}catch(e){if(/is not defined/.test(e.message))continue;throw new Error(v+': '+e.message)}assert.ok(!bad(h),`${role} · ${v} deixou passar código`)}}
 f.run(`db.users[0].role='gestor'`);
 for(const d of dialogs){f.run('__out.length=0');try{f.run(d)}catch(e){if(/is not defined/.test(e.message))continue;throw new Error(d+': '+e.message)}const h=f.run('__out.join("")');assert.ok(!bad(h),`${d} deixou passar código`)}});
test('resumo do dia: cada perfil vê o seu dia; a gestão vê pendências, atrasos e a equipe',()=>{const f=fixture();
 f.run(`var d=today(),ts=addDays(d,-5)+'T12:00:00Z';db.users=[{id:'u',name:'Carlos',role:'gestor',active:true},{id:'a',name:'Ana',role:'analista',active:true},{id:'c',name:'Cris',role:'contratos',active:true}];
 const it=(id,kind,data,by='u')=>({id,kind,data,created_at:ts,updated_at:ts,created_by:by,created_by_name:'Carlos'});
 adm=[it('t1','tarefa',{title:'Conferir malote',assignees:['a'],repeat:{type:'daily',every:1},start:addDays(d,-3)}),it('t2','tarefa',{title:'Ligar fornecedor',mode:'pontual',due:addDays(d,-1),assignees:['a']}),
  it('t3','tarefa',{title:'Arquivo',assignees:['c'],repeat:{type:'daily',every:1},start:d}),it('f3','tarefa_feita',{task:'t3',date:d},'c'),
  it('cx','caixa',{name:'Caixa ADM',teams:[{id:'e',name:'Eq',amount:1000}]}),it('pg','pagamento',{caixa:'cx',team:'e',month:d.slice(0,7),date:d,recipient:'Fulano',value:50,action:'x'},'a')];`);
 let h=f.run('dayContent()');assert.match(h,/Precisa de você/);assert.match(h,/pagamento aguardando/);assert.match(h,/4 atrasadas/);assert.match(h,/Ana/);assert.match(h,/Cris/);assert.match(h,/1 de 1 tarefa feita/);assert.match(h,/Conferências do Bar hoje/);
 f.run(`db.users[0].role='analista';db.users[1].role='gestor';adm.forEach(x=>{if(x.data.assignees)x.data.assignees=x.data.assignees.map(i=>i==='a'?'u':i)})`);
 h=f.run('dayContent()');assert.match(h,/Suas tarefas de hoje/);assert.match(h,/Conferir malote/);assert.match(h,/Era para/);assert.match(h,/Prazo vencido/);assert.doesNotMatch(h,/Arquivo/,'não mostra tarefa da colega');assert.doesNotMatch(h,/Precisa de você/);
 f.run(`db.users[0].role='garcom'`);h=f.run('dayContent()');assert.match(h,/Contagem dia/);assert.match(h,/Contagem noite/);assert.doesNotMatch(h,/malote/)});
test('notificação já entregue no aparelho não se repete no popup do app; o que pede resposta continua',()=>{const f=fixture();
 f.run(`var d=today(),ts=d+'T12:00:00Z';db.users=[{id:'u',name:'Ana',role:'analista',active:true},{id:'g',name:'Carlos',role:'gestor',active:true}];
 const it=(id,kind,data,by='g')=>({id,kind,data,created_at:ts,updated_at:ts,created_by:by,created_by_name:'Carlos'});
 adm=[it('t1','tarefa',{title:'Nova informativa',assignees:['u'],repeat:{type:'daily',every:1},start:d}),it('t2','tarefa',{title:'Para aceitar',assignees:['u'],pending:['u'],repeat:{type:'daily',every:1},start:d})];
 localStorage.setItem(newsKey(),'[]');globalThis.__m=[];openModal=x=>__m.push(x);pushInfo={state:'on'};view.page=startPage();showAdmNews();`);
 const h=f.run('__m.join("")');assert.match(h,/Para aceitar/);assert.doesNotMatch(h,/Nova informativa/);
 f.run(`__m.length=0;showAdmNews()`);assert.equal(f.run('__m.length'),0,'não reaparece');
 f.run(`localStorage.setItem(newsKey(),'[]');pushInfo={state:'off'};showAdmNews()`);assert.match(f.run('__m.join("")'),/Nova informativa/,'sem notificação no aparelho, o popup mostra tudo')});
test('atrasada de tarefa com várias pessoas aparece uma vez só na visão da gestão',()=>{const f=fixture();
 f.run(`var d=today(),ts=addDays(d,-3)+'T12:00:00Z';db.users=[{id:'u',name:'Carlos',role:'gestor',active:true},{id:'f',name:'Francisco',role:'analista',active:true}];
 adm=[{id:'t1',kind:'tarefa',data:{title:'Nota Lava-Jato',assignees:['f','u'],repeat:{type:'once'},start:addDays(d,-1)},created_at:ts,created_by:'u',created_by_name:'Carlos'},
  {id:'t2',kind:'tarefa',data:{title:'Pontual vencida',mode:'pontual',due:addDays(d,-1),assignees:['f','u']},created_at:ts,created_by:'u',created_by_name:'Carlos'}];view.admDay=null;view.taskPerson=null;`);
 f.run(`view.taskPerson='f'`);const h=f.run('oTasksManager()'),late=h.split('<p class="crono-sub">Atrasadas</p>')[1].split('crono-sub')[0];
 const rows=late.split('class="adm-task').slice(1);assert.equal(rows.length,2,'duas tarefas, uma linha cada');assert.equal(rows.filter(r=>/<strong>Nota Lava-Jato/.test(r)).length,1);assert.equal(rows.filter(r=>/<strong>Pontual vencida/.test(r)).length,1);
 assert.match(h,/2 atrasadas/)});
test('senha: pelo menos 10 caracteres, com letras e números, em todos os formulários',()=>{const f=fixture();const p=s=>f.run(`pwProblem(${JSON.stringify(s)})`);
 assert.match(p('abc123'),/10 caracteres/);assert.match(p('senha2026'),/10 caracteres/);assert.match(p('abcdefghij'),/letras e números/);assert.match(p('1234567890'),/letras e números/);assert.equal(p('senhagav2026'),'');
 const html=require('fs').readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');assert.doesNotMatch(html,/minlength="[6-9]"/,"nenhum campo de senha aceita menos de 10")});
test('todo botão das abas e do menu do gestor abre a tela correspondente',()=>{const f=fixture(),html=require('fs').readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
 const keys=JSON.parse(f.run(`JSON.stringify(Object.values(AREA_TABS).flat().map(x=>x[0]))`)).filter(k=>k.startsWith('g-'));assert.ok(keys.includes('g-counts'));
 const group=[...html.matchAll(/\[([^\]]*)\]\.includes\(a\)\)navigate\(a/g)].flatMap(m=>m[1].split(',').map(x=>x.trim().replace(/'/g,'')));
 for(const k of keys)assert.ok(html.includes(`a==='${k}'`)||group.includes(k),`botão ${k} sem ação de abrir`)});
test('consulta do Bar usa só a última conferência enviada e distingue zerado de não conferido',()=>{
 const f=fixture();f.run(`db.users[0].role='gestor';view.page='g-bar-saldo';db.countItems=['ÁGUA','COPO','CAFÉ'];var d=addDays(today(),-1),ts=d+'T18:00:00Z';
  counts={
   [d+':DIA']:{date:d,shift:'DIA',waiter_name:'Bruno',created_at:ts,items:[{name:'ÁGUA',qty:99},{name:'CAFÉ',qty:4}]},
   [d+':NOITE']:{date:d,shift:'NOITE',waiter_name:'Camila',created_at:ts,items:[{name:'ÁGUA',qty:5},{name:'COPO',qty:'0'}],correction:{items:[{name:'ÁGUA',qty:80}]}}
  };
  stItems=[{stock:'bar',name:'ÁGUA',qty:12345}];liveCounts={[today()+':DIA']:{items:[{name:'ÁGUA',qty:300}]}};
 `);
 const h=f.run('gBarBalance()');
 assert.match(h,/Freezer e armários/);
 assert.match(h,/Sem conferência enviada hoje/);
 assert.match(h,/data-shift="NOITE"/);
 assert.match(h,/class="bar-balance-item available"><strong>ÁGUA<\/strong><span><b>5<\/b>/);
 assert.match(h,/class="bar-balance-item zero"><strong>COPO<\/strong><span><b>0<\/b>/);
 assert.match(h,/class="bar-balance-item missing"><strong>CAFÉ<\/strong><span>Não conferido/);
 assert.doesNotMatch(h,/<b>(99|80|300|12345)<\/b>/);
 f.run("view.barBalanceQuery='agua'");assert.doesNotMatch(f.run('gBarBalance()'),/<strong>(CAFÉ|COPO)<\/strong>/);
 f.run("view.barBalanceFilter='zero'");assert.match(f.run('gBarBalance()'),/Nenhum item encontrado/);
 f.run("view.barBalanceQuery='';countsError='offline'");assert.match(f.run('gBarBalance()'),/Conferência indisponível/);
 f.run("countsError='';counts={}");
 assert.match(f.run('gBarBalance()'),/Nenhuma conferência enviada ainda/);
 assert.match(f.run('nav()'),/aria-current="page" data-action="g-bar-saldo"/);
});
test('contagem: a gestão corrige item a item; o item ajustado fica marcado',()=>{const f=fixture();f.run(`db.users[0].role='gestor';db.countItems=['AGUA','COCA'];var t=today();counts={};counts[t+':DIA']={key:t+':DIA',date:t,shift:'DIA',waiter_name:'Bruno',items:[{name:'AGUA',qty:10},{name:'COCA',qty:5}],history:[{status:'gestao',item:'AGUA',from:10,to:12,by:'Carlos',at:t+'T12:00:00Z'}]};view.cDay=t;globalThis.__m='';openModal=x=>{__m=x}`);
 const h=f.run('gCounts()');assert.match(h,/data-action="adm-count-item"[^>]*data-item="AGUA"/);assert.match(h,/class="qty-btn edited"[^>]*data-item="AGUA"/);assert.match(h,/1 item ajustado pela gestão/);
 f.run(`countQtyDialog(countDay()+':DIA','AGUA')`);assert.match(f.run('__m'),/Corrigir item[\s\S]*name="qty"[\s\S]*Ajustes deste item[\s\S]*10 → <b>12<\/b>/)});
test('todo botão (data-action) do app tem quem execute a ação',()=>{const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..'),all=['index.html','admin.js','reliability.js','estoque.js','avisos.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
 const names=new Set([...all.matchAll(/data-action=\\?"([a-z0-9-]+)\\?"/g)].map(m=>m[1]));
 for(const m of all.matchAll(/add\('[a-z]+',[^;]*?,'([a-z0-9-]+)'\)/g))names.add(m[1]);for(const m of all.matchAll(/headBtn\('([a-z0-9-]+)'/g))names.add(m[1]);for(const m of all.matchAll(/chip\('([a-z]+-[a-z0-9-]+)'/g))names.add(m[1]);
 const group=[...all.matchAll(/\[([^\]]*)\]\.includes\(a\)/g)].flatMap(x=>x[1].split(',').map(y=>y.trim().replace(/'/g,'')));
 const missing=[...names].filter(n=>!(n.startsWith('o-')||n.startsWith('adm-')||all.includes(`a==='${n}'`)||group.includes(n)));
 assert.deepEqual(missing,[],'botões sem ação: '+missing.join(', '))});
test('renomear item leva o histórico junto; item novo começa do zero',()=>{const f=fixture();
 f.run(`db.users[0].role='gestor';db.countItems=['AGUA 500ML'];var t=today(),d=n=>addDays(t,-n);counts={};
 const put=(n,q)=>{const date=d(n);counts[date+':DIA']={key:date+':DIA',date,shift:'DIA',items:[{name:'AGUA 500ML',qty:q}]}};put(4,40);put(3,30);put(2,20);
 db.countItems=['ÁGUA SEM GÁS 500ML','ÁGUA NOVA'];db.countRenames={'AGUA 500ML':'ÁGUA SEM GÁS 500ML'};normalizeCounts();`);
 assert.equal(f.run(`qtyOf(counts[d(2)+':DIA'],'ÁGUA SEM GÁS 500ML')`),20);
 assert.equal(f.run(`qtyOf(counts[d(2)+':DIA'],'ÁGUA NOVA')`),null);
 assert.equal(f.run(`counts[d(2)+':DIA'].items[0]._orig`),'AGUA 500ML','guarda o nome gravado para a correção da gestão');
 f.run(`db.countRenames={'AGUA 500ML':'ÁGUA SEM GÁS 500ML','ÁGUA SEM GÁS 500ML':'ÁGUA 500'};db.countItems=['ÁGUA 500'];normalizeCounts()`);assert.equal(f.run(`counts[d(2)+':DIA'].items[0].name`),'ÁGUA 500','renomear de novo segue a cadeia')});
test('tarefa de uma vez só já feita sai de "Todas as tarefas" e continua no dia em que foi feita',()=>{const f=fixture();f.run(`var d=today(),y=addDays(d,-1);db.users[0].role='gestor';adm=[
 {id:'o1',kind:'tarefa',data:{title:'AUDITORIA UNICA',assignees:['x'],repeat:{type:'once'},start:y},created_at:y+'T12:00:00Z',created_by:'x'},
 {id:'o2',kind:'tarefa',data:{title:'AINDA NAO FEITA',assignees:['x'],repeat:{type:'once'},start:d},created_at:d+'T12:00:00Z',created_by:'x'},
 {id:'r1',kind:'tarefa',data:{title:'CHECKLIST DIARIO',assignees:['x'],repeat:{type:'daily',every:1},start:y},created_at:y+'T12:00:00Z'},
 {id:'f1',kind:'tarefa_feita',data:{task:'o1',date:y},created_at:y+'T15:00:00Z',created_by_name:'Ana'}]`);
 const h=f.run('oTasksManager()'),todas=h.slice(h.indexOf('Tarefas cadastradas'));assert.doesNotMatch(todas,/AUDITORIA UNICA/);assert.match(todas,/AINDA NAO FEITA/);assert.match(todas,/CHECKLIST DIARIO/);
 f.run(`view.admDay=addDays(today(),-1)`);const ontem=f.run('oTasksManager()');assert.match(ontem.slice(0,ontem.indexOf('Tarefas cadastradas')),/AUDITORIA UNICA/,'aparece feita no dia')});
test('tarefa de várias pessoas concluída fica só com quem concluiu; tarefa de uma pessoa concluída por colega continua com o dono',()=>{const f=fixture();
 f.run(`var d=today();db.users=[{id:'g',name:'Carlos',role:'gestor',active:true},{id:'a',name:'Ana',role:'contratos',active:true},{id:'e',name:'Elisa',role:'contratos',active:true},{id:'i',name:'Iris',role:'analista',active:true}];authId='g';
 adm=[{id:'all',kind:'tarefa',data:{title:'RONDA NA SALA',assignees:['a','e','i'],repeat:{type:'daily',every:1},start:d},created_at:d+'T09:00:00Z',created_by:'g'},
  {id:'solo',kind:'tarefa',data:{title:'RELATORIO DA ANA',assignees:['a'],repeat:{type:'daily',every:1},start:d},created_at:d+'T09:00:00Z',created_by:'g'},
  {id:'f1',kind:'tarefa_feita',data:{task:'all',date:d},created_at:d+'T17:48:00Z',created_by:'g',created_by_name:'Carlos'},
  {id:'f2',kind:'tarefa_feita',data:{task:'solo',date:d},created_at:d+'T18:00:00Z',created_by:'e',created_by_name:'Elisa'}]`);
 const ids=w=>JSON.parse(f.run(`JSON.stringify(admTasksFor(today(),'${w}').map(t=>t.id))`));
 assert.deepEqual(ids('a'),['solo'],'Ana: a de todos sumiu (Carlos concluiu); a dela continua, feita pela Elisa');
 assert.deepEqual(ids('e'),[],'Elisa: não ganha a tarefa da Ana que ela concluiu');assert.deepEqual(ids('i'),[]);assert.deepEqual(ids('g'),['all'],'Carlos fica com a de todos que concluiu');
 const sec=n=>{const id=f.run(`db.users.find(u=>u.name==='${n}').id`);f.run(`view.taskPerson='${id}'`);const h=f.run('oTasksManager()'),i=h.indexOf('crono-person open');return i<0?'':h.slice(i,h.indexOf('</section>',i))};
 assert.match(sec('Carlos'),/RONDA NA SALA/);assert.doesNotMatch(sec('Elisa'),/RONDA/);assert.match(sec('Ana'),/RELATORIO DA ANA[\s\S]*Feita por Elisa/)});

// ---------- Estoque ----------
const stockSetup=(f,role='gestor')=>f.run(`db.users[0].role='${role}';db.users[0].name='Carlos';var T=today(),mv=(id,item,type,qty,delta,balance,date,by)=>({id,item_id:item,type,qty,delta,balance,date,created_at:date+'T12:00:00Z',created_by:by||'u',created_by_name:'Ana'});
 stItems=[{id:'agua',stock:'rec',name:'ÁGUA 500 ML',unit:'UN',grp:'Bebidas',min_qty:10,pack:12,price:2,qty:20,active:true},{id:'copo',stock:'rec',name:'COPO',unit:'PCT',qty:0,min_qty:2,active:true},{id:'novo',stock:'rec',name:'GUARDANAPO',unit:'PCT',qty:0,active:true},{id:'papel',stock:'adm',name:'PAPEL A4',unit:'RESMA',qty:8,active:true}];
 stMoves=[mv('m0','agua','ajuste',50,50,50,addDays(T,-9)),mv('m1','agua','saida',10,-10,40,addDays(T,-5)),mv('m2','agua','saida',10,-10,30,addDays(T,-2)),mv('m3','agua','ajuste',20,-10,20,addDays(T,-1)),mv('m4','copo','saida',3,-3,0,T,'u'),mv('m5','papel','ajuste',8,8,8,addDays(T,-40))];
 stCfg={bar:{stock:'rec',cover_days:30}};stLoadedAt=Date.now();stIdx=null;`);
test('estoque: média de saída, dias de estoque e sugestão de compra',()=>{const f=fixture();stockSetup(f);
 const c=JSON.parse(f.run(`JSON.stringify(stCalc(stById('agua'),0))`));
 assert.equal(c.n,10,'desde o primeiro lançamento (9 dias atrás) até hoje');assert.equal(c.sold,20);assert.equal(c.loss,10,'o que sumiu na contagem conta como saída; o saldo inicial não');
 assert.equal(c.rate,3);assert.ok(Math.abs(c.days-20/3)<1e-9);assert.equal(c.status,'acaba');
 assert.equal(c.sug,70,'3/dia × 30 dias − saldo 20 = 70 (sem mínimo nem embalagem)');
 assert.equal(f.run(`stCalc(stById('agua'),20).sug`),88,'margem de 20%: 3/dia × 30 × 1,2 = 108 − saldo 20 = 88');
 assert.equal(f.run(`stCalc(stById('copo'),0).status`),'zero');assert.equal(f.run(`stCalc(stById('novo'),0).status`),'novo');assert.equal(f.run(`stCalc(stById('novo'),0).sug`),0,'sem lançamentos não sugere compra');
 assert.equal(f.run(`stCalc(stById('papel'),0).status`),'parado','tem saldo e nada saiu');
 assert.equal(f.run(`stCalc(stById('copo'),0).sug`),90,'3 saíram hoje: 3/dia × 30');assert.equal(f.run(`stCalc(stById('copo'),0).short`),true,'só 1 dia de lançamentos: média ainda se firmando');
 f.run(`localStorage.setItem(stBuyKey(),JSON.stringify({at:Date.now(),ed:{agua:5}}));view.stStock='rec'`);assert.match(f.run('stBuyText()'),/ÁGUA 500 ML: 5 UN/,'a quantidade editada vale no pedido copiado')});
test('estoque: gestão monitora e administrativo registra baixas, entradas e balanços',()=>{const f=fixture();stockSetup(f);
 assert.equal(f.run(`Object.keys(officePages()).filter(p=>p.startsWith('o-stock')).join()`),'o-stock,o-stock-out,o-stock-hist,o-stock-buy,o-stock-moves,o-stock-items');
 for(const p of ['oStock','oStockOut','oStockBuy','oStockMoves','oStockItems'])assert.doesNotThrow(()=>f.run(p+'()'),p);
 const home=f.run("view.stStock='rec';oStock()");assert.match(home,/itens para pedir/);assert.match(home,/ÁGUA 500 ML/);assert.match(f.run('sideNav()'),/Pedido do mês/);
 assert.match(f.run('homeInbox().map(x=>x.title).join("|")'),/1 item zerado · 1 acaba em menos de 7 dias/);
 assert.match(f.run(`view.stMode='entrada';oStockOut()`),/Registrar entrada|Entrada/);
 f.run(`db.users[0].role='analista';view.stMode='entrada'`);assert.equal(f.run('stMode()'),'entrada','o administrativo registra entrada (quem recebe a compra)');f.run(`view.stMode='ajuste'`);assert.equal(f.run('stMode()'),'ajuste','o administrativo autorizado faz balanço');
 const out=f.run('oStock()');assert.match(out,/Lançar/);assert.match(out,/Registrar entrada/);assert.doesNotMatch(out,/Contagem|Balanço|Pedido do mês|R\$/);assert.match(f.run('officeNav()'),/Estoque/);
 assert.equal(f.run(`stCanUndo(stMoves.find(m=>m.id==='m4'))`),true,'desfaz a própria baixa de hoje');assert.equal(f.run(`stCanUndo(stMoves.find(m=>m.id==='m1'))`),false);
 f.run(`db.users[0].role='asg'`);assert.equal(f.run(`'o-stock-out' in officePages()`),false)});
test('estoque: lançamento guarda o rascunho e não aceita texto malicioso',()=>{const f=fixture();stockSetup(f);
 const X='"\'><img src=x onerror=alert(1)>';f.run(`stItems[0].name=${JSON.stringify(X)};stItems[0].grp=${JSON.stringify(X)};stMoves[1].to_whom=${JSON.stringify(X)};stMoves[1].note=${JSON.stringify(X)};stMoves[1].created_by_name=${JSON.stringify(X)};stMoves[1].date=today()`);
 f.run(`view.stStock='rec';stDraft().saida={agua:'3',copo:'0'};stDraftSave()`);assert.equal(f.run('stPicked().length'),1,'zero não conta');
 let modal='';f.run(`openModal=x=>{globalThis.__m=x};document.getElementById=()=>({addEventListener(){}})`);f.run('stSaveDialog()');modal=f.run('__m');
 const pages=['oStock','oStockOut','oStockBuy','oStockMoves','oStockItems'].map(p=>f.run(p+'()'));f.run(`stItemDialog(stItems[0])`);
 for(const h of [...pages,modal,f.run('__m')])assert.doesNotMatch(h,/<img src=x/);assert.match(modal,/20 → <b class="">17<\/b>/,'mostra o saldo depois da baixa');
 assert.match(f.run(`localStorage.getItem(stDraftKey())`),/"agua":"3"/)});
test('estoque: histórico de baixas com correção (só as próprias, até 3 dias)',()=>{const f=fixture();stockSetup(f,'analista');
 f.run(`stMoves.push({id:'h1',item_id:'agua',type:'saida',qty:2,delta:-2,balance:18,date:addDays(today(),-2),created_at:addDays(today(),-2)+'T15:00:00Z',created_by:'u',created_by_name:'Carlos',to_whom:'Kids'},{id:'h2',item_id:'agua',type:'saida',qty:1,delta:-1,balance:17,date:addDays(today(),-10),created_at:addDays(today(),-10)+'T15:00:00Z',created_by:'u',created_by_name:'Carlos',edited_at:today()+'T10:00:00Z',edited_by_name:'Carlos'});stIdx=null`);
 const h=f.run('oStockHist()');assert.match(h,/Meus lançamentos/);assert.match(h,/data-action="adm-st-edit" data-id="h1"/,'baixa de 2 dias atrás: corrige');assert.doesNotMatch(h,/data-id="h2"/,'10 dias atrás: só vê');assert.match(h,/corrigido/);
 assert.doesNotMatch(h,/data-id="m1"/,'baixa de 5 dias atrás: só vê');assert.match(f.run("view.page='o-stock-hist';sectorTabs()"),/Meus lançamentos/);
 f.run(`openModal=x=>{globalThis.__m=x};document.getElementById=()=>({addEventListener(){}});stEditDialog(stFindMove('h1'))`);const d=f.run('__m');assert.match(d,/name="qty"[^>]*value="2"/);assert.match(d,/value="Kids"/);assert.match(d,/Desfazer baixa/);
 f.run(`db.users[0].role='gestor';view.page='g-salon'`);
 assert.match(f.run('sideNav()'),/data-action="g-salon"/);
 assert.match(f.run('gSalon()'),/<h1>Itens do Bar<\/h1>/);
 assert.match(f.run(`view.page='o-stock-items';view.stStock='bar';oStockItems()`),/Editar lista compartilhada/);
 assert.match(f.run('nav()'),/data-action="o-stock"/);assert.match(f.run(`view.page='o-stock';nav()`),/class="active" aria-current="page" data-action="o-stock"/)});
test('avisos: gestão escolhe para quem; cada um vê só os seus, uma vez, e o visto vale em todos os aparelhos',()=>{const f=fixture();
 f.run(`db.users=[{id:'u',name:'Carlos Gestor',active:true,role:'gestor'},{id:'a',name:'Ana Limpeza',active:true,role:'asg'},{id:'g',name:'Gil Salão',active:true,role:'garcom'},{id:'z',name:'Zé Contratos',active:true,role:'contratos'},{id:'p',name:'Pendente',active:true,role:'asg',pending:true}];
  ntcList=[{id:'n1',title:'<img src=x onerror=alert(1)>',body:'<b>oi</b>',audience:'sectors',sectors:['limpeza','adm'],people:[],created_by:'u',created_by_name:'Carlos Gestor',created_at:today()+'T12:00:00Z'},{id:'n2',title:'Só Gil',body:'',audience:'people',sectors:[],people:['g'],created_by:'u',created_by_name:'Carlos Gestor',created_at:today()+'T13:00:00Z'}];noticeReads=[{notice_id:'n1',user_id:'a'}]`);
 const h=f.run(`view.page='o-notices';oNotices()`);assert.doesNotMatch(h,/<img src=x|<b>oi/);assert.match(h,/Lido por 1 de 2/,'setores: Ana e Zé (pendente fica fora)');assert.match(h,/Ainda não leram:<\/b> Zé/);assert.match(h,/Lido por 0 de 1/);assert.match(h,/Vai para <b>3 pessoas/,'todos menos quem envia');
 assert.match(f.run(`view.ntc.aud='sectors';view.ntc.sectors=['salao'];oNotices()`),/Vai para <b>1 pessoa</);assert.match(f.run(`view.ntc.sectors=[];oNotices()`),/Escolha para quem[\s\S]*disabled/);
 assert.match(f.run('sideNav()'),/data-action="o-notices"/);assert.match(f.run(`view.page='g-asgs';gAsgs()`),/data-action="o-notices">Avisos/);
 assert.deepEqual(f.run(`authId='a';JSON.stringify(myUnread().map(n=>n.id))`),'[]','Ana já leu');
 assert.equal(f.run(`authId='z';JSON.stringify(myUnread().map(n=>n.id))`),'["n1"]','Zé (adm) recebe o de setores');
 assert.equal(f.run(`authId='g';JSON.stringify(myUnread().map(n=>n.id))`),'["n2"]','Gil só o dele');
 f.run(`openModal=x=>{globalThis.__m=x};document.querySelector=()=>null;view.page=startPage();showNotices()`);const m=f.run('__m');assert.match(m,/Aviso da gestão/);assert.match(m,/data-action="adm-ntc-ack" data-ids="n2"/);
 assert.match(f.run(`profile()`),/Avisos da gestão[\s\S]*Só Gil/);
 f.run(`srvSeen=new Set(['novidade-x','resumo:'+today()])`);assert.equal(f.run(`[...readSeen()].includes('novidade-x')`),true,'visto em outro aparelho');assert.equal(f.run('dayDue()'),false,'resumo já visto hoje em outro aparelho');
 f.run(`pushInfo.state='off';pushInfo.devices=1`);assert.equal(f.run('pushReach()'),true,'notificação chega em outro aparelho: novidade não repete')});

test('instalação nova começa sem catálogo e distingue uma lista salva vazia',()=>{
 const fresh=fixture(undefined,new Map(),false),legacy=fixture();
 assert.equal(fresh.run('JSON.stringify(initialConfig())'),'{"rooms":[],"tasks":[],"lists":[],"countItems":[]}');
 assert.equal(fresh.run('countItems().length'),0);
 assert.ok(legacy.run('countItems().length')>0);
 legacy.run("db.countItems=[];db.users[0].role='garcom'");
 assert.equal(legacy.run('countItems().length'),0);
 const empty=legacy.run('wHome()');
 assert.match(empty,/Contagem ainda sem itens/);
 assert.doesNotMatch(empty,/id="count-form"|NaN/);
});
test('estoque: o lançamento e a limpeza do rascunho respeitam a área selecionada',()=>{
 const f=fixture();
 stockSetup(f);
 f.run("stDraft().saida={agua:'3',papel:'2',copo:'8'};stById('copo').active=false;view.stStock='rec'");
 assert.equal(f.run("stPicked().map(x=>x.it.id).join()"),'agua');
 f.run("clearStockDraft('saida','rec');view.stStock='adm'");
 assert.equal(f.run("stPicked().map(x=>x.it.id).join()"),'papel');
 assert.equal(f.run("stHistoryRows(stMoves,'rec','ajuste').map(x=>x.id).join()"),'m0,m3');
 assert.equal(f.run("timeOf('2026-10-30T01:00:00Z')"),'22:00');
});
test('sincronização descarta uma leitura que termina depois da troca de sessão',async()=>{
 let finishEmails;
 const emails=new Promise(resolve=>{finishEmails=resolve});
 const f=fixture();
 f.c.emails=emails;
 f.run(`fetchAll=async table=>table==='profiles'?[{id:'u',name:'Anterior'}]:[];
  profileEmails=()=>emails;sb.from=()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{data:{rooms:[],tasks:[],lists:[]},version:1}})})})});`);
 const loaded=f.run('loadAll()');
 await new Promise(resolve=>setImmediate(resolve));
 f.run("authId='next';dataEpoch++;db.users=[{id:'next',name:'Atual'}]");
 finishEmails({});
 assert.equal(await loaded,false);
 assert.equal(f.run('db.users[0].id'),'next');
});
test('avisos automáticos aguardam o início e respeitam uma contagem em edição',()=>{
 const f=fixture();
 stockSetup(f);
 f.run("view.page='o-stock-out'");
 assert.equal(f.run('canShowAutomaticDialog()'),false);
 f.run("db.users[0].role='garcom';view.page='w-home';document.querySelector=()=>({dataset:{dirty:'1'}})");
 assert.equal(f.run('canShowAutomaticDialog()'),false);
 f.run("document.querySelector=()=>null");
 assert.equal(f.run('canShowAutomaticDialog()'),true);
});
test('o histórico de estoque separa as contagens físicas do Bar',()=>{
 const f=fixture();
 stockSetup(f);
 f.run("counts={[today()+':DIA']:{date:today(),shift:'DIA',waiter_name:'Garçom',items:[{name:'Água',qty:10}]}};view.stStock='all'");
 const all=f.run('oStockMoves()');
 assert.doesNotMatch(all,/Bar · contagem/);
 assert.match(all,/COPO/);
 f.run("view.stType='saida'");
 assert.doesNotMatch(f.run('oStockMoves()'),/Bar · contagem|balanço · /);
});

test('notificações: o teste exige um aparelho e falha ao desativar sem mudar o estado',async()=>{
 const f=fixture();
 await f.run("pushSub=async()=>null;sb.rpc=async()=>{throw Error('Não deveria chamar a API')};pushTest()");
 assert.match(f.run('notices.at(-1)'),/neste aparelho primeiro/);
 await f.run("pushInfo={state:'on'};pushSub=async()=>({endpoint:'https://push.example/1'});sb.rpc=async()=>({error:{message:'offline'}});pushDisable()");
 assert.equal(f.run('pushInfo.state'),'on');
 assert.match(f.run('notices.at(-1)'),/não foi possível desativar/i);
});
test('menu lateral recolhe setores e abre o setor da tela atual',()=>{
 const f=fixture();
 f.run("db.users[0].role='gestor';view.page='g-home'");
 assert.match(f.run('sideNav()'),/<details class="side-section" data-sector="Estoque">/);
 f.run("view.page='o-stock-items'");
 assert.match(f.run('sideNav()'),/<details class="side-section current" data-sector="Estoque" open>/);
 f.run("sideSections.open.delete('Estoque')");
 assert.match(f.run('sideNav()'),/<details class="side-section current" data-sector="Estoque">/);
});

test('pedido do Bar usa contagens antigas já gravadas no estoque e ignora conferências atuais',()=>{
 const f=fixture();stockSetup(f);
 f.run(`stById('agua').stock='bar';stById('agua').qty=14;view.stStock='bar';
  stMoves.push({...mv('legacy','agua','ajuste',14,-6,14,T),count_key:T+':DIA'});stIdx=null`);
 assert.equal(f.run(`stCalc(stById('agua'),0).loss`),16);
 assert.equal(f.run(`stCalc(stById('agua'),0).sug`),94);
 const pedido=f.run('stBuyText()');
 assert.match(pedido,/ÁGUA 500 ML: 105 UN/);
 f.run(`counts={[T+':NOITE']:{date:T,shift:'NOITE',items:[{name:'ÁGUA 500 ML',qty:1}]}}`);
 assert.equal(f.run('stBuyText()'),pedido);
 assert.match(f.run('oStockMoves()'),/Contagem antiga do Salão/);
 assert.match(f.run('oStockBuy()'),/Saldo do estoque/);
});
test('pedido sinaliza saldo negativo sem somar o déficit à previsão',()=>{
 const f=fixture();stockSetup(f);
 f.run(`stById('agua').qty=-20`);
 assert.equal(f.run(`stCalc(stById('agua'),0).status`),'conferir');
 assert.equal(f.run(`stCalc(stById('agua'),0).days`),0);
 assert.equal(f.run(`stCalc(stById('agua'),0).sug`),90);
});
test('auditoria da reposição: reposto pelas contagens × saída do depósito do Bar',()=>{const f=fixture();f.run(`db.users[0].role='gestor';var d=today(),y=addDays(d,-1);
 const mk=(date,k,ph,q)=>{const key=date+':'+k;counts[key]={key,date,shift:k.split(':')[0],phase:ph,waiter_name:'B',items:[{name:'AGUA 500ML',qty:q[0]},{name:'COCA LATA',qty:q[1]}]}};
 mk(y,'NOITE','saida',[30,20]);mk(d,'DIA:E','entrada',[48,24]);mk(d,'DIA','saida',[40,22]);mk(d,'NOITE:E','entrada',[46,24]);
 stItems=[{id:'a',stock:'bar',name:'AGUA 500ML'},{id:'c',stock:'bar',name:'COCA LATA'}];stLoadedAt=Date.now();
 stMoves=[{id:1,item_id:'a',type:'saida',qty:18,delta:-18,date:d},{id:2,item_id:'c',type:'saida',qty:4,delta:-4,date:d},{id:3,item_id:'c',type:'ajuste',delta:-3,date:d},{id:4,item_id:'a',type:'ajuste',delta:-42,date:d,count_key:'antiga'},{id:5,item_id:'c',type:'ajuste',delta:5,date:d}]`);
 const a=f.run('JSON.stringify(barAudit(7).list.filter(r=>["AGUA 500ML","COCA LATA"].includes(r.n)).map(r=>[r.n,r.rep,r.gone,r.dep,r.diff]))');
 // ÁGUA: repôs 18 (30→48) e 6 (40→46) = 24; saiu 18 → +6 na geladeira. COCA: repôs 4 + 2 = 6; saiu 4 + balanço 3 = 7 → 1 sumiu.
 assert.equal(a,JSON.stringify([['AGUA 500ML',24,0,18,6],['COCA LATA',6,0,7,-1]]));
 const html=f.run(`view.page='o-bar-audit';oBarAudit()`);assert.match(html,/Auditoria da reposição/);assert.match(html,/\+6 no Bar/);assert.match(html,/1 a menos no Bar/);assert.match(html,/2 passagens de turno/);
 f.run("openModal=h=>globalThis.auditDetail=h;barAuditDialog('AGUA 500ML')");
 assert.match(f.run('auditDetail'),/<td>24<\/td><td>18<\/td><td><i class="var alert">\+6<\/i>/);
 f.run("stMoves.push({id:6,item_id:'a',type:'saida',qty:6,date:y})");
 assert.equal(f.run("barAudit(7).list.find(r=>r.n==='AGUA 500ML').diff"),0);
 assert.equal(f.run("barAudit(7).list.find(r=>r.n==='AGUA 500ML').partial"),true);
 assert.match(f.run('oBarAudit()'),/Comparação parcial/);
 f.run("barAuditDialog('AGUA 500ML')");
 assert.match(f.run('auditDetail'),/<td>—<\/td><td>6<\/td><td>—<\/td>/);
});
test('auditoria do Bar não trata passagem sem saída anterior como reposição zero',()=>{
 const f=fixture();f.run(`db.users[0].role='gestor';db.countItems=['ÁGUA'];var d=today(),old=addDays(d,-2);
  counts[old+':NOITE']={date:old,shift:'NOITE',items:[{name:'ÁGUA',qty:5}]};
  counts[d+':DIA:E']={date:d,shift:'DIA',phase:'entrada',items:[{name:'ÁGUA',qty:20}]};
  stItems=[{id:'agua',stock:'bar',name:'ÁGUA'}];stMoves=[{type:'saida',item_id:'agua',qty:15,date:d}];stLoadedAt=Date.now();`);
 assert.equal(f.run("slotFlow(countOf(d,'DIA:E'),'ÁGUA')"),null);
 assert.equal(f.run('barAudit(7).list[0].diff'),null);
 assert.match(f.run('oBarAudit()'),/Sem comparação/);
 f.run(`db.barCfg={shifts:'day'};var y=addDays(d,-1);
  counts[y+':DIA']={date:y,shift:'DIA',items:[{name:'ÁGUA',qty:2}]};
  counts[y+':NOITE']={date:y,shift:'NOITE',items:[{name:'ÁGUA',qty:5}]};`);
 assert.equal(f.run("slotFlow(countOf(d,'DIA:E'),'ÁGUA').v"),15,'usa a saída do turno que operou naquele dia, mesmo após mudar a escala');
});
test('garçom: entrada e saída do turno, a entrada vem primeiro e orienta a saída depois de enviada',()=>{const f=fixture();f.run(`db.users[0].role='garcom';view.shift='DIA'`);
 let html=f.run('wHome()');assert.match(html,/phase-tab sel[^>]*data-phase="entrada"/);assert.match(html,/Primeiro reponha, depois conte/);
 f.run(`counts[countDay()+':DIA:E']={key:countDay()+':DIA:E',date:countDay(),shift:'DIA',phase:'entrada',waiter_id:authId,waiter_name:'B',team:[{id:authId,name:'B'}],items:countItems().map(name=>({name,qty:2})),created_at:new Date().toISOString()};view.phase=null`);
 html=f.run('wHome()');assert.match(html,/phase-tab sel[^>]*data-phase="saida"/);assert.match(html,/Faltam 29 itens/);
 f.run(`view.phase='entrada'`);html=f.run('wHome()');assert.match(html,/Contagem de entrada do dia enviada/);assert.match(html,/Ir para a saída/);
 f.run(`counts[countDay()+':NOITE']={key:countDay()+':NOITE',date:countDay(),shift:'NOITE',phase:'saida',waiter_id:'x',waiter_name:'Pedro',items:[],created_at:new Date().toISOString()};view.shift='NOITE';view.phase='entrada'`);
 assert.match(f.run('wHome()'),/A entrada da noite ficou sem contagem/)});

test('garçom escolhe o turno numa tela própria e confirma antes de contar',()=>{
 const f=fixture();f.run(`db.users[0].role='garcom';view.shiftOk=null;view.shiftPick=null;spHour=()=>9;var cd=[];confirmDialog=(t,b,l,cb)=>{cd.push([t,b,l]);globalThis.cdOk=cb}`);
 let html=f.run('wHome()');
 assert.match(html,/Qual é o seu turno\?/);assert.doesNotMatch(html,/count-form/);
 assert.match(html,/data-action="w-pick-ok" disabled/);assert.match(html,/Turno do dia[\s\S]*Pelo horário de agora/);
 // escolher não basta: precisa confirmar
 f.run(`view.shiftPick='DIA'`);html=f.run('wHome()');assert.match(html,/Confirmar: turno do dia/);assert.doesNotMatch(html,/count-form/);
 // confirmar o turno do horário entra direto na contagem, com o turno à vista e o botão de trocar
 f.run(`view.shiftOk=countDay();view.shift=view.shiftPick;view.shiftPick=null`);html=f.run('wHome()');
 assert.match(html,/Você está contando o[\s\S]*Turno do dia/);assert.match(html,/data-action="w-change-shift"/);assert.match(html,/count-form/);
 // na entrada, o aviso de repor antes de contar
 assert.match(html,/Primeiro reponha, depois conte/);
 // turno diferente do horário pede confirmação extra
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
 assert.match(src,/if\(k!==sug\)\{confirmDialog\(`Agora são/);
 // depois do dia virar, pede o turno de novo
 f.run(`view.shiftOk='2000-01-01'`);assert.match(f.run('wHome()'),/Qual é o seu turno\?/);
});
test('política de segurança da página cobre todos os scripts embutidos e bloqueia o resto',()=>{
 const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..');
 const page=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const meta=page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
 assert.ok(meta,'falta a política de segurança no index.html');
 const policy=meta[1];
 assert.ok(page.indexOf(meta[0])<page.indexOf('<script'),'a política precisa vir antes do primeiro script');
 for(const m of page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)){
  const h=crypto.createHash('sha256').update(m[1],'utf8').digest('base64');
  assert.ok(policy.includes(`'sha256-${h}'`),'script embutido mudou: rode node tools/versao.cjs');
 }
 assert.match(policy,/object-src 'none'/);assert.match(policy,/base-uri 'self'/);assert.doesNotMatch(policy,/script-src[^;]*'unsafe-inline'/);
 assert.match(page,/<meta name="referrer" content="no-referrer">/);
 assert.match(page,/supabase\.js" integrity="sha384-[^"]+" crossorigin="anonymous"/);
 // Atributos como onclick= seriam bloqueados pela política.
 for(const f of ['index.html','admin.js','estoque.js','avisos.js','reliability.js'])
  assert.doesNotMatch(fs.readFileSync(path.join(root,f),'utf8'),/<[a-z][^>]*\son(click|load|error|input|change|submit)=/i,f);
});
test('foto é convertida sem fetch de data: (a política de segurança bloqueia e a foto não salvava)',()=>{const src=require('fs').readFileSync(require('path').join(__dirname,'..','reliability.js'),'utf8');
 assert.doesNotMatch(src,/fetch\(dataUrl/);assert.match(src,/function dataUrlBlob\(u\)/);assert.match(src,/const blob=dataUrlBlob\(dataUrl\)/)});
test('nenhuma função do app tem nome de função do navegador (window.open quebrava impressão e anexos)',()=>{const fs=require('fs'),path=require('path');
 for(const f of ['index.html','admin.js','estoque.js','avisos.js','reliability.js','operation.js']){const src=fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  assert.doesNotMatch(src,/function (open|close|print|alert|confirm|prompt|fetch|find|stop|focus|blur|scroll|postMessage|setTimeout|getSelection)\s*\(/,f)}});
test('cópia opaca guardada não derruba o app (SRI): service worker ignora e a página tenta a biblioteca de novo',()=>{const fs=require('fs'),path=require('path'),sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 assert.match(sw,/saved\.type==='opaque'&&req\.mode!=='no-cors'/);assert.doesNotMatch(sw,/APP_CACHE='gav-app-v1'/);
 assert.match(html,/function loadSupabaseAgain\(\)/);assert.match(html,/async function boot\(\)\{if\(!sb&&SUPABASE_URL&&SUPABASE_KEY&&await loadSupabaseAgain\(\)\)/);
 const tag=html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/[^"]+)" integrity="([^"]+)"/);assert.ok(html.includes(`sc.src='${tag[1]}?r='`)&&html.includes(`sc.integrity='${tag[2]}'`),'mesma versão e integridade')});

test('tempo real: contagem que muda não recarrega o resto; falha mantém o que faltou',async()=>{const f=fixture();
 f.run(`var calls=[];busy=()=>false;loadAll=async()=>{calls.push('tudo')};loadCounts=async()=>{calls.push('contagem:'+needsTable('adm_items'));if(globalThis.boom)throw new Error('offline')}`);
 f.run(`dirtyTables=new Set()`);await f.run('refresh()');assert.equal(f.run('calls.length'),0,'nada mudou, nada recarrega');
 f.run(`markDirty('gav_seen');markDirty('count_progress')`);await f.run('refresh()');assert.equal(f.run('calls.join()'),'contagem:false');
 f.run(`calls=[];markDirty('records')`);await f.run('refresh()');assert.equal(f.run('calls.join()'),'tudo,contagem:false');
 f.run(`calls=[];boom=true;markDirty('counts')`);await f.run('refresh()');f.run('calls=[];boom=false');await f.run('refresh()');assert.equal(f.run('calls.join()'),'tudo,contagem:true','depois da falha recarrega tudo')});
test('duas pessoas editando o mesmo registro: cada uma só leva o que mudou',()=>{const f=fixture();
 const r=JSON.parse(f.run(`JSON.stringify(mergeChanges({a:1,b:1,c:null},{a:2,b:1},{a:1,b:9,c:7,d:4}))`));assert.deepEqual(r,{a:2,b:9,c:7,d:4})});
test('caixa: mudar o valor fixo não altera o que já passou',()=>{const f=fixture();
 f.run(`view.month='2026-11';adm=[{id:'cx',kind:'caixa',data:{name:'C',teams:[{id:'e',name:'E',amount:500,opening:300}]}}]`);
 const src=adminJs.match(/teams\.map\(t=>\[t\.id,Number\(t\.opening\?\?t\.amount\?\?0\)\]\)/);assert.ok(src)});
test('estoque: o lápis acha lançamento de mês antigo',()=>{const f=fixture();f.run(`stMonthCache={'2026-01':{rows:[{id:'velho'}]}}`);assert.equal(f.run(`stFindMove('velho')?.id`),'velho')});
test('contagem de entrada nunca é reenviada como saída',()=>{assert.match(main,/ph!=='entrada'&&\/PGRST202/);assert.doesNotMatch(main,/`\\\$\{error/)});

test('tempo real: uma limpeza marcada busca só aquela linha; linha apagada some; edição em andamento não é tocada',async()=>{
 const asked=[];const f=fixture({from:t=>({select(){return this},in(_,ks){asked.push([t,...ks]);return Promise.resolve({data:ks.filter(k=>k!=='some').map(k=>({key:k,data:{date:'2026-12-01',status:'done'}})),error:null})}})});
 f.run(`var full=0;busy=()=>false;loadAll=async()=>{full++};loadCounts=async()=>{};db.records={some:{status:'done'},fica:{status:'done'}};synced=snapshot();dirtyTables=new Set();markDirty('records','nova');markDirty('records','some')`);
 await f.run('refresh()');assert.deepEqual(asked,[['records','nova','some']]);assert.equal(f.run('full'),0);assert.equal(f.run(`Object.keys(db.records).sort().join()`),'fica,nova');assert.equal(f.run('hasChanges(changesBetween(snapshot(),synced))'),false,'nada fica pendente');
 f.run(`markDirty('records','x');markDirty('app_state')`);await f.run('refresh()');assert.equal(f.run('full'),1,'programação mudou: recarrega tudo');
 f.run(`markDirty('records')`);await f.run('refresh()');assert.equal(f.run('full'),2,'sem a chave: recarrega tudo')});

test('turno da noite que passa da meia-noite: até as 2h a contagem ainda é do dia anterior',()=>{const f=fixture();
 const at=iso=>f.run(`{const R=globalThis.__D||(globalThis.__D=Date),t=R.parse('${iso}');Date=class extends R{constructor(...a){a.length?super(...a):super(t)}static now(){return t}}}`);
 for(const [iso,day,cal,shift] of [['2026-12-28T23:00:00-03:00','2026-12-28','2026-12-28','NOITE'],['2026-12-29T00:30:00-03:00','2026-12-28','2026-12-29','NOITE'],['2026-12-29T01:59:59-03:00','2026-12-28','2026-12-29','NOITE'],['2026-12-29T02:00:00-03:00','2026-12-29','2026-12-29','DIA'],['2026-12-29T15:00:00-03:00','2026-12-29','2026-12-29','NOITE']]){
  at(iso);assert.equal(f.run('countDay()'),day,iso);assert.equal(f.run('today()'),cal,iso);assert.equal(f.run('shiftByClock()'),shift,iso)}
 at('2026-12-28T23:00:00-03:00');f.run(`db.users[0].role='garcom';counts={};view.shiftOk=countDay();view.shift='NOITE';view.phase='saida';counts['2026-12-28:NOITE:E']={key:'2026-12-28:NOITE:E',date:'2026-12-28',shift:'NOITE',phase:'entrada',waiter_id:authId,waiter_name:'B',team:[],items:[],created_at:new Date().toISOString()};saveCountDraft('NOITE',{[countItems()[0]]:7})`);
 at('2026-12-29T00:30:00-03:00');const html=f.run('wHome()');assert.match(html,/id="count-form" data-shift="NOITE"/,'continua na saída da noite');assert.match(html,/value="7"/,'rascunho mantido');assert.match(html,/Até as 2h/);
 at('2026-12-29T02:00:00-03:00');assert.match(f.run('wHome()'),/Qual é o seu turno/)});
test('contagem do Bar: nenhuma tela mistura o dia do calendário com o dia da contagem',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),adminSrc=fs.readFileSync(path.join(__dirname,'../admin.js'),'utf8');
 for(const n of ['wHome','shiftPicker','shiftState','defaultPhase','sendCount','gCounts','exportCounts','zeroItems','countsToday']){const src=html.split('\n').find(l=>l.includes('function '+n+'('));assert.ok(src,n);assert.doesNotMatch(src,/today\(\)/,n)}
 const i=adminSrc.indexOf("if(a==='adm-night-to-day')");assert.doesNotMatch(adminSrc.slice(i,adminSrc.indexOf("if(a==='adm-count-item')",i)),/today\(\)/)});
