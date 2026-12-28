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
  await as(ids.gestor);[agua]=await q(`insert into stock_items(stock,name,unit,qty) values('adm','  AGUA MINERAL   500 ML ','un',999) returning *`);
  assert.equal(agua.name,'AGUA MINERAL 500 ML');assert.equal(agua.unit,'UN');assert.equal(Number(agua.qty),0,'saldo começa em zero');
  [papel]=await q(`insert into stock_items(stock,name,unit) values('limp','PAPEL TOALHA','PC') returning *`);
  await q(`update stock_items set qty=500,min_qty=10 where id=$1`,[agua.id]);assert.equal(await qty(agua.id),0,'editar não muda o saldo');
  await as(ids.gestor);await assert.rejects(()=>q(`insert into stock_items(stock,name) values('adm','agua mineral 500 ml')`),/duplicate|unique/,'nome repetido no mesmo estoque');
  await as(ids.analista);await assert.rejects(()=>q(`insert into stock_items(stock,name) values('adm','X')`),/row-level security/);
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
  const [balance]=await q(`insert into stock_moves(item_id,type,qty) values($1,'ajuste',0) returning id`,[papel.id]);
  assert.equal(await qty(papel.id),0);
  await as(ids.analista);assert.equal((await q('delete from stock_moves where id=$1 returning id',[balance.id])).length,1);
  assert.equal(await qty(papel.id),-5);
  await as(ids.analista);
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
 await t.test('Bar: catálogo compartilhado com quantidades e históricos independentes',async()=>{
  const catalog=async (items,groups={},renames={})=>{
   await owner();
   const cfg={rooms:[],tasks:[],lists:[],countItems:items,countGroups:groups,countRenames:renames};
   await q(`insert into app_state(id,data) values(1,$1) on conflict(id) do update
    set data=excluded.data,version=app_state.version+1`,[JSON.stringify(cfg)]);
  };
  const bar=async n=>{await owner();return (await q("select * from stock_items where stock='bar' and name=$1",[n]))[0]};
  await catalog(['SUCO UVA','ÁGUA TÔNICA'],{'SUCO UVA':'Bebidas'});
  const it=await bar('SUCO UVA');assert.equal(it.grp,'Bebidas');assert.equal(Number(it.qty),0);
  await as(ids.gestor);
  await assert.rejects(()=>q("insert into stock_items(stock,name) values('bar','OUTRO')"),/lista compartilhada/);
  await assert.rejects(()=>q("update stock_items set name='OUTRO' where id=$1",[it.id]),/lista compartilhada/);
  await as(ids.analista);
  await q("insert into stock_moves(item_id,type,qty,date) values($1,'ajuste',60,gav_today()-3)",[it.id]);
  await owner();
  // Simula um balanço já gravado pela integração anterior.
  await db.exec('alter table stock_moves disable trigger stock_moves_apply');
  const [legacy]=await q(`insert into stock_moves(item_id,type,qty,delta,balance,date,created_by,created_by_name,count_key)
    values($1,'ajuste',50,-10,50,gav_today()-2,$2,'Garcom Silva','contagem-antiga') returning id`,[it.id,ids.garcom]);
  await db.exec('alter table stock_moves enable trigger stock_moves_apply');
  assert.equal(await qty(it.id),50);
  await as(ids.gestor);
  assert.equal(Number((await q('select delta from stock_moves where id=$1',[legacy.id]))[0].delta),-10);
  assert.equal((await q("update stock_moves set note='teste' where id=$1 returning id",[legacy.id])).length,0);
  assert.equal((await q('delete from stock_moves where id=$1 returning id',[legacy.id])).length,0);
  await as(ids.garcom);
  assert.equal((await q('select id from stock_moves where id=$1',[legacy.id])).length,0);
  await as(ids.analista);
  await q("insert into stock_moves(item_id,type,qty) values($1,'entrada',24)",[it.id]);
  await q("insert into stock_moves(item_id,type,qty) values($1,'saida',5)",[it.id]);
  assert.equal(await qty(it.id),69);
  await owner();
  await q(`insert into counts(key,date,shift,waiter_id,waiter_name,items)
    values('freezer-test',gav_count_day(),'DIA',$1,'Garcom Silva','[{"name":"SUCO UVA","qty":12}]')`,[ids.garcom]);
  await q(`update counts set items='[{"name":"SUCO UVA","qty":16}]' where key='freezer-test'`);
  assert.equal(await qty(it.id),69);
  assert.equal((await q("select count(*)::int as n from stock_moves where count_key='freezer-test'"))[0].n,0);
  assert.equal((await q('select count(*)::int as n from stock_moves where item_id=$1',[it.id]))[0].n,4);
  await catalog(['SUCO DE UVA 1L'],{}, {'SUCO UVA':'SUCO DE UVA 1L'});
  const renamed=await bar('SUCO DE UVA 1L');
  assert.equal(renamed.id,it.id);assert.equal(Number(renamed.qty),69);
  assert.equal((await bar('ÁGUA TÔNICA')).active,false);
  await q("delete from counts where key='freezer-test'");
  assert.equal(await qty(it.id),69);
  await db.exec(fs.readFileSync(path.join(root,'supabase/estoque.sql'),'utf8'));
  assert.equal((await bar('ÁGUA TÔNICA')).active,false);
  assert.equal(await qty(it.id),69);
 });
 await t.test('contagem do Bar: só os garçons, nos turnos ligados',async()=>{
  const setCfg=async cfg=>{await owner();await db.exec('alter table app_state disable trigger user');await q(`insert into app_state(id,data) values(1,jsonb_build_object('barCfg',$1::jsonb)) on conflict (id) do update set data=app_state.data||jsonb_build_object('barCfg',$1::jsonb)`,[JSON.stringify(cfg)]);await db.exec('alter table app_state enable trigger user')};
  const prog=async(id,sh='DIA')=>{await as(id);return q(`select gav_count_progress($1,'[{"name":"SUCO DE UVA 1L","qty":3}]'::jsonb)`,[sh])};
  await setCfg({countBy:'adm',who:{DIA:'adm',NOITE:'adm'}});await prog(ids.garcom);await owner();await q('delete from count_progress');
  for(const k of ['analista','gestor'])await assert.rejects(()=>prog(ids[k]),/não está liberado/,k+' não faz a contagem dos garçons');
  await setCfg({shifts:'day'});await assert.rejects(()=>prog(ids.garcom,'NOITE'),/não tem contagem/,'turno desligado não tem contagem');await prog(ids.garcom,'DIA');
  await setCfg({shifts:'both'});await owner();await q('delete from count_progress')});
 await t.test('estoque desligado para a pessoa: não vê, não lança e não faz o balanço do Bar',async()=>{
  await owner();const [it]=await q(`select id from stock_items where stock<>'bar' and active limit 1`);const [b]=await q(`select id from stock_items where stock='bar' and active limit 1`);
  await owner();await q(`update profiles set adm_modules=array['notas','sem-estoque'] where id=$1`,[ids.analista]);
  await as(ids.analista);assert.equal((await q('select id from stock_items')).length,0,'não vê os itens');
  await as(ids.analista);await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty) values($1,'saida',1)`,[it.id]));
  await as(ids.analista);await assert.rejects(()=>q(`insert into stock_moves(item_id,type,qty) values($1,'ajuste',1)`,[b.id]),undefined,'sem estoque não faz o balanço do Bar');
  await owner();await q(`update profiles set adm_modules=null where id=$1`,[ids.analista]);
  await as(ids.analista);await q(`insert into stock_moves(item_id,type,qty) values($1,'saida',1)`,[it.id]);
  await owner();await db.exec('alter table app_state disable trigger user');await q(`update app_state set data=data-'barCfg' where id=1`);await db.exec('alter table app_state enable trigger user')});
 await t.test('prazo do pedido por estoque: a gestão define, o administrativo só lê',async()=>{
  await as(ids.gestor);await q(`insert into stock_config(stock,cover_days) values('bar',50) on conflict (stock) do update set cover_days=excluded.cover_days`);
  await as(ids.analista);assert.equal((await q(`select cover_days from stock_config where stock='bar'`))[0].cover_days,50);await assert.rejects(()=>q(`insert into stock_config(stock,cover_days) values('adm',10)`),/row-level/);
  await as(ids.gestor);await assert.rejects(()=>q(`insert into stock_config(stock,cover_days) values('adm',500)`),/check/)});
 }finally{await db.close()}
});
