-- Notificações no celular e no computador (Web Push).
-- Cole no SQL Editor e clique em Run. Pode ser executado de novo sem perder dados.
--
-- Como funciona:
--  * cada aparelho que ativa as notificações fica registrado em push_subs, ligado a quem está logado;
--  * quando algo acontece (tarefa nova, transferência, pagamento, cadastro...), um gatilho põe o aviso em push_queue;
--  * a função gav-push (Edge Function) pega a fila e entrega nos aparelhos; de manhã, manda o "bom dia" com o resumo.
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

alter table public.push_subs enable row level security;
alter table public.push_queue enable row level security;
alter table public.push_daily enable row level security;
alter table public.push_keys enable row level security;
revoke all on public.push_subs, public.push_queue, public.push_daily, public.push_keys from public, anon, authenticated;
revoke all on sequence public.push_queue_id_seq from public, anon, authenticated;
do $$ begin
  execute 'grant all on public.push_subs, public.push_queue, public.push_daily, public.push_keys to service_role';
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

-- O aparelho de quem está logado: ativar, desativar, bom dia sim/não, teste e situação.
create or replace function public.gav_push_device(p_op text, p_endpoint text default null, p_p256dh text default null, p_auth text default null, p_daily boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists(select 1 from profiles where id = me and active and not archived and not coalesce(pending, false)) then
    raise exception 'Entre com o seu login para ativar as notificações.' using errcode = '42501'; end if;
  if p_op = 'subscribe' then
    if coalesce(p_endpoint, '') !~ '^https://' or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,30}$' then
      raise exception 'Aparelho inválido para notificações.' using errcode = '22023'; end if;
    -- Um aparelho é de quem está logado nele agora.
    insert into push_subs(endpoint, user_id, p256dh, auth, daily)
      values (p_endpoint, me, p_p256dh, p_auth, coalesce(p_daily, (select bool_or(daily) from push_subs where user_id = me), true))
      on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        daily = case when push_subs.user_id = excluded.user_id then push_subs.daily else excluded.daily end;
  elsif p_op = 'unsubscribe' then
    delete from push_subs where endpoint = p_endpoint and user_id = me;
  elsif p_op = 'daily' then
    update push_subs set daily = coalesce(p_daily, true) where user_id = me;
  elsif p_op = 'test' then
    if not exists(select 1 from push_subs where user_id = me) then raise exception 'Ative as notificações neste aparelho primeiro.'; end if;
    insert into push_queue(user_id, title, body, go) values (me, 'Notificações ativadas ✓', 'É assim que os avisos do GAV vão chegar.', '');
  elsif p_op is distinct from 'status' then
    raise exception 'Operação inválida.' using errcode = '22023';
  end if;
  return jsonb_build_object('devices', (select count(*) from push_subs where user_id = me),
    'here', exists(select 1 from push_subs where user_id = me and endpoint = p_endpoint),
    'daily', coalesce((select bool_or(daily) from push_subs where user_id = me), true));
end $$;

-- Só para a função do servidor: pega os avisos da fila (cada aviso sai uma vez, mesmo com duas execuções juntas).
create or replace function public.gav_push_claim()
returns table(id bigint, user_id uuid, title text, body text, go text, tag text)
language plpgsql security definer set search_path = public as $$
begin
  delete from push_queue q where q.created_at < now() - interval '7 days';
  return query
    update push_queue q set sent_at = now()
    where q.id in (select x.id from push_queue x where x.sent_at is null and x.created_at > now() - interval '1 day' order by x.id limit 300 for update skip locked)
    returning q.id, q.user_id, q.title, q.body, q.go, q.tag;
end $$;

-- Só para a função do servidor: o "bom dia" de cada pessoa, uma vez por dia, a partir das 7h30 (horário de Brasília).
create or replace function public.gav_push_daily_claim(p_now timestamptz default now())
returns table(user_id uuid, title text, body text, go text)
language plpgsql security definer set search_path = public as $$
declare local timestamp := p_now at time zone 'America/Sao_Paulo'; d date := (p_now at time zone 'America/Sao_Paulo')::date;
  r record; parts text[]; n int; msg text;
begin
  if local::time < time '07:30' then return; end if;
  for r in select p.id, p.name, p.role from profiles p
           where p.active and not p.archived and not coalesce(p.pending, false)
             and exists(select 1 from push_subs s where s.user_id = p.id and s.daily)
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
    elsif r.role in ('analista', 'contratos') then msg := 'Toque para ver as suas tarefas de hoje.';
    elsif r.role = 'garcom' then msg := 'Hoje tem a contagem do dia e a da noite.';
    else msg := 'Toque para ver a sua lista de hoje.';
    end if;
    user_id := r.id; title := 'Bom dia, ' || coalesce(nullif(split_part(trim(r.name), ' ', 1), ''), '') || '!'; body := msg; go := '';
    return next;
  end loop;
  delete from push_daily where day < d - 7;
end $$;

revoke all on function public.gav_push_add(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.gav_push_managers(text, text, text, text) from public, anon, authenticated;
revoke all on function public.gav_push_who() from public, anon, authenticated;
revoke all on function public.gav_push_money(numeric) from public, anon, authenticated;
revoke all on function public.gav_push_adm() from public, anon, authenticated;
revoke all on function public.gav_push_profile() from public, anon, authenticated;
revoke all on function public.gav_push_count() from public, anon, authenticated;
revoke all on function public.gav_push_claim() from public, anon, authenticated;
revoke all on function public.gav_push_daily_claim(timestamptz) from public, anon, authenticated;
revoke all on function public.gav_push_device(text, text, text, text, boolean) from public, anon;
grant execute on function public.gav_push_device(text, text, text, text, boolean) to authenticated;
do $$ begin
  execute 'grant execute on function public.gav_push_claim() to service_role';
  execute 'grant execute on function public.gav_push_daily_claim(timestamptz) to service_role';
exception when undefined_object then null; end $$;

commit;
