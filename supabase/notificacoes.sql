-- Notificações no celular e no computador (Web Push).
-- Cole no SQL Editor e clique em Run. Pode ser executado de novo sem perder dados.
--
-- Como funciona:
--  * cada aparelho que ativa as notificações fica registrado em push_subs, ligado a quem está logado;
--  * quando algo acontece (tarefa nova, transferência, pagamento, cadastro...), um gatilho põe o aviso em push_queue;
--  * a função gav-push (Edge Function) pega a fila e entrega nos aparelhos; no horário de cada um, manda o resumo do dia.
-- Ninguém do app lê essas tabelas diretamente: só a função do servidor (service_role) e as funções abaixo.
begin;

create table if not exists public.push_subs(
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  daily boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs(user_id);
-- Horário do resumo do dia de cada pessoa (Brasília).
alter table public.push_subs add column if not exists daily_at time not null default '07:30';

create table if not exists public.push_queue(
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null default '',
  go text not null default '',
  tag text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
-- Aviso só para um aparelho (o teste vai só para onde foi pedido).
alter table public.push_queue add column if not exists endpoint text;
alter table public.push_queue add column if not exists daily boolean not null default false;
alter table public.push_queue add column if not exists attempts integer not null default 0;
alter table public.push_queue add column if not exists next_attempt_at timestamptz not null default now();
alter table public.push_queue add column if not exists lease_token uuid;
alter table public.push_queue add column if not exists delivered_endpoints text[] not null default '{}';
alter table public.push_queue add column if not exists failed_at timestamptz;
create index if not exists push_queue_pending on public.push_queue(id) where sent_at is null;

create table if not exists public.push_daily(
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  primary key(user_id, day)
);

-- Chaves VAPID do servidor (criadas pela própria função gav-push na primeira vez). A privada nunca sai do servidor.
create table if not exists public.push_keys(
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);

-- Segredo do agendador: só o banco (pg_cron) e a função gav-push leem. Sem ele, ninguém de fora dispara a fila.
create table if not exists public.push_cron(
  id int primary key default 1 check (id = 1),
  secret text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
);
insert into public.push_cron(id) values (1) on conflict (id) do nothing;
alter table public.push_cron enable row level security;
revoke all on public.push_cron from public, anon, authenticated;

alter table public.push_subs enable row level security;
alter table public.push_queue enable row level security;
alter table public.push_daily enable row level security;
alter table public.push_keys enable row level security;
revoke all on public.push_subs, public.push_queue, public.push_daily, public.push_keys from public, anon, authenticated;
revoke all on sequence public.push_queue_id_seq from public, anon, authenticated;
do $$ begin
  execute 'grant all on public.push_subs, public.push_queue, public.push_daily, public.push_keys to service_role';
  execute 'grant select on public.push_cron to service_role';
  execute 'grant usage, select on sequence public.push_queue_id_seq to service_role';
exception when undefined_object then null; end $$;

-- Põe um aviso na fila de uma pessoa. Não avisa quem fez a ação nem quem não tem aparelho cadastrado.
create or replace function public.gav_push_add(p_user uuid, p_title text, p_body text, p_go text, p_tag text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  if not exists(select 1 from push_subs where user_id = p_user) then return; end if;
  if not exists(select 1 from profiles where id = p_user and active and not archived and not coalesce(pending, false)) then return; end if;
  insert into push_queue(user_id, title, body, go, tag) values (p_user, left(p_title, 120), left(coalesce(p_body, ''), 240), coalesce(p_go, ''), p_tag);
end $$;

create or replace function public.gav_push_managers(p_title text, p_body text, p_go text, p_tag text default null)
returns void language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  for m in select id from profiles where role = 'gestor' and active and not archived and not coalesce(pending, false) loop
    perform gav_push_add(m, p_title, p_body, p_go, p_tag);
  end loop;
end $$;

create or replace function public.gav_push_who() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(split_part(trim(name), ' ', 1), '') from profiles where id = auth.uid()), 'Alguém')
$$;

create or replace function public.gav_push_money(v numeric) returns text language sql immutable set search_path = public as $$
  select 'R$ ' || translate(to_char(coalesce(v, 0), 'FM999G999G990D00'), ',.', '.,')
$$;

-- Administrativo: tarefas, transferências, pagamentos e pedidos.
create or replace function public.gav_push_adm() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := gav_push_who(); t text := coalesce(new.data->>'title', ''); u text; a jsonb;
begin
  if new.kind = 'tarefa' then
    -- Pessoa nova na tarefa (já valendo).
    for u in select x from jsonb_array_elements_text(coalesce(new.data->'assignees', '[]')) x
             where not coalesce(new.data->'pending', '[]') ? x
               and (tg_op = 'INSERT' or not coalesce(old.data->'assignees', '[]') ? x) loop
      perform gav_push_add(u::uuid, 'Nova tarefa para você', t, 'o-tasks', 'tarefa:' || new.id);
    end loop;
    -- Tarefa criada por uma colega, esperando o aceite.
    for u in select x from jsonb_array_elements_text(coalesce(new.data->'pending', '[]')) x
             where tg_op = 'INSERT' or not coalesce(old.data->'pending', '[]') ? x loop
      perform gav_push_add(u::uuid, who || ' criou uma tarefa para você', t || ' · toque para aceitar ou recusar', 'o-tasks', 'tarefa:' || new.id);
    end loop;
    -- Resposta a uma tarefa que eu criei.
    if tg_op = 'UPDATE' then
      for a in select x from jsonb_array_elements(coalesce(new.data->'answers', '[]')) x
               where not coalesce(old.data->'answers', '[]') @> jsonb_build_array(x) loop
        perform gav_push_add(new.created_by, coalesce(nullif(split_part(a->>'name', ' ', 1), ''), who) || case when (a->>'ok')::boolean then ' aceitou' else ' recusou' end || ' a tarefa', t, 'o-tasks');
      end loop;
    end if;
  elsif new.kind = 'tarefa_transf' then
    if tg_op = 'INSERT' and new.data->>'status' = 'pendente' then
      perform gav_push_add((new.data->>'to')::uuid, who || ' quer passar uma tarefa para você', t || ' · toque para aceitar ou recusar', 'o-tasks', 'transf:' || new.id);
    elsif tg_op = 'UPDATE' and old.data->>'status' = 'pendente' and new.data->>'status' in ('aceita', 'recusada') then
      perform gav_push_add(new.created_by, who || case when new.data->>'status' = 'aceita' then ' aceitou' else ' recusou' end || ' a tarefa', t, 'o-tasks');
    end if;
  elsif new.kind = 'contrato' and tg_op = 'INSERT' then
    for u in select p.id::text from profiles p where p.role in ('contratos', 'analista') and p.active and not p.archived and not coalesce(p.pending, false)
             and 'contratos' = any(coalesce(p.adm_modules, case p.role when 'analista' then array['notas','pedidos','caixas'] else array['contratos','chamados'] end)) loop
      perform gav_push_add(u::uuid, 'Novo contrato para auditar', coalesce(new.data->>'cliente', '') || ' · lançado por ' || who, 'o-contracts', 'contrato:' || new.id);
    end loop;
  elsif new.kind = 'pagamento' and tg_op = 'INSERT' and not coalesce((new.data->>'cancelled')::boolean, false) then
    perform gav_push_managers('Novo pagamento para transferir', gav_push_money((new.data->>'value')::numeric) || ' · ' || coalesce(new.data->>'recipient', '') || ' · lançado por ' || who, 'o-cash', 'pagamento:' || new.id);
  elsif new.kind = 'pedido' and new.data->>'status' = 'nao_conforme' and not coalesce((new.data->>'resolved')::boolean, false)
        and (tg_op = 'INSERT' or old.data->>'status' is distinct from 'nao_conforme') then
    perform gav_push_managers('Pedido com pendência', coalesce(new.data->>'supplier', '') || ' · ' || coalesce(new.data->>'issues', ''), 'o-orders', 'pedido:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists gav_push_adm on public.adm_items;
create trigger gav_push_adm after insert or update on public.adm_items for each row execute function public.gav_push_adm();

-- Cadastro novo esperando a aprovação da gestão.
create or replace function public.gav_push_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.pending, false) and (tg_op = 'INSERT' or not coalesce(old.pending, false)) then
    perform gav_push_managers('Cadastro aguardando aprovação', new.name, 'g-asgs', 'cadastro:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists gav_push_profile on public.profiles;
create trigger gav_push_profile after insert or update of pending on public.profiles for each row execute function public.gav_push_profile();

-- Contagem: pedido de correção para a gestão e a resposta para o garçom.
create or replace function public.gav_push_count() returns trigger language plpgsql security definer set search_path = public as $$
declare h jsonb;
begin
  if new.correction is not null and old.correction is null then
    perform gav_push_managers('Correção de contagem para aprovar',
      case new.shift when 'DIA' then 'Dia' when 'NOITE' then 'Noite' else coalesce(new.shift, '') end || ' de ' || to_char(new.date, 'DD/MM') || ' · ' || coalesce(new.correction->>'waiter_name', ''), 'g-fixes', 'correcao:' || new.key);
  elsif new.correction is null and old.correction is not null then
    h := new.history->-1;
    perform gav_push_add((old.correction->>'waiter_id')::uuid,
      'Sua correção da contagem foi ' || coalesce(h->>'status', 'respondida'),
      case new.shift when 'DIA' then 'Dia' when 'NOITE' then 'Noite' else coalesce(new.shift, '') end || ' de ' || to_char(new.date, 'DD/MM'), 'w-home');
  end if;
  return null;
end $$;
drop trigger if exists gav_push_count on public.counts;
create trigger gav_push_count after update of correction on public.counts for each row execute function public.gav_push_count();

-- O aparelho de quem está logado: ativar, desativar, resumo do dia (sim/não e horário), teste e situação.
drop function if exists public.gav_push_device(text, text, text, text, boolean);
create or replace function public.gav_push_device(p_op text, p_endpoint text default null, p_p256dh text default null, p_auth text default null, p_daily boolean default null, p_time text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists(select 1 from profiles where id = me and active and not archived and not coalesce(pending, false)) then
    raise exception 'Entre com o seu login para ativar as notificações.' using errcode = '42501'; end if;
  if p_op = 'subscribe' then
    -- Só os serviços de notificação dos navegadores (Google, Mozilla, Apple e Microsoft): o servidor não envia para outro endereço.
    if coalesce(p_endpoint, '') !~ '^https://(([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)|android\.googleapis\.com)/' or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,30}$' then
      raise exception 'Aparelho inválido para notificações.' using errcode = '22023'; end if;
    -- Um aparelho é de quem está logado nele agora.
    insert into push_subs(endpoint, user_id, p256dh, auth, daily, daily_at)
      values (p_endpoint, me, p_p256dh, p_auth, coalesce(p_daily, (select bool_or(daily) from push_subs where user_id = me), true),
              coalesce((select max(daily_at) from push_subs where user_id = me), time '07:30'))
      on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        daily = case when push_subs.user_id = excluded.user_id then push_subs.daily else excluded.daily end,
        daily_at = case when push_subs.user_id = excluded.user_id then push_subs.daily_at else excluded.daily_at end;
  elsif p_op = 'unsubscribe' then
    delete from push_subs where endpoint = p_endpoint and user_id = me;
  elsif p_op = 'daily' then
    if p_time is not null and p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Horário inválido.' using errcode = '22023'; end if;
    update push_subs set daily = coalesce(p_daily, daily), daily_at = coalesce(p_time::time, daily_at) where user_id = me;
  elsif p_op = 'test' then
    if not exists(select 1 from push_subs where user_id = me and endpoint = p_endpoint) then raise exception 'Ative as notificações neste aparelho primeiro.'; end if;
    -- Um teste de cada vez: o novo substitui os que ainda não saíram (não empilha se a entrega atrasar).
    delete from push_queue q where q.user_id = me and q.tag = 'teste' and q.endpoint = p_endpoint and q.attempts = 0 and q.sent_at is null;
    insert into push_queue(user_id, title, body, go, tag, endpoint) values (me, 'Notificações ativadas ✓', 'É assim que os avisos do GAV vão chegar.', '', 'teste', p_endpoint);
  elsif p_op is distinct from 'status' then
    raise exception 'Operação inválida.' using errcode = '22023';
  end if;
  return jsonb_build_object('devices', (select count(*) from push_subs where user_id = me),
    'here', exists(select 1 from push_subs where user_id = me and endpoint = p_endpoint),
    'daily', coalesce((select bool_or(daily) from push_subs where user_id = me), true),
    'time', coalesce(to_char((select max(daily_at) from push_subs where user_id = me), 'HH24:MI'), '07:30'));
end $$;

-- Só para a função do servidor: pega os avisos da fila (cada aviso sai uma vez, mesmo com duas execuções juntas).
drop function if exists public.gav_push_claim();
create or replace function public.gav_push_claim()
returns table(id bigint, user_id uuid, title text, body text, go text, tag text, endpoint text)
language plpgsql security definer set search_path = public as $$
begin
  delete from push_queue q where q.created_at < now() - interval '7 days';
  return query
    update push_queue q set sent_at = now()
    where q.id in (select x.id from push_queue x where x.sent_at is null and x.failed_at is null and x.lease_token is null and x.created_at > now() - interval '1 day' order by x.id limit 300 for update skip locked)
    returning q.id, q.user_id, q.title, q.body, q.go, q.tag, q.endpoint;
end $$;

-- A mesma regra de repetição do app (uma vez, diária, semanal, mensal), para o resumo do dia contar as tarefas de hoje.
create or replace function public.gav_push_occurs(p_start date, p_end date, r jsonb, d date) returns boolean
language plpgsql immutable set search_path = public as $$
declare t text := coalesce(r->>'type', 'once'); every int := greatest(1, coalesce(nullif(r->>'every', '')::int, 1)); dayn int; last int;
begin
  if p_start is null or d < p_start or (p_end is not null and d > p_end) then return false; end if;
  if t = 'once' then return d = p_start; end if;
  if t = 'dates' then return coalesce((r->'dates') @> to_jsonb(d), false); end if;
  if t = 'daily' then return (d - p_start) % every = 0; end if;
  if t = 'weekly' then
    if jsonb_array_length(coalesce(r->'weekdays', '[]')) > 0 then
      if not (r->'weekdays') @> to_jsonb(extract(dow from d)::int) then return false; end if;
    elsif extract(dow from d) <> extract(dow from p_start) then return false; end if;
    return ((d - (p_start - extract(dow from p_start)::int)) / 7) % every = 0;
  end if;
  if t = 'monthly' then
    dayn := coalesce(nullif(r->>'day', '')::int, 1);
    last := extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int;
    if extract(day from d)::int <> least(dayn, last) then return false; end if;
    return ((extract(year from d) - extract(year from p_start)) * 12 + extract(month from d) - extract(month from p_start))::int % every = 0;
  end if;
  return false;
end $$;

-- Só para a função do servidor: o resumo do dia de cada pessoa, uma vez por dia, a partir do horário que ela escolheu (padrão 7h30, Brasília).
create or replace function public.gav_push_daily_claim(p_now timestamptz default now())
returns table(user_id uuid, title text, body text, go text)
language plpgsql security definer set search_path = public as $$
declare local timestamp := p_now at time zone 'America/Sao_Paulo'; d date := (p_now at time zone 'America/Sao_Paulo')::date;
  r record; parts text[]; n int; msg text; mods text[];
begin
  for r in select p.id, p.name, p.role from profiles p
           where p.active and not p.archived and not coalesce(p.pending, false)
             and exists(select 1 from push_subs s where s.user_id = p.id and s.daily and s.daily_at <= local::time)
             and not exists(select 1 from push_daily x where x.user_id = p.id and x.day = d) loop
    insert into push_daily(user_id, day) values (r.id, d) on conflict do nothing;
    if not found then continue; end if;
    parts := '{}';
    if r.role = 'gestor' then
      select count(*) into n from adm_items where kind = 'pagamento' and not coalesce((data->>'cancelled')::boolean, false)
        and data->'paid' is null and coalesce(data->>'status', '') <> 'pago';
      if n > 0 then parts := parts || (n || case when n = 1 then ' pagamento para transferir' else ' pagamentos para transferir' end); end if;
      select count(*) into n from profiles where coalesce(pending, false) and not archived;
      if n > 0 then parts := parts || (n || case when n = 1 then ' cadastro para aprovar' else ' cadastros para aprovar' end); end if;
      select count(*) into n from counts where correction is not null;
      if n > 0 then parts := parts || (n || case when n = 1 then ' correção de contagem' else ' correções de contagem' end); end if;
      select count(*) into n from adm_items where kind = 'pedido' and data->>'status' = 'nao_conforme' and not coalesce((data->>'resolved')::boolean, false);
      if n > 0 then parts := parts || (n || case when n = 1 then ' pedido com pendência' else ' pedidos com pendência' end); end if;
      msg := case when cardinality(parts) > 0 then array_to_string(parts, ' · ') || '. Toque para ver o resumo do dia.' else 'Toque para ver o resumo do dia.' end;
    elsif r.role in ('analista', 'contratos') then
      mods := coalesce((select adm_modules from profiles where id = r.id), case r.role when 'analista' then array['notas','pedidos','caixas'] else array['contratos','chamados'] end);
      select count(*) into n from adm_items t where t.kind = 'tarefa' and coalesce((t.data->>'active')::boolean, true)
        and coalesce(t.data->>'mode', '') <> 'pontual' and t.data->'assignees' ? r.id::text and not coalesce(t.data->'pending', '[]') ? r.id::text
        and d >= greatest(coalesce(nullif(t.data->>'start', '')::date, d), (t.created_at at time zone 'America/Sao_Paulo')::date)
        and gav_push_occurs(coalesce(nullif(t.data->>'start', '')::date, d), nullif(t.data->>'end', '')::date, t.data->'repeat', d);
      if n > 0 then parts := parts || (n || case when n = 1 then ' tarefa para hoje' else ' tarefas para hoje' end); end if;
      select count(*) into n from adm_items t where t.kind = 'tarefa' and coalesce((t.data->>'active')::boolean, true) and t.data->>'mode' = 'pontual'
        and t.data->'assignees' ? r.id::text and not coalesce(t.data->'pending', '[]') ? r.id::text
        and not exists(select 1 from adm_items f where f.kind = 'tarefa_feita' and f.data->>'task' = t.id::text);
      if n > 0 then parts := parts || (n || case when n = 1 then ' pontual em aberto' else ' pontuais em aberto' end); end if;
      select count(*) into n from adm_items t where (t.kind = 'tarefa' and coalesce(t.data->'pending', '[]') ? r.id::text)
        or (t.kind = 'tarefa_transf' and t.data->>'to' = r.id::text and t.data->>'status' = 'pendente' and coalesce(nullif(t.data->>'date', '')::date, d) >= d);
      if n > 0 then parts := parts || (n || ' para aceitar'); end if;
      if 'contratos' = any(mods) then select count(*) into n from adm_items where kind = 'contrato' and data->'audit' is null;
        if n > 0 then parts := parts || (n || case when n = 1 then ' contrato sem auditoria' else ' contratos sem auditoria' end); end if; end if;
      if 'chamados' = any(mods) then select count(*) into n from adm_items where kind = 'chamado' and coalesce(data->>'status', '') <> 'feito';
        if n > 0 then parts := parts || (n || case when n = 1 then ' chamado aberto' else ' chamados abertos' end); end if; end if;
      if 'pedidos' = any(mods) then select count(*) into n from adm_items where kind = 'pedido' and data->>'status' = 'nao_conforme' and not coalesce((data->>'resolved')::boolean, false);
        if n > 0 then parts := parts || (n || case when n = 1 then ' pedido com pendência' else ' pedidos com pendência' end); end if; end if;
      msg := case when cardinality(parts) > 0 then array_to_string(parts, ' · ') || '.' else 'Nenhuma pendência por enquanto. Toque para ver o dia.' end;
    elsif r.role = 'garcom' then msg := 'Hoje tem a contagem do dia e a da noite.';
    else msg := 'Toque para ver a sua lista de hoje.';
    end if;
    user_id := r.id; title := case when local::time < time '12:00' then 'Bom dia, ' when local::time < time '18:00' then 'Boa tarde, ' else 'Boa noite, ' end || coalesce(nullif(split_part(trim(r.name), ' ', 1), ''), '') || '!'; body := msg; go := '';
    return next;
  end loop;
  delete from push_daily where day < d - 7;
end $$;

-- A entrega do resumo usa a mesma fila dos demais avisos. Gerar e enfileirar é uma só operação.
create or replace function public.gav_push_enqueue_daily()
returns void language sql security definer set search_path = public as $$
  insert into push_queue(user_id, title, body, go, tag, daily)
    select d.user_id, d.title, d.body, 'day-summary', 'bom-dia', true
    from gav_push_daily_claim() d;
$$;

-- Reserva um lote por dois minutos. Outra execução só pode pegar os mesmos avisos depois que a reserva vencer.
create or replace function public.gav_push_take(p_token uuid)
returns table(id bigint, user_id uuid, title text, body text, go text, tag text, endpoint text, daily boolean, delivered_endpoints text[])
language plpgsql security definer set search_path = public as $$
begin
  if p_token is null then raise exception 'Reserva inválida.' using errcode = '22023'; end if;
  delete from push_queue q where q.created_at < now() - interval '7 days';
  update push_queue q set failed_at = now(), lease_token = null
    where q.sent_at is null and q.failed_at is null and q.attempts >= 6 and q.next_attempt_at <= now();
  return query
    update push_queue q set lease_token = p_token, next_attempt_at = now() + interval '2 minutes', attempts = q.attempts + 1
    where q.id in (
      select x.id from push_queue x
      where x.sent_at is null and x.failed_at is null and x.next_attempt_at <= now() and x.attempts < 6
        and x.created_at > now() - case when x.daily then interval '10 hours' else interval '1 day' end
      order by x.id limit 40 for update skip locked
    )
    returning q.id, q.user_id, q.title, q.body, q.go, q.tag, q.endpoint, q.daily, q.delivered_endpoints;
end $$;

-- Confirma apenas o lote reservado pelo processo que enviou. Aparelhos que já receberam ficam fora da próxima tentativa.
create or replace function public.gav_push_finish(p_id bigint, p_token uuid, p_delivered text[], p_retry boolean, p_failed boolean)
returns void language sql security definer set search_path = public as $$
  update push_queue q set
    delivered_endpoints = array(select distinct unnest(q.delivered_endpoints || coalesce(p_delivered, '{}'))),
    lease_token = null,
    sent_at = case when not p_retry and (not p_failed or cardinality(q.delivered_endpoints || coalesce(p_delivered, '{}')) > 0) then now() end,
    failed_at = case when (p_retry and q.attempts >= 6) or (not p_retry and p_failed and cardinality(q.delivered_endpoints || coalesce(p_delivered, '{}')) = 0) then now() end,
    next_attempt_at = now() + (least(30, power(2, q.attempts - 1)) * interval '1 minute')
  where q.id = p_id and q.lease_token = p_token and q.sent_at is null and q.failed_at is null;
$$;

revoke all on function public.gav_push_add(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.gav_push_managers(text, text, text, text) from public, anon, authenticated;
revoke all on function public.gav_push_who() from public, anon, authenticated;
revoke all on function public.gav_push_money(numeric) from public, anon, authenticated;
revoke all on function public.gav_push_occurs(date, date, jsonb, date) from public, anon, authenticated;
revoke all on function public.gav_push_adm() from public, anon, authenticated;
revoke all on function public.gav_push_profile() from public, anon, authenticated;
revoke all on function public.gav_push_count() from public, anon, authenticated;
revoke all on function public.gav_push_claim() from public, anon, authenticated;
revoke all on function public.gav_push_daily_claim(timestamptz) from public, anon, authenticated;
revoke all on function public.gav_push_device(text, text, text, text, boolean, text) from public, anon;
grant execute on function public.gav_push_device(text, text, text, text, boolean, text) to authenticated;
revoke all on function public.gav_push_enqueue_daily(), public.gav_push_take(uuid), public.gav_push_finish(bigint,uuid,text[],boolean,boolean) from public, anon, authenticated;
do $$ begin
  execute 'grant execute on function public.gav_push_claim() to service_role';
  execute 'grant execute on function public.gav_push_daily_claim(timestamptz) to service_role';
  execute 'grant execute on function public.gav_push_enqueue_daily(), public.gav_push_take(uuid), public.gav_push_finish(bigint,uuid,text[],boolean,boolean) to service_role';
exception when undefined_object then null; end $$;

commit;
