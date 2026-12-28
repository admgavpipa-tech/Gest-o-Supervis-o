const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'..');
const P256DH='B'+'A'.repeat(86),AUTH='a'.repeat(22);
test('banco: avisos da gestão e o que cada um já viu',async t=>{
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
 for(const f of ['schema.sql','reliability.sql','equipe.sql','administrativo.sql','notificacoes.sql','avisos.sql','avisos.sql'])await db.exec(fs.readFileSync(path.join(root,'supabase',f),'utf8'));
 const actor=async id=>{await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[id]);await db.exec('set role authenticated')};
 const owner=async()=>{await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub','',false)`)};
 const ids={gestor:'e1111111-1111-4111-8111-111111111111',asg:'e2222222-2222-4222-8222-222222222222',asg2:'e3333333-3333-4333-8333-333333333333',garcom:'e4444444-4444-4444-8444-444444444444',analista:'e5555555-5555-4555-8555-555555555555'};
 const roles={gestor:'gestor',asg:'asg',asg2:'asg',garcom:'garcom',analista:'analista'};
 for(const [k,id] of Object.entries(ids)){await db.query('insert into auth.users(id,email) values($1,$2)',[id,k+'@x']);await db.query('insert into profiles(id,name,email,role) values($1,$2,$3,$4)',[id,k.toUpperCase()+' Silva',k+'@x',roles[k]])}
 for(const k of ['asg','garcom','analista']){await actor(ids[k]);await db.query('select gav_push_device($1,$2,$3,$4)',['subscribe','https://fcm.googleapis.com/fcm/send/'+k,P256DH,AUTH])}
 const q=async(s,p)=>(await db.query(s,p)).rows;
 const send=async(data)=>{await actor(ids.gestor);return (await q(`insert into gav_notices(title,body,audience,sectors,people) values($1,$2,$3,$4,$5) returning *`,[data.title,data.body||'',data.audience,data.sectors||[],data.people||[]]))[0]};
 const queue=async()=>{await owner();const r=await q('select user_id,title,body from push_queue where sent_at is null order by id');await q('update push_queue set sent_at=now() where sent_at is null');return r};
 const who=id=>Object.keys(ids).find(k=>ids[k]===id);
 const sees=async k=>{await actor(ids[k]);return (await q('select title from gav_notices order by created_at')).map(r=>r.title)};

 await t.test('gestão envia para um setor: só ele vê e recebe a notificação',async()=>{await queue();
  const n=await send({title:'Reunião da limpeza',body:'Amanhã às 8h.',audience:'sectors',sectors:['limpeza']});assert.equal(n.created_by,ids.gestor);assert.equal(n.created_by_name,'GESTOR Silva');
  assert.deepEqual(await sees('asg'),['Reunião da limpeza']);assert.deepEqual(await sees('asg2'),['Reunião da limpeza']);assert.deepEqual(await sees('garcom'),[]);assert.deepEqual(await sees('analista'),[]);
  const qq=await queue();assert.deepEqual(qq.map(x=>who(x.user_id)),['asg'],'só quem tem aparelho; asg2 não ativou');assert.equal(qq[0].title,'Aviso: Reunião da limpeza');assert.equal(qq[0].body,'Amanhã às 8h.')});
 await t.test('para todos, para pessoas e validações',async()=>{await queue();
  await send({title:'Feriado',audience:'all'});assert.deepEqual((await queue()).map(x=>who(x.user_id)).sort(),['analista','asg','garcom'],'todos menos quem enviou');
  await send({title:'Só para o Bruno',audience:'people',people:[ids.garcom]});assert.deepEqual(await sees('garcom'),['Feriado','Só para o Bruno']);assert.deepEqual(await sees('asg'),['Reunião da limpeza','Feriado']);
  await assert.rejects(()=>send({title:'Sem setor',audience:'sectors',sectors:[]}),/setor/);await assert.rejects(()=>send({title:'Sem gente',audience:'people'}),/pessoa/);
  await assert.rejects(()=>send({title:'X',audience:'sectors',sectors:['marte']}),/check/);
  await actor(ids.analista);await assert.rejects(()=>q(`insert into gav_notices(title,audience) values('Eu mando','all')`),/row-level|Só a gestão/)});
 await t.test('lido: cada um marca o seu; a gestão vê quem leu',async()=>{
  await actor(ids.asg);const [n]=await q(`select id from gav_notices where title='Reunião da limpeza'`);await q('insert into gav_notice_reads(notice_id) values($1)',[n.id]);
  await assert.rejects(()=>q('insert into gav_notice_reads(notice_id,user_id) values($1,$2)',[n.id,ids.asg2]),/row-level/,'não marca pelos outros');
  await actor(ids.garcom);await assert.rejects(()=>q('insert into gav_notice_reads(notice_id) values($1)',[n.id]),/row-level/,'não marca aviso que não é para ele');
  assert.equal((await q('select * from gav_notice_reads')).length,0,'não vê leitura dos outros');
  await actor(ids.gestor);const r=await q('select user_id from gav_notice_reads where notice_id=$1 order by read_at',[n.id]);assert.deepEqual(r.map(x=>who(x.user_id)).sort(),['asg','gestor'],'quem enviou conta como lido');
  await actor(ids.analista);await q('delete from gav_notices').catch(()=>{});
  await owner();assert.ok((await q('select count(*)::int n from gav_notices'))[0].n>=3,'administrativo não apaga aviso')});
 await t.test('visto: cada um só vê e marca o próprio (resumo e novidades não se repetem entre aparelhos)',async()=>{
  await actor(ids.asg);await q(`insert into gav_seen(key) values('resumo:2026-12-03'),('t:abc') on conflict do nothing`);assert.equal((await q('select * from gav_seen')).length,2);
  await assert.rejects(()=>q(`insert into gav_seen(user_id,key) values($1,'x')`,[ids.asg2]),/row-level/);
  await actor(ids.asg2);assert.equal((await q('select * from gav_seen')).length,0);
  await owner();await db.exec('set role anon');await assert.rejects(()=>q('select * from gav_seen'),/permission denied/);await owner()});
 }finally{await db.close()}
});
