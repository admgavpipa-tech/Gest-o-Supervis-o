-- GAV: área administrativa — perfis de assistente de contratos e analista administrativo,
-- cronograma de tarefas, chamados, notas de parceiros e de alimentação PJ, pedidos mensais e caixas.
-- Executar no SQL Editor depois de equipe.sql. Pode ser repetido; não apaga dados.
begin;
-- Perfis possíveis (mesma lista de equipe.sql).
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('gestor','asg','garcom','contratos','analista'));

-- Autocadastro pelo site também para os perfis administrativos.
create or replace function public.gav_request_access(p_name text, p_role text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare actor uuid := auth.uid(); mail text;
begin
  if actor is null then raise exception 'Entre com o e-mail e a senha cadastrados.' using errcode = '42501'; end if;
  if p_role is null or p_role not in ('asg','garcom','contratos','analista') then raise exception 'Função inválida.'; end if;
  if length(trim(coalesce(p_name, ''))) < 3 or length(p_name) > 80 then raise exception 'Informe o nome completo.'; end if;
  if exists(select 1 from profiles where id = actor) then raise exception 'Este cadastro já existe.'; end if;
  select email into mail from auth.users where id = actor;
  insert into profiles(id, name, email, role, active, pending) values (actor, trim(p_name), lower(mail), p_role, false, true);
end $$;
revoke all on function public.gav_request_access(text, text) from public, anon;
grant execute on function public.gav_request_access(text, text) to authenticated;

-- Registros da área administrativa. Cada linha tem um tipo (kind) e os dados em JSON.
--   tarefa / tarefa_feita: cronograma criado pela gestão e as conclusões do dia
--   chamado: chamados abertos em outro sistema e acompanhados aqui
--   parceiro / nota: parceiros e notas fiscais por mês (parceiros e alimentação PJ)
--   pedido: pedido mensal ao setor de compras, conferência e comentários
--   caixa / pagamento: caixas configurados pela gestão e os pagamentos lançados
--   contrato: auditoria de contratos (próxima etapa)
create table if not exists public.adm_items(
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('tarefa','tarefa_feita','chamado','parceiro','nota','pedido','caixa','pagamento','contrato')),
  data jsonb not null default '{}',
  created_by uuid references public.profiles(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  updated_by_name text,
  updated_at timestamptz not null default now()
);
create index if not exists adm_items_kind_idx on public.adm_items(kind, created_at);
--   tarefa_transf: tarefa do dia passada de uma pessoa para outra (atestado, folga). Não muda o cadastro da tarefa.
alter table public.adm_items drop constraint if exists adm_items_kind_check;
alter table public.adm_items add constraint adm_items_kind_check check (kind in ('tarefa','tarefa_feita','tarefa_transf','chamado','parceiro','nota','pedido','caixa','pagamento','reposicao','contrato'));
--   reposicao: depósito feito pela gestão para repor o caixa até o valor fixo (a sobra do mês passa para o seguinte).

-- Funções de cada pessoa do administrativo. Vazio (null) = padrão da função:
-- analista: notas, pedidos e caixas; assistente de contratos: contratos e chamados. A gestão pode liberar outras.
alter table public.profiles add column if not exists adm_modules text[];
create or replace function public.gav_adm_modules() returns text[]
language sql stable security definer set search_path = public as $$
  select case when p.role = 'gestor' then array['contratos','chamados','notas','pedidos','caixas']
    else coalesce(p.adm_modules, case p.role when 'analista' then array['notas','pedidos','caixas'] when 'contratos' then array['contratos','chamados'] else array[]::text[] end) end
  from profiles p where p.id = auth.uid() and p.active and not p.archived and p.role in ('gestor','contratos','analista') $$;
revoke all on function public.gav_adm_modules() from public, anon;
grant execute on function public.gav_adm_modules() to authenticated;
create or replace function public.gav_adm_office() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active and not archived and role in ('contratos','analista')) $$;
revoke all on function public.gav_adm_office() from public, anon;
grant execute on function public.gav_adm_office() to authenticated;

-- Quem pode ver (p_write = false) e alterar (true) cada tipo. A gestão vê e altera tudo.
-- Cronograma (tarefa e tarefa_feita) tem regra própria nas políticas: cada um só vê o seu.
create or replace function public.gav_adm_can(p_kind text, p_write boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case when public.is_manager() then true when not public.gav_adm_office() then false else coalesce((select case p_kind
    when 'tarefa' then not p_write
    when 'tarefa_feita' then true
    when 'tarefa_transf' then true
    when 'chamado' then 'chamados' = any(m)
    when 'contrato' then 'contratos' = any(m)
    when 'parceiro' then 'notas' = any(m)
    when 'nota' then 'notas' = any(m)
    when 'pedido' then 'pedidos' = any(m)
    when 'caixa' then not p_write and 'caixas' = any(m)
    when 'pagamento' then 'caixas' = any(m)
    when 'reposicao' then not p_write and 'caixas' = any(m)
    else false end from (select public.gav_adm_modules() m) x), false) end $$;
revoke all on function public.gav_adm_can(text, boolean) from public, anon;
grant execute on function public.gav_adm_can(text, boolean) to authenticated;

-- A tarefa é minha: fui escolhido para fazer ou eu mesmo criei.
create or replace function public.gav_adm_task_mine(p_task text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from adm_items where id::text = p_task and kind = 'tarefa' and (data->'assignees' ? auth.uid()::text or created_by = auth.uid())) $$;
revoke all on function public.gav_adm_task_mine(text) from public, anon;
grant execute on function public.gav_adm_task_mine(text) to authenticated;

-- Tarefa da equipe do administrativo: tem alguém do administrativo entre os responsáveis.
-- As assistentes veem as tarefas umas das outras, concluem e transferem no dia (atestado, folga), mas não criam tarefa para outra pessoa.
create or replace function public.gav_adm_office_assigned(p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(p_data->'assignees') = 'array' then p_data->'assignees' else '[]'::jsonb end) a
    join profiles p on p.id::text = a where p.role in ('contratos','analista')) $$;
revoke all on function public.gav_adm_office_assigned(jsonb) from public, anon;
grant execute on function public.gav_adm_office_assigned(jsonb) to authenticated;
create or replace function public.gav_adm_task_office(p_task text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from adm_items where id::text = p_task and kind = 'tarefa' and public.gav_adm_office_assigned(data)) $$;
revoke all on function public.gav_adm_task_office(text) from public, anon;
grant execute on function public.gav_adm_task_office(text) to authenticated;

-- As duas listas abaixo são calculadas uma vez por consulta (antes a regra procurava tarefa por tarefa, linha por linha):
-- os tipos que a pessoa pode ver ou alterar, e as tarefas que aparecem para o administrativo (as próprias e as da equipe).
create or replace function public.gav_adm_kinds(p_write boolean) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k), '{}') from unnest(array['tarefa','tarefa_feita','tarefa_transf','chamado','contrato','parceiro','nota','pedido','caixa','pagamento','reposicao']) k
  where public.gav_adm_can(k, p_write) $$;
revoke all on function public.gav_adm_kinds(boolean) from public, anon;
grant execute on function public.gav_adm_kinds(boolean) to authenticated;
create or replace function public.gav_adm_tasks_visible() returns text[]
language sql stable security definer set search_path = public as $$
  select case when public.gav_adm_office() then (select coalesce(array_agg(id::text), '{}') from adm_items where kind = 'tarefa' and (created_by = auth.uid()
    or data->'assignees' ? auth.uid()::text
    or (jsonb_typeof(data->'assignees') = 'array' and data->'assignees' ?| (select coalesce(array_agg(p.id::text), '{}') from profiles p where p.role in ('contratos','analista'))))) else '{}' end $$;
revoke all on function public.gav_adm_tasks_visible() from public, anon;
grant execute on function public.gav_adm_tasks_visible() to authenticated;

-- Autoria e horário gravados pelo servidor.
create or replace function public.gav_adm_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select name into who from profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.created_by_name := who; new.created_at := now();
  else
    new.kind := old.kind; new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid(); new.updated_by_name := who; new.updated_at := now();
  return new;
end $$;
drop trigger if exists adm_items_stamp on public.adm_items;
create trigger adm_items_stamp before insert or update on public.adm_items for each row execute function public.gav_adm_stamp();

-- Tarefa criada por alguém do administrativo para colegas: cada colega fica em "pending" até aceitar.
-- Ninguém (fora a gestão) coloca outra pessoa direto na tarefa nem marca a colega como aceita; as respostas vêm só de gav_adm_task_answer.
create or replace function public.gav_adm_task_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid text := auth.uid()::text; a text; olda jsonb := '[]'; oldp jsonb := '[]'; newa jsonb; newp jsonb;
begin
  if auth.uid() is null or public.is_manager() or current_setting('gav.answering', true) = 'on' then return new; end if;
  -- Histórico e comentários só crescem: quem não é da gestão não apaga nem reescreve o que já foi registrado.
  if tg_op = 'UPDATE' then
    foreach a in array array['log','comments'] loop
      if jsonb_typeof(old.data->a) = 'array' and not coalesce(jsonb_typeof(new.data->a) = 'array' and (new.data->a) @> (old.data->a), false) then
        raise exception 'O histórico não pode ser apagado.' using errcode = '42501'; end if;
    end loop;
  end if;
  -- Transferência: só quem recebe responde, uma vez, e só muda a resposta (nem quem enviou aceita pela colega).
  if new.kind = 'tarefa_transf' and tg_op = 'UPDATE' then
    if new.data - 'status' - 'answeredAt' - 'answeredBy' is distinct from old.data - 'status' - 'answeredAt' - 'answeredBy'
      or old.data->>'to' is distinct from uid or old.data->>'status' is distinct from 'pendente' or coalesce(new.data->>'status', '') not in ('aceita','recusada') then
      raise exception 'Só quem recebe a tarefa pode aceitar ou recusar.' using errcode = '42501'; end if;
  end if;
  if new.kind <> 'tarefa' then return new; end if;
  newa := case when jsonb_typeof(new.data->'assignees') = 'array' then new.data->'assignees' else '[]'::jsonb end;
  newp := case when jsonb_typeof(new.data->'pending') = 'array' then new.data->'pending' else '[]'::jsonb end;
  if tg_op = 'UPDATE' then
    olda := case when jsonb_typeof(old.data->'assignees') = 'array' then old.data->'assignees' else '[]'::jsonb end;
    oldp := case when jsonb_typeof(old.data->'pending') = 'array' then old.data->'pending' else '[]'::jsonb end;
  end if;
  for a in select jsonb_array_elements_text(newa) loop
    if a <> uid and not (olda ? a) and not (newp ? a) then raise exception 'A colega precisa aceitar a tarefa.' using errcode = '42501'; end if;
    if a <> uid and (oldp ? a) and not (newp ? a) then raise exception 'Só a própria pessoa aceita a tarefa.' using errcode = '42501'; end if;
  end loop;
  if tg_op = 'UPDATE' then new.data := jsonb_set(new.data, '{answers}', coalesce(old.data->'answers', '[]'::jsonb));
  else new.data := new.data - 'answers'; end if;
  return new;
end $$;
drop trigger if exists adm_items_task_guard on public.adm_items;
create trigger adm_items_task_guard before insert or update on public.adm_items for each row execute function public.gav_adm_task_guard();

-- A própria pessoa aceita ou recusa a tarefa que uma colega criou para ela.
create or replace function public.gav_adm_task_answer(p_task uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid text := auth.uid()::text; d jsonb; who text;
begin
  select name into who from profiles where id = auth.uid() and active and not archived;
  if who is null then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  select data into d from adm_items where id = p_task and kind = 'tarefa' for update;
  if d is null or jsonb_typeof(d->'pending') <> 'array' or not (d->'pending' ? uid) then raise exception 'Não há nada para responder nesta tarefa.'; end if;
  d := jsonb_set(d, '{pending}', (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements_text(d->'pending') x where x <> uid));
  if not p_accept then d := jsonb_set(d, '{assignees}', (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements_text(coalesce(d->'assignees', '[]'::jsonb)) x where x <> uid)); end if;
  d := jsonb_set(d, '{answers}', coalesce(d->'answers', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('id', uid, 'name', who, 'ok', p_accept, 'at', now())));
  perform set_config('gav.answering', 'on', true);
  update adm_items set data = d where id = p_task;
  perform set_config('gav.answering', 'off', true);
  return d;
end $$;
revoke all on function public.gav_adm_task_answer(uuid, boolean) from public, anon;
grant execute on function public.gav_adm_task_answer(uuid, boolean) to authenticated;

alter table public.adm_items enable row level security;
revoke all on public.adm_items from anon;
grant select, insert, update, delete on public.adm_items to authenticated;
drop policy if exists "adm: leitura" on public.adm_items;
create policy "adm: leitura" on public.adm_items for select to authenticated using (
  kind in (select unnest(public.gav_adm_kinds(false))) and ((select public.is_manager()) or kind not in ('tarefa','tarefa_feita') or created_by = (select auth.uid())
    or (kind = 'tarefa' and (data->'assignees' ? (select auth.uid())::text or id::text in (select unnest(public.gav_adm_tasks_visible()))))
    or (kind = 'tarefa_feita' and data->>'task' in (select unnest(public.gav_adm_tasks_visible())))));
drop policy if exists "adm: inclusão" on public.adm_items;
create policy "adm: inclusão" on public.adm_items for insert to authenticated with check (
  (public.gav_adm_can(kind, true)
    and (kind <> 'tarefa_feita' or public.is_manager() or public.gav_adm_task_mine(data->>'task') or public.gav_adm_task_office(data->>'task'))
    and (kind <> 'tarefa_transf' or ((public.is_manager() or public.gav_adm_task_office(data->>'task'))
      -- transferência para outra pessoa nasce pendente: só vale depois que quem recebe aceitar
      and (data->>'status' = 'pendente' or data->>'to' = auth.uid()::text or public.is_manager()))))
  -- o administrativo cria tarefa para si e para colegas (as colegas aceitam antes; ver gav_adm_task_guard)
  or (kind = 'tarefa' and public.gav_adm_office()));
drop policy if exists "adm: alteração" on public.adm_items;
create policy "adm: alteração" on public.adm_items for update to authenticated
  using ((public.gav_adm_can(kind, true) and (kind not in ('tarefa_feita','tarefa_transf') or created_by = auth.uid() or public.is_manager()
      or (kind = 'tarefa_transf' and data->>'to' = auth.uid()::text)))
    or (kind = 'tarefa' and created_by = auth.uid() and public.gav_adm_office()))
  -- quem recebe a transferência só responde (aceita ou recusa); não passa a tarefa para outra pessoa
  with check ((public.gav_adm_can(kind, true) and (kind <> 'tarefa_transf' or created_by = auth.uid() or public.is_manager() or data->>'to' = auth.uid()::text)) or (kind = 'tarefa' and created_by = auth.uid() and public.gav_adm_office()));
drop policy if exists "adm: exclusão" on public.adm_items;
create policy "adm: exclusão" on public.adm_items for delete to authenticated
  using ((public.gav_adm_can(kind, true) and (kind not in ('tarefa_feita','tarefa_transf') or created_by = auth.uid() or public.is_manager()) and (kind <> 'pagamento' or public.is_manager()))
    or (kind = 'tarefa' and created_by = auth.uid() and public.gav_adm_office()));

do $$ begin alter publication supabase_realtime add table public.adm_items; exception when duplicate_object then null; end $$;
-- Privacidade. O e-mail de cada pessoa só aparece para a gestão e para a própria pessoa;
-- o resto da equipe vê apenas nome e função (para mostrar quem fez cada coisa).
revoke select on public.profiles from authenticated, anon;
grant select (id, name, role, active, archived, pending, created_at, adm_modules) on public.profiles to authenticated;
create or replace function public.gav_profile_emails() returns table(id uuid, email text)
language sql stable security definer set search_path = public as $$
  select p.id, p.email from profiles p where public.is_manager() or p.id = auth.uid() $$;
revoke all on function public.gav_profile_emails() from public, anon;
grant execute on function public.gav_profile_emails() to authenticated;
-- O aviso em tempo real de perfis não leva o e-mail.
do $$ begin
  begin alter publication supabase_realtime drop table public.profiles; exception when others then null; end;
  begin alter publication supabase_realtime add table public.profiles (id, name, role, active, archived, pending, created_at, adm_modules);
  exception when others then null; end;
end $$;
-- Sem login, nada é lido nem gravado.
revoke all on public.profiles, public.app_state, public.records, public.picks, public.closed, public.config_history,
  public.counts, public.count_progress, public.adm_items from anon;
-- Limpeza: registros, escolhas, fechamentos e fotos só para a gestão e as ASGs.
create or replace function public.gav_cleaning() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active and not archived and role in ('gestor','asg')) $$;
revoke all on function public.gav_cleaning() from public, anon;
grant execute on function public.gav_cleaning() to authenticated;
drop policy if exists "registros: leitura" on public.records;
create policy "registros: leitura" on public.records for select to authenticated using (public.gav_cleaning());
drop policy if exists "escolhas: leitura" on public.picks;
create policy "escolhas: leitura" on public.picks for select to authenticated using (public.gav_cleaning());
drop policy if exists "fechamentos: leitura" on public.closed;
create policy "fechamentos: leitura" on public.closed for select to authenticated using (public.gav_cleaning());
drop policy if exists "histórico: leitura" on public.config_history;
create policy "histórico: leitura" on public.config_history for select to authenticated using (public.gav_cleaning());
drop policy if exists "fotos: leitura" on storage.objects;
create policy "fotos: leitura" on storage.objects for select to authenticated using (bucket_id = 'fotos' and public.gav_cleaning());
drop policy if exists "fotos: envio pela equipe" on storage.objects;
create policy "fotos: envio pela equipe" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.gav_cleaning() and split_part(name, '/', 1) = auth.uid()::text);
-- Fotos das limpezas: só JPEG (o app sempre envia JPEG de até 900 px, ~100 KB) e no máximo 3 MB.
do $$ begin
  update storage.buckets set file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'] where id = 'fotos';
exception when undefined_column then null; end $$;
-- Arquivo da baixa dos vouchers (PDF ou foto), privado: só quem tem acesso às notas (e a gestão) vê e envia.
insert into storage.buckets(id, name, public) values ('vouchers', 'vouchers', false) on conflict (id) do update set public = false;
do $$ begin
  update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'] where id = 'vouchers';
exception when undefined_column then null; end $$;
drop policy if exists "vouchers: leitura" on storage.objects;
create policy "vouchers: leitura" on storage.objects for select to authenticated using (bucket_id = 'vouchers' and public.gav_adm_can('nota', false));
drop policy if exists "vouchers: envio" on storage.objects;
create policy "vouchers: envio" on storage.objects for insert to authenticated with check (bucket_id = 'vouchers' and public.gav_adm_can('nota', true));
drop policy if exists "vouchers: exclusão" on storage.objects;
create policy "vouchers: exclusão" on storage.objects for delete to authenticated using (bucket_id = 'vouchers' and public.gav_adm_can('nota', true));
-- Nota fiscal escaneada dos pedidos (PDF ou foto), privada: só quem tem acesso aos pedidos (e a gestão).
insert into storage.buckets(id, name, public) values ('pedidos', 'pedidos', false) on conflict (id) do update set public = false;
do $$ begin
  update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'] where id = 'pedidos';
exception when undefined_column then null; end $$;
drop policy if exists "pedidos: leitura" on storage.objects;
create policy "pedidos: leitura" on storage.objects for select to authenticated using (bucket_id = 'pedidos' and public.gav_adm_can('pedido', false));
drop policy if exists "pedidos: envio" on storage.objects;
create policy "pedidos: envio" on storage.objects for insert to authenticated with check (bucket_id = 'pedidos' and public.gav_adm_can('pedido', true));
drop policy if exists "pedidos: exclusão" on storage.objects;
create policy "pedidos: exclusão" on storage.objects for delete to authenticated using (bucket_id = 'pedidos' and public.gav_adm_can('pedido', true));
-- Comprovante de cada pagamento dos caixas (recibo assinado ou nota fiscal, conforme o caixa), privado: só quem tem acesso aos caixas (e a gestão).
insert into storage.buckets(id, name, public) values ('caixas', 'caixas', false) on conflict (id) do update set public = false;
do $$ begin
  update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'] where id = 'caixas';
exception when undefined_column then null; end $$;
drop policy if exists "caixas: leitura" on storage.objects;
create policy "caixas: leitura" on storage.objects for select to authenticated using (bucket_id = 'caixas' and public.gav_adm_can('pagamento', false));
drop policy if exists "caixas: envio" on storage.objects;
create policy "caixas: envio" on storage.objects for insert to authenticated with check (bucket_id = 'caixas' and public.gav_adm_can('pagamento', true));
drop policy if exists "caixas: exclusão" on storage.objects;
create policy "caixas: exclusão" on storage.objects for delete to authenticated using (bucket_id = 'caixas' and public.gav_adm_can('pagamento', true));
-- Senha definida pela gestão segue a mesma regra do login: pelo menos 10 caracteres, com letras e números.
create or replace function public.admin_set_login(target uuid, new_email text default null, new_password text default null)
returns void language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not public.is_manager() then raise exception 'Somente a gestão pode alterar acessos.'; end if;
  if new_password is not null and new_password <> '' and (length(new_password) < 10 or new_password !~ '[A-Za-z]' or new_password !~ '[0-9]') then
    raise exception 'A senha precisa ter pelo menos 10 caracteres, com letras e números.' using errcode = '22023';
  end if;
  if new_email is not null and new_email <> '' then
    update auth.users set email = lower(new_email), updated_at = now() where id = target;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', lower(new_email)) where user_id = target and provider = 'email';
  end if;
  if new_password is not null and new_password <> '' then
    update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now() where id = target;
    -- Senha nova encerra os acessos abertos da pessoa (celular perdido, troca de equipe). Quem troca a própria continua.
    if target is distinct from auth.uid() then
      begin execute 'delete from auth.sessions where user_id = $1' using target;
      exception when others then raise notice 'Sessões não encerradas: %', sqlerrm; end;
    end if;
  end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = target;
end $$;
revoke all on function public.admin_set_login(uuid, text, text) from public, anon;
grant execute on function public.admin_set_login(uuid, text, text) to authenticated;
-- Contagem do salão: a gestão corrige a quantidade de um item específico de uma contagem enviada.
-- Fica no histórico da contagem (quem, quando, de quanto para quanto e o motivo).
create or replace function public.gav_count_set_item(p_key text, p_item text, p_qty integer, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur record; who text; old_qty integer; had boolean; new_items jsonb; saved record;
begin
  if not public.is_manager() then raise exception 'Somente a gestão pode alterar a contagem.' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 1000000 then raise exception 'Quantidade inválida.' using errcode = '22023'; end if;
  if length(trim(coalesce(p_item, ''))) = 0 or length(p_item) > 120 then raise exception 'Item inválido.' using errcode = '22023'; end if;
  select * into cur from counts where key = p_key for update;
  if not found then raise exception 'Contagem não encontrada.'; end if;
  select exists(select 1 from jsonb_array_elements(cur.items) x where x->>'name' = p_item),
         (select (x->>'qty')::integer from jsonb_array_elements(cur.items) x where x->>'name' = p_item limit 1)
    into had, old_qty;
  if had and old_qty = p_qty then return to_jsonb(cur); end if;
  if had then
    select jsonb_agg(case when x->>'name' = p_item then jsonb_set(x, '{qty}', to_jsonb(p_qty)) else x end order by o)
      into new_items from jsonb_array_elements(cur.items) with ordinality t(x, o);
  else
    new_items := cur.items || jsonb_build_array(jsonb_build_object('name', p_item, 'qty', p_qty));
  end if;
  select name into who from profiles where id = auth.uid();
  update counts set items = new_items, updated_at = now(),
    history = coalesce(history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('status', 'gestao', 'item', p_item, 'from', old_qty, 'to', p_qty,
      'reason', nullif(left(trim(coalesce(p_reason, '')), 200), ''), 'by', who, 'by_id', auth.uid(), 'at', now()))
    where key = p_key returning * into saved;
  return to_jsonb(saved);
end $$;
revoke all on function public.gav_count_set_item(text, text, integer, text) from public, anon;
grant execute on function public.gav_count_set_item(text, text, integer, text) to authenticated;
-- Contagem com reposição: em cada item o garçom pode informar quanto chegou desde a contagem anterior ("in")
-- ou que a contagem anterior estava errada ("fix"). Assim a saída do dia não some quando a quantidade sobe.
create or replace function public.gav_count_items(p_items jsonb, p_min int)
returns jsonb language plpgsql immutable set search_path = public as $$
declare it jsonb; q numeric; a numeric; clean jsonb := '[]'; row jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < p_min or jsonb_array_length(p_items) > 200 then raise exception 'Contagem inválida.'; end if;
  for it in select x from jsonb_array_elements(p_items) x loop
    if jsonb_typeof(it->'name') is distinct from 'string' or length(trim(it->>'name')) = 0 or length(it->>'name') > 120 then raise exception 'Item inválido.'; end if;
    if jsonb_typeof(it->'qty') is distinct from 'number' then raise exception 'Quantidade inválida em %.', it->>'name'; end if;
    q := (it->>'qty')::numeric;
    if q < 0 or q > 1000000 or q <> trunc(q) then raise exception 'Quantidade inválida em %.', it->>'name'; end if;
    row := jsonb_build_object('name', trim(it->>'name'), 'qty', q::bigint);
    if it ? 'in' and jsonb_typeof(it->'in') = 'number' then
      a := (it->>'in')::numeric;
      if a < 0 or a > 1000000 or a <> trunc(a) then raise exception 'Reposição inválida em %.', it->>'name'; end if;
      if a > 0 then row := row || jsonb_build_object('in', a::bigint); end if;
    end if;
    if jsonb_typeof(it->'fix') = 'boolean' and (it->>'fix')::boolean then row := row || jsonb_build_object('fix', true); end if;
    clean := clean || jsonb_build_array(row);
  end loop;
  return clean;
end $$;
revoke all on function public.gav_count_items(jsonb, int) from public, anon, authenticated;

-- Dia da contagem do Bar: o turno da noite passa da meia-noite, então até as 2h ainda vale o dia anterior (mesma regra de countDay no app).
create or replace function public.gav_count_day(p_now timestamptz default now()) returns date
language sql stable set search_path = public as $$ select ((p_now at time zone 'America/Sao_Paulo') - interval '2 hours')::date $$;
revoke all on function public.gav_count_day(timestamptz) from public, anon;
grant execute on function public.gav_count_day(timestamptz) to authenticated;
-- A contagem anterior ao turno (para o garçom ver se o número subiu). Só os números, só para garçom e gestão.
create or replace function public.gav_count_previous(p_shift text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date := gav_count_day(); r record;
begin
  if not (public.is_manager() or public.gav_can_count()) then
    raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if p_shift is null or p_shift not in ('DIA','NOITE') then raise exception 'Turno inválido.'; end if;
  select key, date, shift, items into r from counts
   where date < d or (date = d and p_shift = 'NOITE' and shift = 'DIA')
   order by date desc, (shift = 'NOITE') desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('key', r.key, 'date', r.date, 'shift', r.shift, 'items', r.items);
end $$;
revoke all on function public.gav_count_previous(text) from public, anon;
grant execute on function public.gav_count_previous(text) to authenticated;
-- O garçom desiste do turno que abriu (ex.: era a contagem do dia, não a da noite): libera o andamento dele naquele turno.
drop function if exists public.gav_count_progress_release(text);
create or replace function public.gav_count_progress_release(p_shift text, p_phase text default 'saida')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.gav_can_count_shift(p_shift) then
    raise exception 'Você não está liberado para a contagem do Bar.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(gav_count_key(gav_count_day(), p_shift, 'saida'), 52741));
  delete from count_progress where key = gav_count_day()::text || ':' || p_shift || case when p_phase = 'entrada' then ':E' else '' end and waiter_id = auth.uid();
end $$;
revoke all on function public.gav_count_progress_release(text, text) from public, anon;
grant execute on function public.gav_count_progress_release(text, text) to authenticated;
-- Nenhuma função do app pode ser chamada sem login. Quem tem login continua com o que já tinha.
do $$ declare f record; logged boolean; begin
  for f in select p.oid, p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'gav%' or p.proname in ('is_member','is_manager','admin_set_login','admin_delete_user')) loop
    logged := has_function_privilege('authenticated', f.oid, 'execute');
    execute format('revoke execute on function %s from public, anon', f.sig);
    if logged then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
-- Endurecimento pedido pelo Security Advisor do Supabase:
-- 1) Toda função do public com search_path fixo.
--    Só as funções do app (gav_*, is_member, is_manager, admin_*); funções de extensões ficam como estão.
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'gav%' or p.proname in ('is_member','is_manager','admin_set_login','admin_delete_user'))
             and not exists(select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
             and not exists(select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c where c like 'search_path=%') loop
    begin execute format('alter function %s set search_path = public', f.sig);
    exception when others then raise notice 'search_path não ajustado em %: %', f.sig, sqlerrm; end;
  end loop;
end $$;
-- 2) Funções de gatilho não são chamadas por ninguém (o gatilho dispara sozinho).
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype and p.proname like 'gav%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
-- 3) As verificações de permissão usadas pelas regras de acesso ficam no schema "private", que a API não expõe.
--    No public fica só uma ponte simples (sem privilégio especial) com o mesmo nome, então as regras continuam iguais.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
do $$ declare h text; o oid; def text; args text; params text; rt text; begin
  foreach h in array array['is_member','is_manager','gav_cleaning','gav_adm_modules','gav_adm_office','gav_adm_office_assigned','gav_adm_can','gav_adm_task_mine','gav_adm_task_office','gav_adm_kinds','gav_adm_tasks_visible','gav_bar_count_by','gav_can_count','gav_bar_count_by_shift','gav_can_count_shift'] loop
    select p.oid into o from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = h;
    if o is null then continue; end if;
    if (select prosecdef from pg_proc where oid = o) then
      -- cópia fiel (com SECURITY DEFINER) no schema private
      def := pg_get_functiondef(o);
      def := regexp_replace(def, 'FUNCTION public\.' || h || '\(', 'FUNCTION private.' || h || '(');
      execute def;
      args := pg_get_function_arguments(o); rt := pg_get_function_result(o);
      select coalesce(string_agg(quote_ident(a), ', ' order by i), '') into params from unnest((select proargnames from pg_proc where oid = o)) with ordinality t(a, i);
      execute format('create or replace function public.%I(%s) returns %s language sql stable security invoker set search_path = public as $w$ select private.%I(%s) $w$', h, args, rt, h, params);
    end if;
    execute format('revoke all on function private.%I(%s) from public, anon', h, pg_get_function_identity_arguments(o));
    execute format('grant execute on function private.%I(%s) to authenticated', h, pg_get_function_identity_arguments(o));
    execute format('revoke all on function public.%I(%s) from public, anon', h, pg_get_function_identity_arguments(o));
    execute format('grant execute on function public.%I(%s) to authenticated', h, pg_get_function_identity_arguments(o));
  end loop;
end $$;
-- Primeiro gestor: sem e-mail fixo no código (o repositório é público). A gestão já existe; remove a regra antiga.
drop trigger if exists gav_first_manager on auth.users;
drop function if exists public.gav_first_manager();
-- Desempenho: nas regras de acesso, "quem é a pessoa" e "é da gestão?" são calculados uma vez por consulta, não a cada linha.
-- O resultado é o mesmo (recomendação da Supabase para RLS). Pode rodar de novo sem problema; os outros arquivos .sql chamam no fim.
create or replace function private.gav_fast_policies() returns void
language plpgsql set search_path = public as $$
declare p record; q text; w text;
  re constant text := '(?<!SELECT )(?<!SELECT public\.)(auth\.uid\(\)|(public\.)?(is_manager|is_member|gav_cleaning|gav_adm_office|gav_stock_member|gav_can_count|gav_today|gav_count_day)\(\))';
begin
  for p in select * from pg_policies where schemaname = 'public' loop
    q := regexp_replace(p.qual, re, '(SELECT \1)', 'g'); w := regexp_replace(p.with_check, re, '(SELECT \1)', 'g');
    if q is distinct from p.qual or w is distinct from p.with_check then
      execute format('alter policy %I on public.%I', p.policyname, p.tablename) || coalesce(' using (' || q || ')', '') || coalesce(' with check (' || w || ')', '');
    end if;
  end loop;
end $$;
revoke all on function private.gav_fast_policies() from public, anon, authenticated;
select private.gav_fast_policies();
commit;
