const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'..');
const P256DH='B'+'A'.repeat(86),AUTH='a'.repeat(22);
test('banco: notificações (aparelhos, fila, bom dia e permissões)',async t=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create schema extensions;
 create table auth.users(id uuid primary key,email text,encrypted_password text,updated_at timestamptz,email_confirmed_at timestamptz);
 create table auth.identities(user_id uuid,provider text,identity_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;grant usage on schema public to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean);
 create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,created_at timestamptz default now());
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated,anon;grant select,insert,update,delete on storage.objects to authenticated,anon;
 create publication supabase_realtime;
 alter default privileges in schema public grant all on tables to anon, authenticated;
 alter default privileges in schema public grant execute on functions to anon, authenticated;`);
 for(const f of ['schema.sql','reliability.sql','equipe.sql','administrativo.sql','notificacoes.sql','notificacoes.sql'])await db.exec(fs.readFileSync(path.join(root,'supabase',f),'utf8'));
 const actor=async id=>{await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[id]);await db.exec('set role authenticated')};
 const owner=async()=>{await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub','',false)`)};
 const ids={gestor:'b1111111-1111-4111-8111-111111111111',gestor2:'b6666666-6666-4666-8666-666666666666',analista:'b2222222-2222-4222-8222-222222222222',contratos:'b3333333-3333-4333-8333-333333333333',garcom:'b4444444-4444-4444-8444-444444444444',semaparelho:'b5555555-5555-4555-8555-555555555555'};
 const names={gestor:'Carlos Santos',gestor2:'Beatriz Lima',analista:'Ana Souza',contratos:'Cris Melo',garcom:'Bruno Dias',semaparelho:'Sem Aparelho'};
 const add=async(kind,data={})=>(await db.query('insert into adm_items(kind,data) values($1,$2) returning *',[kind,JSON.stringify(data)])).rows[0];
 const device=(op,extra={})=>db.query('select gav_push_device($1,$2,$3,$4,$5,$6) r',[op,extra.endpoint??null,extra.p256dh??null,extra.auth??null,extra.daily??null,extra.time??null]).then(r=>r.rows[0].r);
 const queue=async()=>{await owner();const r=(await db.query('select user_id,title,body,go from push_queue where sent_at is null order by id')).rows;await db.query('update push_queue set sent_at=now() where sent_at is null');return r};
 const who=id=>Object.keys(ids).find(k=>ids[k]===id);
 await owner();
 for(const [k,id] of Object.entries(ids)){const role=k.replace(/2$/,'')==='semaparelho'?'analista':k.replace(/2$/,'');await db.query('insert into auth.users(id,email) values($1,$2)',[id,k+'@x']);await db.query('insert into profiles(id,name,email,role) values($1,$2,$3,$4)',[id,names[k],k+'@x',role])}

 await t.test('cada pessoa cadastra o próprio aparelho; sem login não; dados inválidos não',async()=>{
  for(const k of ['gestor','gestor2','analista','contratos','garcom']){await actor(ids[k]);const r=await device('subscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/'+k,p256dh:P256DH,auth:AUTH});assert.equal(r.here,true)}
  await actor(ids.analista);await assert.rejects(()=>device('subscribe',{endpoint:'http://inseguro/x',p256dh:P256DH,auth:AUTH}),/inválido/);
  await assert.rejects(()=>device('subscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/z',p256dh:'<script>',auth:AUTH}),/inválido/);
  await db.query(`select set_config('request.jwt.claim.sub','',false)`);await assert.rejects(()=>device('status'),/Entre com o seu login/);
  await db.exec('reset role');await db.exec('set role anon');await assert.rejects(()=>device('status'),/permission denied/);await owner()});

 await t.test('ninguém do app lê as tabelas de notificação nem chama as funções do servidor',async()=>{
  for(const role of ['anon','authenticated']){await owner();await db.exec('set role '+role);
   for(const tb of ['push_subs','push_queue','push_daily','push_keys'])await assert.rejects(()=>db.query(`select * from ${tb}`),/permission denied/,role+' lê '+tb);
   for(const fn of ['gav_push_claim()','gav_push_daily_claim()','gav_push_enqueue_daily()','gav_push_take(gen_random_uuid())','gav_push_finish(1,gen_random_uuid(),null,false,false)',"gav_push_add(gen_random_uuid(),'a','b','c')","gav_push_managers('a','b','c')"])await assert.rejects(()=>db.query('select * from '+fn),/permission denied/,role+' chama '+fn)}
  await owner();await db.exec('set role service_role');assert.ok(Array.isArray((await db.query('select * from gav_push_claim()')).rows));await owner()});

 await t.test('o aparelho passa a ser de quem logou nele; desativar só tira o próprio',async()=>{
  await actor(ids.contratos);await device('subscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/compartilhado',p256dh:P256DH,auth:AUTH});
  await actor(ids.analista);await device('subscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/compartilhado',p256dh:P256DH,auth:AUTH});
  await owner();assert.equal((await db.query(`select user_id from push_subs where endpoint='https://fcm.googleapis.com/fcm/send/compartilhado'`)).rows[0].user_id,ids.analista);
  await actor(ids.contratos);await device('unsubscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/compartilhado'});await owner();assert.equal((await db.query(`select count(*)::int n from push_subs where endpoint='https://fcm.googleapis.com/fcm/send/compartilhado'`)).rows[0].n,1,'não apaga o aparelho da colega');
  await actor(ids.analista);await device('unsubscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/compartilhado'});await owner();assert.equal((await db.query(`select count(*)::int n from push_subs where endpoint='https://fcm.googleapis.com/fcm/send/compartilhado'`)).rows[0].n,0)});

 await t.test('tarefa nova avisa quem recebeu, não quem criou; tarefa para aceitar e a resposta também',async()=>{await queue();
  await actor(ids.gestor);const tk=await add('tarefa',{title:'Conferir malote',assignees:[ids.analista,ids.gestor]});
  let q=await queue();assert.deepEqual(q.map(x=>[who(x.user_id),x.title,x.body,x.go]),[['analista','Nova tarefa para você','Conferir malote','o-tasks']]);
  await actor(ids.gestor);await db.query(`update adm_items set data=jsonb_set(data,'{assignees}',$2::jsonb) where id=$1`,[tk.id,JSON.stringify([ids.analista,ids.gestor,ids.contratos])]);
  q=await queue();assert.deepEqual(q.map(x=>who(x.user_id)),['contratos'],'na edição, só quem entrou agora');
  await actor(ids.gestor);await db.query(`update adm_items set data=data||'{"title":"Conferir malote (editado)"}' where id=$1`,[tk.id]);assert.equal((await queue()).length,0,'editar o título não reenvia');
  await actor(ids.analista);const pt=await add('tarefa',{title:'Ligar fornecedor',assignees:[ids.contratos],pending:[ids.contratos]});
  q=await queue();assert.equal(q.length,1);assert.equal(who(q[0].user_id),'contratos');assert.equal(q[0].title,'Ana criou uma tarefa para você');assert.match(q[0].body,/aceitar ou recusar/);
  await actor(ids.contratos);await db.query('select gav_adm_task_answer($1,true)',[pt.id]);
  q=await queue();assert.deepEqual(q.map(x=>[who(x.user_id),x.title]),[['analista','Cris aceitou a tarefa']])});

 await t.test('aparelho só é aceito nos serviços de notificação dos navegadores',async()=>{await actor(ids.gestor);
  const sub=u=>db.query(`select gav_push_device('subscribe',$1,$2,$3)`,[u,'B'.repeat(87),'a'.repeat(22)]);
  for(const u of ['https://interno.example/x','https://fcm.googleapis.com.malicioso.example/x','https://malicioso.example/fcm.googleapis.com/','http://fcm.googleapis.com/x','https://x@malicioso.example/'])await assert.rejects(()=>sub(u),/inválido/,u)});
 await t.test('transferência: quem recebe é avisado e quem pediu sabe a resposta',async()=>{await queue();
  await actor(ids.gestor);const tk=await add('tarefa',{title:'Relatório',assignees:[ids.contratos]});await queue();
  await actor(ids.contratos);const tr=await add('tarefa_transf',{task:tk.id,title:'Relatório',date:'2026-12-01',from:ids.contratos,to:ids.analista,status:'pendente'});
  let q=await queue();assert.deepEqual(q.map(x=>[who(x.user_id),x.title]),[['analista','Cris quer passar uma tarefa para você']]);
  await actor(ids.analista);await db.query(`update adm_items set data=data||'{"status":"recusada"}' where id=$1`,[tr.id]);
  q=await queue();assert.deepEqual(q.map(x=>[who(x.user_id),x.title]),[['contratos','Ana recusou a tarefa']])});

 await t.test('pagamento novo e pedido com pendência avisam a gestão (as duas pessoas)',async()=>{await queue();
  await actor(ids.gestor);const cx=await add('caixa',{name:'Caixa ADM',teams:[{id:'e',name:'Eq',amount:1000}]});
  await actor(ids.analista);await add('pagamento',{caixa:cx.id,team:'e',month:'2026-12',date:'2026-12-01',recipient:'Fulano',value:1234.5,action:'x'});
  let q=await queue();assert.deepEqual(q.map(x=>who(x.user_id)).sort(),['gestor','gestor2']);assert.equal(q[0].title,'Novo pagamento para transferir');assert.equal(q[0].body,'R$ 1.234,50 · Fulano · lançado por Ana');assert.equal(q[0].go,'o-cash');
  await actor(ids.gestor);await add('pedido',{month:'2026-12',supplier:'Forn',arrivedAt:'2026-12-01',status:'nao_conforme',issues:'faltou caixa'});
  q=await queue();assert.deepEqual(q.map(x=>who(x.user_id)),['gestor2'],'quem lançou não recebe');assert.equal(q[0].body,'Forn · faltou caixa')});

 await t.test('cadastro pendente e correção de contagem avisam a gestão; a resposta avisa o garçom',async()=>{await queue();await owner();
  const novo='b7777777-7777-4777-8777-777777777777';await db.query(`insert into auth.users(id,email) values($1,'novo@x')`,[novo]);await db.query(`insert into profiles(id,name,email,role,pending) values($1,'Pessoa Nova','novo@x','asg',true)`,[novo]);
  let q=await queue();assert.equal(q.length,2);assert.equal(q[0].title,'Cadastro aguardando aprovação');assert.equal(q[0].body,'Pessoa Nova');
  await db.query(`insert into counts(key,date,shift,waiter_id,waiter_name,items) values('2026-12-01:DIA','2026-12-01','DIA',$1,'Bruno Dias','[]')`,[ids.garcom]);
  await db.query(`update counts set correction=$2 where key=$1`,['2026-12-01:DIA',JSON.stringify({items:[],waiter_id:ids.garcom,waiter_name:'Bruno Dias'})]);
  q=await queue();assert.equal(q.length,2);assert.equal(q[0].title,'Correção de contagem para aprovar');assert.equal(q[0].body,'Dia de 01/12 · Bruno Dias');assert.equal(q[0].go,'g-fixes');
  await actor(ids.gestor);await db.query('select gav_review_correction($1,true)',['2026-12-01:DIA']);
  q=await queue();assert.deepEqual(q.map(x=>[who(x.user_id),x.title]),[['garcom','Sua correção da contagem foi aprovada']])});

 await t.test('quem não tem aparelho não acumula aviso; teste só para si',async()=>{await queue();
  await actor(ids.gestor);await add('tarefa',{title:'Para quem não tem aparelho',assignees:[ids.semaparelho]});assert.equal((await queue()).length,0);
  await actor(ids.semaparelho);await assert.rejects(()=>device('test'),/primeiro/);
  await actor(ids.analista);await assert.rejects(()=>device('test'),/primeiro/);await device('test',{endpoint:'https://fcm.googleapis.com/fcm/send/analista'});const q=await queue();assert.deepEqual(q.map(x=>who(x.user_id)),['analista'])});

 await t.test('teste: só no aparelho que pediu e sem empilhar (ativar + testar = um aviso pendente)',async()=>{await queue();
  await actor(ids.analista);await device('subscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/analista-pc',p256dh:P256DH,auth:AUTH});
  await device('test',{endpoint:'https://fcm.googleapis.com/fcm/send/analista'});await device('test',{endpoint:'https://fcm.googleapis.com/fcm/send/analista'});await device('test',{endpoint:'https://fcm.googleapis.com/fcm/send/analista'});
  await owner();const pend=(await db.query("select user_id,endpoint,tag from push_queue where sent_at is null")).rows;
  assert.equal(pend.length,1,'três toques seguidos: um aviso só');assert.equal(pend[0].endpoint,'https://fcm.googleapis.com/fcm/send/analista');assert.equal(pend[0].tag,'teste');
  await db.exec('set role service_role');const c=(await db.query('select * from gav_push_claim()')).rows;assert.equal(c[0].endpoint,'https://fcm.googleapis.com/fcm/send/analista','a função entrega só nesse aparelho');await owner();
  await actor(ids.analista);await assert.rejects(()=>device('test',{endpoint:'https://fcm.googleapis.com/fcm/send/de-outro'}),/primeiro/);
  await device('unsubscribe',{endpoint:'https://fcm.googleapis.com/fcm/send/analista-pc'});await queue()});

 await t.test('fila: cada aviso sai uma vez',async()=>{await queue();await actor(ids.gestor);await add('tarefa',{title:'Uma vez',assignees:[ids.analista]});
  await owner();await db.exec('set role service_role');const a=(await db.query('select * from gav_push_claim()')).rows,b=(await db.query('select * from gav_push_claim()')).rows;
  assert.equal(a.length,1);assert.equal(a[0].title,'Nova tarefa para você');assert.equal(b.length,0);await owner()});

 await t.test('fila confirma depois da entrega e repete apenas nos aparelhos restantes',async()=>{
  await queue();await actor(ids.gestor);await add('tarefa',{title:'Entrega parcial',assignees:[ids.analista]});
  const first='e1111111-1111-4111-8111-111111111111',second='e2222222-2222-4222-8222-222222222222',third='e3333333-3333-4333-8333-333333333333';
  await owner();await db.exec('set role service_role');
  const take=async token=>(await db.query('select * from gav_push_take($1)',[token])).rows;
  const finish=(id,token,devices,retry,failed=false)=>db.query('select gav_push_finish($1,$2,$3,$4,$5)',[id,token,devices,retry,failed]);
  const [message]=await take(first);
  assert.ok(message.id);
  assert.equal((await take(second)).length,0);
  const endpoint='https://fcm.googleapis.com/fcm/send/analista';
  await finish(message.id,first,[endpoint],true);
  assert.equal((await take(second)).length,0,'aguarda o intervalo');
  await owner();
  await db.query("update push_queue set next_attempt_at=now()-interval '1 second' where id=$1",[message.id]);
  await db.exec('set role service_role');
  const [retry]=await take(second);
  assert.equal(retry.id,message.id);assert.deepEqual(retry.delivered_endpoints,[endpoint]);
  await finish(message.id,first,[],false);
  await owner();
  assert.equal((await db.query('select sent_at from push_queue where id=$1',[message.id])).rows[0].sent_at,null,'processo antigo perdeu a reserva');
  await db.exec('set role service_role');
  await finish(message.id,second,[],false);
  assert.equal((await take(third)).length,0);
  await owner();
  assert.ok((await db.query('select sent_at from push_queue where id=$1',[message.id])).rows[0].sent_at);
  await owner();
 });

 await t.test('resumo do dia: no horário de cada um (padrão 7h30), uma vez por dia, saudação pela hora e respeita quem desligou',async()=>{await owner();
  await actor(ids.contratos);await device('daily',{daily:false});
  await actor(ids.gestor2);await assert.rejects(()=>device('daily',{time:'25:00'}),/inválido/);let st=await device('daily',{time:'13:00'});assert.equal(st.time,'13:00');assert.equal(st.daily,true,'mudar o horário não desliga');await owner();
  await db.query(`update adm_items set data=data||'{"status":"pendente"}' where kind='pagamento'`);
  const claim=async iso=>{await owner();await db.exec('set role service_role');const r=(await db.query('select * from gav_push_daily_claim($1)',[iso])).rows;await owner();return r};
  assert.equal((await claim('2026-12-02T10:00:00Z')).length,0,'7h em Brasília: ainda não');
  const r=await claim('2026-12-02T10:31:00Z');assert.deepEqual(r.map(x=>who(x.user_id)).sort(),['analista','garcom','gestor'],'7h31: todos menos quem desligou e quem escolheu 13h');
  const g=r.find(x=>x.user_id===ids.gestor);assert.equal(g.title,'Bom dia, Carlos!');assert.match(g.body,/1 pagamento para transferir/);assert.match(g.body,/1 pedido com pendência/);
  assert.equal(r.find(x=>x.user_id===ids.garcom).body,'Hoje tem a contagem do dia e a da noite.');
  assert.match(r.find(x=>x.user_id===ids.analista).body,/para hoje|pontua|aceitar|pedido|Nenhuma/,'administrativo recebe o que está pendente');
  assert.equal((await claim('2026-12-02T15:00:00Z')).length,0,'no mesmo dia não repete (e 12h ainda não é o horário de quem escolheu 13h)');
  const t=await claim('2026-12-02T16:01:00Z');assert.deepEqual(t.map(x=>who(x.user_id)),['gestor2']);assert.match(t[0].title,/^Boa tarde, /);
  await actor(ids.gestor2);await device('daily',{time:'19:00'});await owner();
  assert.equal((await claim('2026-12-03T11:00:00Z')).length,3,'no dia seguinte manda de novo');const n=await claim('2026-12-03T22:05:00Z');assert.match(n[0].title,/^Boa noite, /,'19h: boa noite')});
 await t.test('o resumo diário entra na fila persistente uma vez, com destino próprio',async()=>{
  await owner();
  await db.query("delete from push_daily where day=gav_today()");
  await db.query("update push_subs set daily_at='00:00' where daily");
  await db.exec('set role service_role');
  await db.query('select gav_push_enqueue_daily()');
  await db.query('select gav_push_enqueue_daily()');
  await owner();
  const {rows}=await db.query('select user_id,go,tag from push_queue where daily');
  assert.ok(rows.length>0);
  assert.equal(rows.length,new Set(rows.map(row=>row.user_id)).size);
  assert.ok(rows.every(row=>row.go==='day-summary'&&row.tag==='bom-dia'));
  await owner();
 });
 }finally{await db.close()}
});
test('banco: bom dia do administrativo conta as tarefas de hoje (mesma repetição do app) e o que está pendente',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create schema extensions;
 create table auth.users(id uuid primary key,email text,encrypted_password text,updated_at timestamptz,email_confirmed_at timestamptz);
 create table auth.identities(user_id uuid,provider text,identity_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;grant usage on schema public to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,created_at timestamptz default now());
 alter table storage.objects enable row level security;create publication supabase_realtime;`);
 for(const f of ['schema.sql','reliability.sql','equipe.sql','administrativo.sql','notificacoes.sql'])await db.exec(fs.readFileSync(path.join(root,'supabase',f),'utf8'));
 // Repetição: mesmas respostas do app.
 const occ=async(start,end,r,d)=>(await db.query('select gav_push_occurs($1,$2,$3,$4) v',[start,end,JSON.stringify(r),d])).rows[0].v;
 assert.equal(await occ('2026-11-02',null,{type:'daily',every:2},'2026-11-06'),true);assert.equal(await occ('2026-11-02',null,{type:'daily',every:2},'2026-11-05'),false);
 assert.equal(await occ('2026-11-02',null,{type:'weekly',every:1,weekdays:[1,3]},'2026-12-02'),true,'quarta');assert.equal(await occ('2026-11-02',null,{type:'weekly',every:1,weekdays:[1,3]},'2026-12-03'),false,'quinta');
 assert.equal(await occ('2026-11-02',null,{type:'weekly',every:2,weekdays:[1]},'2026-11-16'),true);assert.equal(await occ('2026-11-02',null,{type:'weekly',every:2,weekdays:[1]},'2026-11-09'),false);
 assert.equal(await occ('2026-01-31',null,{type:'monthly',every:1,day:31},'2026-02-28'),true,'fim de fevereiro');assert.equal(await occ('2026-11-02','2026-11-20',{type:'daily',every:1},'2026-11-21'),false,'depois do fim');
 assert.equal(await occ('2026-12-02',null,{type:'once'},'2026-12-02'),true);
 const ana='c2222222-2222-4222-8222-222222222222',cris='c3333333-3333-4333-8333-333333333333',chefe='c1111111-1111-4111-8111-111111111111';
 for(const [id,name,role] of [[chefe,'Carlos','gestor'],[ana,'Ana Souza','analista'],[cris,'Cris Melo','contratos']]){await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@x']);await db.query('insert into profiles(id,name,email,role) values($1,$2,$3,$4)',[id,name,id+'@x',role])}
 const as=async id=>{await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[id]);await db.exec('set role authenticated')};
 for(const id of [ana,cris]){await as(id);await db.query('select gav_push_device($1,$2,$3,$4)',['subscribe','https://fcm.googleapis.com/fcm/send/'+id,P256DH,AUTH])}
 await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub','',false)`);
 const ins=(kind,data,by=chefe,at='2026-11-01T12:00:00Z')=>db.query('insert into adm_items(kind,data,created_by,created_at) values($1,$2,$3,$4)',[kind,JSON.stringify(data),by,at]);
 await ins('tarefa',{title:'Diária',assignees:[ana],repeat:{type:'daily',every:1},start:'2026-11-01'});
 await ins('tarefa',{title:'Datas escolhidas',assignees:[ana],repeat:{type:'dates',dates:['2026-12-02','2026-12-05']},start:'2026-12-02',end:'2026-12-05'});
 await ins('tarefa',{title:'Outra data',assignees:[ana],repeat:{type:'dates',dates:['2026-12-01','2026-12-06']},start:'2026-12-01',end:'2026-12-06'});
 await ins('tarefa',{title:'Só quinta',assignees:[ana],repeat:{type:'weekly',every:1,weekdays:[4]},start:'2026-11-01'});
 await ins('tarefa',{title:'Pausada',assignees:[ana],active:false,repeat:{type:'daily',every:1},start:'2026-11-01'});
 await ins('tarefa',{title:'Pontual',assignees:[ana],mode:'pontual'});
 await ins('tarefa',{title:'Para aceitar',assignees:[ana],pending:[ana],repeat:{type:'daily',every:1},start:'2026-11-01'});
 await ins('pedido',{supplier:'F',status:'nao_conforme'});await ins('contrato',{cliente:'Cli'});await ins('chamado',{number:'1',status:'aberto'});
 // O banco carimba created_at com a hora real; aqui as tarefas precisam ter sido criadas antes do dia testado.
 await db.exec(`alter table adm_items disable trigger user;update adm_items set created_at='2026-11-01T12:00:00Z';alter table adm_items enable trigger user;`);
 await db.exec('set role service_role');const r=(await db.query(`select * from gav_push_daily_claim('2026-12-02T11:00:00Z')`)).rows;await db.exec('reset role');
 const a=r.find(x=>x.user_id===ana),c=r.find(x=>x.user_id===cris);
 assert.equal(a.title,'Bom dia, Ana!');assert.equal(a.body,'2 tarefas para hoje · 1 pontual em aberto · 1 para aceitar · 1 pedido com pendência.');
 assert.equal(c.body,'1 contrato sem auditoria · 1 chamado aberto.','cada uma vê as pendências das áreas dela');
 // Contrato novo avisa quem audita (não quem lançou nem a analista).
 await db.query('delete from push_queue');await as(cris);await db.query(`insert into adm_items(kind,data) values('contrato','{"cliente":"Novo"}')`);await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int n from push_queue')).rows[0].n,0,'quem lançou não recebe');
 await as(chefe);await db.query(`insert into adm_items(kind,data) values('contrato','{"cliente":"Outro"}')`);await db.exec('reset role');
 const q=(await db.query('select user_id,title,body from push_queue')).rows;assert.deepEqual(q.map(x=>[x.user_id,x.title,x.body]),[[cris,'Novo contrato para auditar','Outro · lançado por Carlos']]);
 }finally{await db.close()}
});
test('função gav-push: mensagem cifrada só abre no aparelho (RFC 8291) e a assinatura VAPID confere',async()=>{const crypto=require('node:crypto'),os=require('node:os');
 const tmp=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'gavpush-')),'f.mjs');fs.copyFileSync(path.join(root,'supabase/functions/gav-push/index.ts'),tmp);
 const f=await import('file://'+tmp);
 // O "celular": par de chaves e segredo próprios.
 const ua=crypto.createECDH('prime256v1');ua.generateKeys();const auth=crypto.randomBytes(16);
 const msg=JSON.stringify({title:'Nova tarefa para você',body:'Conferir malote ✓ ção',go:'o-tasks'});
 const body=Buffer.from(await f.encryptPayload(msg,f.b64u(ua.getPublicKey()),f.b64u(auth)));
 const salt=body.subarray(0,16),rs=body.readUInt32BE(16),idlen=body[20],as=body.subarray(21,21+idlen),cipher=body.subarray(21+idlen);
 assert.equal(rs,4096);assert.equal(idlen,65);
 const shared=ua.computeSecret(as),hm=(k,d)=>crypto.createHmac('sha256',k).update(d).digest();
 const ikm=hm(hm(auth,shared),Buffer.concat([Buffer.from('WebPush: info\0'),ua.getPublicKey(),as,Buffer.from([1])]));
 const prk=hm(salt,ikm),cek=hm(prk,Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0,16),nonce=hm(prk,Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0,12);
 const d=crypto.createDecipheriv('aes-128-gcm',cek,nonce);d.setAuthTag(cipher.subarray(-16));const plain=Buffer.concat([d.update(cipher.subarray(0,-16)),d.final()]);
 assert.equal(plain[plain.length-1],2);assert.equal(plain.subarray(0,-1).toString(),msg);
 // Outro aparelho não consegue abrir.
 const other=crypto.createECDH('prime256v1');other.generateKeys();const s2=other.computeSecret(as);assert.notDeepEqual(s2,shared);
 const keys=await f.makeVapidKeys();const h=await f.vapidHeader('https://fcm.googleapis.com/fcm/send/abc',keys,'https://exemplo.test/');
 const [,t,k]=h.match(/^vapid t=([^,]+), k=(.+)$/);const [a,b,sig]=t.split('.'),pub=f.unb64u(k);
 const key=crypto.createPublicKey({key:{kty:'EC',crv:'P-256',x:f.b64u(pub.slice(1,33)),y:f.b64u(pub.slice(33))},format:'jwk'});
 assert.ok(crypto.verify('sha256',Buffer.from(a+'.'+b),{key,dsaEncoding:'ieee-p1363'},Buffer.from(f.unb64u(sig))));
 assert.equal(JSON.parse(Buffer.from(f.unb64u(b)).toString()).aud,'https://fcm.googleapis.com');
 assert.ok(!('d' in JSON.parse(Buffer.from(f.unb64u(b)).toString())),'o token não leva a chave privada')});

test('service worker abre o resumo, o recado ou o teste ao clicar',async()=>{
 const vm=require('node:vm'),handlers={},shown=[],focused=[],opened=[];
 let windows=[];
 const self={
  addEventListener:(name,fn)=>{handlers[name]=fn},
  registration:{scope:'https://app.example/gestao/',showNotification:(title,data)=>shown.push({title,...data})},
  clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)},
 };
 vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),{self,URL});
 let pending;
 const waitUntil=promise=>{pending=promise};
 for(const [tag,go] of [['bom-dia','day-summary'],['aviso-1','management-notice'],['teste','profile']]){
  handlers.push({data:{json:()=>({title:'Aviso',tag})},waitUntil});
  await pending;
  assert.equal(shown.at(-1).data.go,go);
  handlers.notificationclick({notification:{tag,close(){}},waitUntil});
  await pending;
  assert.equal(new URL(opened.at(-1)).searchParams.get('go'),go);
 }
 windows=[{url:self.registration.scope,focus:async()=>{throw Error('Janela fechada')}},
  {url:self.registration.scope,focus:async()=>({postMessage:msg=>focused.push(msg.gavGo)})}];
 handlers.notificationclick({notification:{data:{go:'o-tasks'},close(){}},waitUntil});
 await pending;
 assert.deepEqual(focused,['o-tasks']);
 assert.equal(opened.length,3);
});

test('Edge Function confirma o aparelho aceito e mantém o que teve erro transitório na fila',async()=>{
 const crypto=require('node:crypto');
 const webKey=crypto.createECDH('prime256v1');webKey.generateKeys();
 const auth=crypto.randomBytes(16).toString('base64url');
 const src=fs.readFileSync(path.join(root,'supabase/functions/gav-push/index.ts'),'utf8');
 const {makeVapidKeys}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
 const keys=await makeVapidKeys();
 const mockUser='77777777-7777-4777-8777-777777777777';
 const targets=['https://fcm.googleapis.com/fcm/send/sent','https://fcm.googleapis.com/fcm/send/retry','https://fcm.googleapis.com/fcm/send/done'];
 const p256dh=webKey.getPublicKey().toString('base64url');
 let handled, finish;
 const calls=[];
 const origFetch=globalThis.fetch,origDeno=globalThis.Deno;
 try{
  globalThis.Deno={env:{get:key=>key==='SUPABASE_URL'?'https://db.example':key==='SUPABASE_SERVICE_ROLE_KEY'?'key':undefined},serve:handler=>{handled=handler}};
  globalThis.fetch=async (url,options)=>{
   calls.push(url);
   const pathname=new URL(url).pathname;
   const result=data=>new Response(JSON.stringify(data),{status:200});
   if(url.startsWith('https://fcm.googleapis.com/fcm/send/'))return new Response(null,{status:url.endsWith('/retry')?503:201});
   if(pathname.endsWith('/push_cron'))return result([{secret:'segredo-do-agendador'}]);
   if(pathname.endsWith('/auth/v1/user'))return options.headers.Authorization==='Bearer a.b.membro'?result({id:mockUser}):new Response('{}',{status:401});
   if(pathname.endsWith('/profiles'))return result(url.includes(mockUser)?[{id:mockUser}]:[]);
   if(pathname.endsWith('/push_keys'))return result([keys]);
   if(pathname.endsWith('/gav_push_enqueue_daily'))return result(null);
   if(pathname.endsWith('/gav_push_take'))return result([{id:1,user_id:mockUser,title:'Aviso',body:'Teste',delivered_endpoints:[targets[2]]}]);
   if(pathname.endsWith('/push_subs'))return result(targets.map(endpoint=>({endpoint,p256dh,auth,user_id:mockUser})));
   if(pathname.endsWith('/gav_push_finish')){finish=JSON.parse(options.body);return result(null)}
   throw Error('Destino inesperado: '+url);
  };
  await import('data:text/javascript;base64,'+Buffer.from(src+'\n// teste da função').toString('base64'));
  const req=(headers={})=>new Request('https://db.example/functions/v1/gav-push',{method:'POST',body:'{"op":"run"}',headers});
  // Sem login e sem o segredo do agendador: recusa antes de tocar na fila.
  for(const h of [{},{'x-gav-cron':'chute'},{authorization:'Bearer a.b.estranho'}]){
   const r=await handled(req(h));assert.equal(r.status,401);
  }
  assert.equal(calls.some(u=>u.includes('gav_push_take')||u.includes('gav_push_enqueue_daily')||u.includes('push_keys')),false);
  // A chave pública continua aberta (o app precisa dela para ativar as notificações).
  assert.equal((await handled(new Request('https://db.example/functions/v1/gav-push',{method:'POST',body:'{"op":"key"}'}))).status,200);
  const response=await handled(req({'x-gav-cron':'segredo-do-agendador'}));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{sent:1});
  assert.deepEqual(finish.p_delivered,[targets[0]]);assert.equal(finish.p_retry,true);
  assert.equal(calls.includes(targets[2]),false);
  // CORS: só o endereço do app recebe permissão do navegador.
  const pre=o=>handled(new Request('https://db.example/functions/v1/gav-push',{method:'OPTIONS',headers:o?{origin:o}:{}}));
  const okPre=await pre('https://admgavpipa-tech.github.io');assert.equal(okPre.status,204);assert.equal(okPre.headers.get('access-control-allow-origin'),'https://admgavpipa-tech.github.io');
  const badPre=await pre('https://site-estranho.example');assert.equal(badPre.status,403);assert.equal(badPre.headers.get('access-control-allow-origin'),null);
  // Chamadas ao mesmo tempo não trocam o CORS uma da outra (sem variável compartilhada).
  const both=await Promise.all([handled(new Request('https://db.example/functions/v1/gav-push',{method:'POST',body:'{"op":"key"}',headers:{origin:'https://admgavpipa-tech.github.io'}})),handled(new Request('https://db.example/functions/v1/gav-push',{method:'POST',body:'{"op":"key"}',headers:{origin:'https://site-estranho.example'}}))]);
  assert.equal(both[0].headers.get('access-control-allow-origin'),'https://admgavpipa-tech.github.io');assert.equal(both[1].headers.get('access-control-allow-origin'),null);
  // Alguém da equipe logado pode pedir o envio; pedidos em sequência viram um só.
  const m1=await handled(req({authorization:'Bearer a.b.membro'}));assert.equal(m1.status,200);
  const m2=await handled(req({authorization:'Bearer a.b.membro'}));assert.deepEqual(await m2.json(),{sent:0,waiting:true});
 }finally{
  globalThis.fetch=origFetch;
  if(origDeno===undefined)delete globalThis.Deno;else globalThis.Deno=origDeno;
 }
});
