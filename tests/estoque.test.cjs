const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'..');
test('banco: estoque (itens, baixas, entradas, contagem, saldo e permissões)',async t=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema extensions;
 create table auth.users(id uuid primary key,email text,encrypted_password text,updated_at timestamptz,email_confirmed_at timestamptz);
 create table auth.identities(user_id uuid,provider text,identity_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;grant usage on schema public to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,created_at timestamptz default now());
 alter table storage.objects enable row level security;create publication supabase_realtime;
 alter default privileges in schema public grant all on tables to anon, authenticated;
 alter default privileges in schema public grant execute on functions to anon, authenticated;`);
 for(const f of ['schema.sql','reliability.sql','equipe.sql','administrativo.sql','estoque.sql','estoque.sql'])await db.exec(fs.readFileSync(path.join(root,'supabase',f),'utf8'));
 const ids={gestor:'d1111111-1111-4111-8111-111111111111',analista:'d2222222-2222-4222-8222-222222222222',contratos:'d3333333-3333-4333-8333-333333333333',garcom:'d4444444-4444-4444-8444-444444444444',asg:'d5555555-5555-4555-8555-555555555555'};
 for(const [k,id] of Object.entries(ids)){await db.query('insert into auth.users(id,email) values($1,$2)',[id,k+'@x']);await db.query('insert into profiles(id,name,email,role) values($1,$2,$3,$4)',[id,k[0].toUpperCase()+k.slice(1)+' Silva',k+'@x',k])}
 const as=async id=>{await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[id]);await db.exec('set role authenticated')};
 const owner=async()=>{await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub','',false)`)};
 const q=async(s,p)=>(await db.query(s,p)).rows;
 const qty=async id=>{await owner();return Number((await q('select qty from stock_items where id=$1',[id]))[0].qty)};
 let agua,papel;
 await t.test('só a gestão cadastra item; o saldo não é digitado',async()=>{
  await as(ids.gestor);[agua]=await q(`insert into stock_items(stock,name,unit,qty) values('bar','  AGUA MINERAL   500 ML ','un',999) returning *`);
  assert.equal(agua.name,'AGUA MINERAL 500 ML');assert.equal(agua.unit,'UN');assert.equal(Number(agua.qty),0,'saldo começa em zero');
  [papel]=await q(`insert into stock_items(stock,name,unit) values('limp','PAPEL TOALHA','PC') returning *`);
  await q(`update stock_items set qty=500,min_qty=10 where id=$1`,[agua.id]);assert.equal(await qty(agua.id),0,'editar não muda o saldo');
  await as(ids.gestor);await assert.rejects(()=>q(`insert into stock_items(stock,name) values('bar','agua mineral 500 ml')`),/duplicate|unique/,'nome repetido no mesmo estoque');
  await as(ids.analista);await assert.rejects(()=>q(`insert into stock_items(stock,name) values('bar','X')`),/row-level security/);
  await q(`update stock_items set name='Mudado' where id=$1`,[agua.id]);await owner();assert.equal((await q('select name from stock_items where id=$1',[agua.id]))[0].name,'AGUA MINERAL 500 ML','analista não edita item')});
 await t.test('contagem e entrada da gestão; baixa do administrativo; saldo calculado pelo banco',async()=>{
  await as(ids.gestor);let [m]=await q(`insert into stock_moves(item_id,type,qty,note) values($1,'ajuste',37,'Saldo inicial') returning *`,[agua.id]);assert.equal(Number(m.delta),37);assert.equal(await qty(agua.id),37);
  await as(ids.gestor);[m]=await q(`insert into stock_moves(item_id,type,qty,price) values($1,'entrada',100,2.5) returning *`,[agua.id]);assert.equal(Number(m.balance),137);
  await as(ids.analista);[m]=await q(`insert into stock_moves(item_id,type,qty,to_whom,created_by,created_by_name,delta) values($1,'saida',12,'Bar da piscina',$2,'Forjado',500) returning *`,[agua.id,ids.gestor]);
  assert.equal(m.created_by,ids.analista);assert.equal(m.created_by_name,'Analista Silva');assert.equal(Number(m.delta),-12,'variação calculada pelo banco');assert.equal(await qty(agua.id),125);
  await as(ids.contratos);await q(`insert into stock_moves(item_id,type,qty) values($1,'saida',5)`,[papel.id]);assert.equal(await qty(papel.id),-5,'baixa maior que o saldo fica negativa (pede contagem)');
  await as(ids.gestor);[m]=await q(`insert into stock_moves(item_id,type,qty) values($1,'ajuste',120) returning *`,[agua.id]);assert.equal(Number(m.delta),-5,'contagem mostra a diferença');assert.equal(await qty(agua.id),120)});
 await t.test('administrativo registra baixas e entradas, com restrição de datas e acesso',async()=>{
  await as(ids.analista);{const b=await qty(agua.id);await as(ids.analista);const [en]=await q(`insert into stock_moves(item_id,type,qty) values($1,'entrada',10) returning id`,[agua.id]);assert.equal(await qty(agua.id),b+10,'administrativo registra entrada');
   await as(ids.analista);await q(`update stock_moves set qty=6 where id=$1`,[en.id]);assert.equal(await qty(agua.id),b+6,'corrige a própria entrada');await as(ids.analista);await q('delete from stock_moves where id=$1',[en.id]);assert.equal(await qty(agua.id),b);await as(ids.analista)}
  await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty) values($1,'ajuste',0)`,[agua.id]),/row-level|Só a gestão/);
  await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty,date) values($1,'saida',1,gav_today()+1)`,[agua.id]),/futuro/);
  await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty,date) values($1,'saida',1,gav_today()-10)`,[agua.id]),/últimos 3 dias/);
  await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty) values($1,'saida',0)`,[agua.id]),/quantidade/);
  await q(`insert into stock_moves(item_id,type,qty,date) values($1,'saida',1,gav_today()-2)`,[agua.id]);
  for(const k of ['garcom','asg']){await as(ids[k]);assert.equal((await q('select count(*)::int n from stock_items'))[0].n,0,k+' não vê o estoque');await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty) values($1,'saida',1)`,[agua.id]),/row-level|não lança/)}
  await owner();await db.exec('set role anon');await assert.rejects(()=>q('select * from stock_moves'),/permission denied/);await owner()});
 await t.test('corrigir e desfazer: quem deu a baixa mexe na própria por 3 dias; a gestão em qualquer uma',async()=>{
  const before=await qty(agua.id);await as(ids.analista);const [m]=await q(`insert into stock_moves(item_id,type,qty) values($1,'saida',3) returning id`,[agua.id]);assert.equal(await qty(agua.id),before-3);
  await as(ids.contratos);assert.equal((await q('select id from stock_moves where id=$1',[m.id])).length,0,'colega não vê o lançamento');await q('delete from stock_moves where id=$1',[m.id]);assert.equal(await qty(agua.id),before-3,'colega não desfaz');
  // Corrigir: quem lançou muda a quantidade, para quem e a observação; o saldo acompanha.
  await as(ids.analista);let [ed]=await q(`update stock_moves set qty=5,to_whom='Kids',note=' trocado ' where id=$1 returning *`,[m.id]);
  assert.equal(Number(ed.delta),-5);assert.equal(ed.to_whom,'Kids');assert.equal(ed.note,'trocado');assert.equal(ed.edited_by_name,'Analista Silva');assert.equal(await qty(agua.id),before-5,'saldo corrigido');
  await assert.rejects(()=>q(`update stock_moves set qty=0 where id=$1`,[m.id]),/quantidade/);
  await assert.rejects(()=>q(`update stock_moves set type='entrada' where id=$1`,[m.id]),/permission denied|Só dá para corrigir/,'tipo e item não mudam');
  await assert.rejects(()=>q(`update stock_moves set item_id=$2 where id=$1`,[m.id,papel.id]),/permission denied|Só dá para corrigir/);
  await as(ids.contratos);assert.equal((await q(`update stock_moves set qty=1 where id=$1 returning id`,[m.id])).length,0,'colega não corrige');assert.equal(await qty(agua.id),before-5);
  await as(ids.analista);await q('delete from stock_moves where id=$1',[m.id]);assert.equal(await qty(agua.id),before,'saldo volta');
  // Depois de 3 dias, só a gestão corrige ou desfaz.
  await as(ids.analista);const [old]=await q(`insert into stock_moves(item_id,type,qty,date) values($1,'saida',2,gav_today()-3) returning id`,[agua.id]);
  await owner();await db.exec(`alter table stock_moves disable trigger user;update stock_moves set created_at=now()-interval '5 days' where id='${old.id}';alter table stock_moves enable trigger user;`);
  await as(ids.analista);assert.equal((await q(`update stock_moves set qty=1 where id=$1 returning id`,[old.id])).length,0);assert.equal((await q(`delete from stock_moves where id=$1 returning id`,[old.id])).length,0);
  await as(ids.gestor);await q(`update stock_moves set qty=1 where id=$1`,[old.id]);assert.equal(await qty(agua.id),before,'baixa antiga, antes do balanço de hoje: o balanço já contou; o saldo não muda');await q('delete from stock_moves where id=$1',[old.id]);assert.equal(await qty(agua.id),before);
  await as(ids.gestor);const [cnt]=await q(`insert into stock_moves(item_id,type,qty) values($1,'ajuste',$2) returning id`,[agua.id,before]);await assert.rejects(()=>q(`update stock_moves set qty=1 where id=$1`,[cnt.id]),/desfaça e faça de novo/);await q(`update stock_moves set note='ok' where id=$1`,[cnt.id]);
  await as(ids.gestor);const [e]=await q(`insert into stock_moves(item_id,type,qty) values($1,'entrada',10) returning id`,[agua.id]);await q('delete from stock_moves where id=$1',[e.id]);assert.equal(await qty(agua.id),before);
  await as(ids.gestor);await assert.rejects(()=>q('delete from stock_items where id=$1',[agua.id]),/foreign key|violates/,'item com histórico não se apaga (desativa)')});
 await t.test('saldo refeito em ordem de data: baixa com data anterior ao balanço não desconta de novo',async()=>{
  await as(ids.gestor);const [it]=await q(`insert into stock_items(stock,name,unit) values('adm','CANETA','UN') returning id`);
  await q(`insert into stock_moves(item_id,type,qty,date) values($1,'ajuste',50,gav_today()-5)`,[it.id]);
  await q(`insert into stock_moves(item_id,type,qty,date) values($1,'ajuste',40,gav_today()-1)`,[it.id]);assert.equal(await qty(it.id),40);
  await as(ids.gestor);const [late]=await q(`insert into stock_moves(item_id,type,qty,date) values($1,'saida',4,gav_today()-3) returning id`,[it.id]);
  assert.equal(await qty(it.id),40,'balanço de ontem já contou: saldo continua 40');
  await owner();let rows=await q(`select type,delta,balance from stock_moves where item_id=$1 order by date,created_at`,[it.id]);
  assert.deepEqual(rows.map(r=>[r.type,Number(r.delta),Number(r.balance)]),[['ajuste',50,50],['saida',-4,46],['ajuste',-6,40]],'a diferença do balanço passa a ser só o que sumiu sem baixa');
  await as(ids.gestor);await q(`insert into stock_moves(item_id,type,qty) values($1,'saida',5)`,[it.id]);assert.equal(await qty(it.id),35,'baixa de hoje, depois do balanço: desconta');
  await q('delete from stock_moves where id=$1',[late.id]);assert.equal(await qty(it.id),35,'desfazer a baixa antiga também não mexe no saldo de hoje')});
 await t.test('cadastro atômico com saldo inicial e bloqueio de lançamentos em itens desativados',async()=>{
  await as(ids.analista);
  await assert.rejects(()=>q("select gav_stock_create_item('adm','ITEM TESTE','UN',null,3)"),/Só a gestão/);
  await as(ids.gestor);
  await assert.rejects(()=>q("select gav_stock_create_item('adm','ITEM TESTE','UN',null,1000000)"),/Saldo inicial inválido/);
  assert.equal((await q("select id from stock_items where name='ITEM TESTE'")).length,0);
  const [row]=await q("select gav_stock_create_item('adm','ITEM TESTE','UN',null,3.5) as id");
  assert.equal(await qty(row.id),3.5);
  assert.equal((await q('select note from stock_moves where item_id=$1',[row.id]))[0].note,'Saldo inicial');
  await as(ids.gestor);await q('update stock_items set active=false where id=$1',[row.id]);
  await as(ids.analista);
  await assert.rejects(()=>q("insert into stock_moves(item_id,type,qty) values($1,'entrada',2)",[row.id]),/desativado/);
  assert.equal(await qty(row.id),3.5);
 });
 await t.test('Bar: contagem dos garçons é o balanço; baixa e entrada do administrativo convivem sem contar duas vezes',async()=>{
  await owner();const T=(await q('select gav_today() t'))[0].t;const day=n=>{const d=new Date(T);d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};
  const cnt=async(key,date,shift,at,items)=>{await owner();await q(`insert into counts(key,date,shift,waiter_id,waiter_name,items,created_at) values($1,$2,$3,$4,'Garcom Silva',$5,$6)
    on conflict (key) do update set items=excluded.items`,[key,date,shift,ids.garcom,JSON.stringify(items),at])};
  const bar=async n=>{await owner();return (await q(`select * from stock_items where stock='bar' and name=$1`,[n]))[0]};
  await cnt('c1',day(-2),'DIA',day(-2)+'T15:00:00Z',[{name:'SUCO UVA',qty:50}]);
  let it=await bar('SUCO UVA');assert.ok(it,'item do Bar criado pela contagem');assert.equal(await qty(it.id),50,'contagem fixa o saldo');
  await as(ids.analista);await q(`insert into stock_moves(item_id,type,qty,to_whom,date) values($1,'saida',5,'Evento',$2)`,[it.id,day(-1)]);assert.equal(await qty(it.id),45,'baixa do administrativo no Bar');
  await as(ids.analista);await q(`insert into stock_moves(item_id,type,qty,date) values($1,'entrada',24,$2)`,[it.id,day(-1)]);assert.equal(await qty(it.id),69);
  await owner();await db.exec(`alter table stock_moves disable trigger user;update stock_moves set created_at='${day(-1)}T12:00:00Z' where count_key is null and item_id='${it.id}';alter table stock_moves enable trigger user;`);
  await cnt('c2',day(-1),'NOITE',day(-1)+'T23:00:00Z',[{name:'SUCO UVA',qty:60,in:24}]);
  assert.equal(await qty(it.id),60,'contagem seguinte fixa o saldo de novo');
  let ms=await q(`select type,qty,delta,count_key from stock_moves where item_id=$1 order by date,created_at`,[it.id]);
  assert.equal(ms.filter(m=>m.type==='entrada').length,1,'reposição já lançada pelo adm não entra de novo');
  assert.deepEqual(ms.map(m=>[m.type,Number(m.delta)]),[['ajuste',50],['saida',-5],['entrada',24],['ajuste',-9]],'balanço: 50 − 5 + 24 = 69 esperado; contou 60 → sumiram 9 no salão (não 14)');
  await cnt('c2',day(-1),'NOITE',day(-1)+'T23:00:00Z',[{name:'SUCO UVA',qty:58,in:30}]);
  ms=await q(`select type,qty from stock_moves where item_id=$1 and count_key='c2' order by created_at`,[it.id]);
  assert.deepEqual(ms.map(m=>[m.type,Number(m.qty)]),[['entrada',6],['ajuste',58]],'correção da contagem refaz: chegou 30, o adm lançou 24 → entra 6');assert.equal(await qty(it.id),58);
  const [cm]=await q(`select id from stock_moves where count_key='c2' and type='ajuste'`);
  await as(ids.gestor);await assert.rejects(()=>q(`update stock_moves set note='x' where id=$1`,[cm.id]),/contagem dos garçons/);
  assert.equal((await q(`delete from stock_moves where id=$1 returning id`,[cm.id])).length,0,'lançamento da contagem não se apaga à mão');
  await owner();await q(`delete from counts where key='c2'`);assert.equal(await qty(it.id),69,'contagem apagada: volta ao que era');
  await as(ids.gestor);await q(`select gav_stock_bar_sync($1)`,[JSON.stringify([{name:'SUCO UVA',grp:'Bebidas'},{name:'AGUA TONICA',grp:'Bebidas'}])]);
  assert.equal((await bar('AGUA TONICA')).active,true);assert.equal((await bar('SUCO UVA')).grp,'Bebidas');
  await as(ids.gestor);await q(`select gav_stock_bar_sync($1)`,[JSON.stringify([{name:'SUCO UVA'}])]);assert.equal((await bar('AGUA TONICA')).active,false,'saiu da lista: desativa');
  await owner();await db.exec('alter table app_state disable trigger user');await q(`insert into app_state(id,data) values(1,'{"countRenames":{"SUCO UVA":"SUCO DE UVA 1L"}}') on conflict (id) do update set data=app_state.data||excluded.data`);await db.exec('alter table app_state enable trigger user');
  await as(ids.gestor);await q(`select gav_stock_bar_sync($1)`,[JSON.stringify([{name:'SUCO DE UVA 1L'}])]);assert.equal((await bar('SUCO DE UVA 1L')).id,it.id,'renomear leva o histórico');
  await cnt('c3',day(0),'DIA',day(0)+'T15:00:00Z',[{name:'SUCO UVA',qty:40}]);assert.equal(await bar('SUCO UVA'),undefined,'contagem antiga com o nome velho vai para o item renomeado');assert.equal(await qty(it.id),40)});
 await t.test('quem faz o balanço do Bar segue a configuração de cada turno',async()=>{
  const setCfg=async cfg=>{await owner();await db.exec('alter table app_state disable trigger user');await q(`insert into app_state(id,data) values(1,jsonb_build_object('barCfg',$1::jsonb)) on conflict (id) do update set data=app_state.data||jsonb_build_object('barCfg',$1::jsonb)`,[JSON.stringify(cfg)]);await db.exec('alter table app_state enable trigger user')};
  const prog=async(id,sh='DIA')=>{await as(id);return q(`select gav_count_progress($1,'[{"name":"SUCO DE UVA 1L","qty":3}]'::jsonb)`,[sh])};
  await setCfg({countBy:'adm'});await assert.rejects(()=>prog(ids.garcom),/não está liberado/,'configuração antiga: só o administrativo');await prog(ids.analista);
  await as(ids.analista);assert.ok((await q(`select key from count_progress`)).length>0,'administrativo vê o andamento');
  await owner();await q('delete from count_progress');
  await setCfg({shifts:'both',who:{DIA:'adm',NOITE:'garcom'}});await prog(ids.gestor,'DIA');await owner();await q('delete from count_progress');
  await assert.rejects(()=>prog(ids.garcom,'DIA'),/não está liberado/,'dia é do administrativo');await prog(ids.analista,'DIA');
  await assert.rejects(()=>prog(ids.analista,'NOITE'),/não está liberado/,'noite é dos garçons');await assert.rejects(()=>prog(ids.gestor,'NOITE'),/não está liberado/,'gestão não faz o turno dos garçons');await prog(ids.garcom,'NOITE');
  await as(ids.garcom);assert.ok((await q(`select key from count_progress`)).length>0,'garçom responsável por um turno vê o andamento de hoje');
  await setCfg({shifts:'day',who:{DIA:'adm',NOITE:'garcom'}});await assert.rejects(()=>prog(ids.garcom,'NOITE'),/não está liberado/,'turno desligado não tem balanço');
  await setCfg({shifts:'both',who:{DIA:'garcom',NOITE:'garcom'},countBy:null});await assert.rejects(()=>prog(ids.analista),/não está liberado/);await owner();await q('delete from count_progress')});
 await t.test('estoque desligado para a pessoa: não vê, não lança e não faz o balanço do Bar',async()=>{
  await owner();const [it]=await q(`select id from stock_items where stock<>'bar' and active limit 1`);
  await owner();await q(`update profiles set adm_modules=array['notas','sem-estoque'] where id=$1`,[ids.analista]);
  await as(ids.analista);assert.equal((await q('select id from stock_items')).length,0,'não vê os itens');
  await as(ids.analista);await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty) values($1,'saida',1)`,[it.id]));
  await owner();await db.exec('alter table app_state disable trigger user');await q(`insert into app_state(id,data) values(1,'{"barCfg":{"who":{"DIA":"adm","NOITE":"adm"}}}') on conflict (id) do update set data=app_state.data||excluded.data`);await db.exec('alter table app_state enable trigger user');
  await as(ids.analista);await assert.rejects(()=>q(`select gav_count_progress('DIA','[]'::jsonb)`),/não está liberado/,'sem estoque não faz o balanço do Bar');
  await owner();await q(`update profiles set adm_modules=null where id=$1`,[ids.analista]);
  await as(ids.analista);await q(`insert into stock_moves(item_id,type,qty) values($1,'saida',1)`,[it.id]);
  await owner();await db.exec('alter table app_state disable trigger user');await q(`update app_state set data=data-'barCfg' where id=1`);await db.exec('alter table app_state enable trigger user')});
 await t.test('prazo do pedido por estoque: a gestão define, o administrativo só lê',async()=>{
  await as(ids.gestor);await q(`insert into stock_config(stock,cover_days) values('bar',50) on conflict (stock) do update set cover_days=excluded.cover_days`);
  await as(ids.analista);assert.equal((await q(`select cover_days from stock_config where stock='bar'`))[0].cover_days,50);await assert.rejects(()=>q(`insert into stock_config(stock,cover_days) values('adm',10)`),/row-level/);
  await as(ids.gestor);await assert.rejects(()=>q(`insert into stock_config(stock,cover_days) values('adm',500)`),/check/)});
 }finally{await db.close()}
});
