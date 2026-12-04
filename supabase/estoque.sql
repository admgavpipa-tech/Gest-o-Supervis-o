-- Estoque: administrativo, recreação, bar e limpeza.
-- Cole no SQL Editor e clique em Run. Pode ser executado de novo sem perder dados.
--
-- Como funciona:
--  * a gestão cadastra os itens de cada estoque (stock_items);
--  * cada movimento fica em stock_moves: baixa (saida), entrada (compra que chegou) ou contagem (ajuste do saldo real);
--  * o saldo de cada item é calculado pelo banco a cada movimento; ninguém digita o saldo direto;
--  * o administrativo registra baixas e entradas; a gestão cadastra itens, faz balanços e revisa todos os lançamentos.
begin;

create table if not exists public.stock_items(
  id uuid primary key default gen_random_uuid(),
  stock text not null check (stock in ('adm', 'rec', 'bar', 'limp')),
  name text not null check (length(trim(name)) between 1 and 120),
  unit text not null default 'UN' check (length(unit) between 1 and 12),
  grp text check (grp is null or length(grp) <= 60),
  min_qty numeric check (min_qty is null or min_qty >= 0),
  pack numeric check (pack is null or pack > 0),
  price numeric check (price is null or price >= 0),
  qty numeric not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists stock_items_name on public.stock_items(stock, lower(trim(name)));

create table if not exists public.stock_moves(
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.stock_items(id) on delete restrict,
  type text not null check (type in ('saida', 'entrada', 'ajuste')),
  qty numeric not null check (qty >= 0 and qty < 1000000),
  delta numeric not null default 0,
  balance numeric not null default 0,
  price numeric check (price is null or price >= 0),
  to_whom text check (to_whom is null or length(to_whom) <= 80),
  note text check (note is null or length(note) <= 300),
  date date not null default public.gav_today(),
  created_by uuid references public.profiles(id),
  created_by_name text,
  created_at timestamptz not null default now()
);
alter table public.stock_moves add column if not exists edited_at timestamptz;
alter table public.stock_moves add column if not exists edited_by_name text;
alter table public.stock_moves add column if not exists count_key text;   -- veio da contagem dos garçons (Bar)
create index if not exists stock_moves_count on public.stock_moves(count_key);
create index if not exists stock_moves_date on public.stock_moves(date);
create index if not exists stock_moves_item on public.stock_moves(item_id, date);

-- Prazo para pedido (dias de estoque que o pedido deve cobrir) de cada estoque.
create table if not exists public.stock_config(
  stock text primary key check (stock in ('adm', 'rec', 'bar', 'limp')),
  cover_days int not null default 30 check (cover_days between 7 and 120),
  updated_at timestamptz not null default now()
);

-- Quem usa o estoque: a gestão e o administrativo.
-- Gestão, ou administrativo com a função Estoque ligada (a gestão desliga por pessoa: 'sem-estoque' nas funções).
create or replace function public.gav_stock_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_manager() or (public.gav_adm_office() and not exists(
    select 1 from profiles p where p.id = auth.uid() and coalesce(to_jsonb(p)->'adm_modules', '[]'::jsonb) ? 'sem-estoque')) $$;

-- Movimento novo: confere a permissão, calcula a variação e atualiza o saldo do item.
create or replace function public.gav_stock_move() returns trigger
language plpgsql security definer set search_path = public as $$
declare cur numeric; stk text; who text; mgr boolean := public.is_manager();
begin
  -- Lançamento gerado pela contagem dos garçons (balanço/reposição do Bar): já vem pronto do banco.
  if coalesce(current_setting('gav.count', true), '') = 'on' then return new; end if;
  if auth.uid() is null or not public.gav_stock_member() then raise exception 'Seu perfil não lança no estoque.' using errcode = '42501'; end if;
  if new.date is null then new.date := gav_today(); end if;
  if new.date > gav_today() then raise exception 'A data não pode ser no futuro.' using errcode = '22023'; end if;
  if not mgr and new.date < gav_today() - 3 then raise exception 'Lançamento só dos últimos 3 dias. Para datas antigas, fale com a gestão.' using errcode = '22023'; end if;
  if new.type in ('saida', 'entrada') and new.qty <= 0 then raise exception 'Informe a quantidade.' using errcode = '22023'; end if;
  select qty, stock into cur, stk from stock_items where id = new.item_id and active for update;
  if not found then raise exception 'Item não encontrado ou desativado.' using errcode = '22023'; end if;
  -- Balanço: a gestão em qualquer estoque; o administrativo só no Bar.
  if not mgr and new.type = 'ajuste' and stk <> 'bar' then raise exception 'Só a gestão faz balanço neste estoque.' using errcode = '42501'; end if;
  new.delta := case new.type when 'saida' then -new.qty when 'entrada' then new.qty else new.qty - cur end;
  new.balance := cur + new.delta;
  select name into who from profiles where id = auth.uid();
  new.created_by := auth.uid(); new.created_by_name := who; new.created_at := now();
  new.to_whom := nullif(trim(new.to_whom), ''); new.note := nullif(trim(new.note), '');
  return new;
end $$;
drop trigger if exists stock_moves_apply on public.stock_moves;
create trigger stock_moves_apply before insert on public.stock_moves for each row execute function public.gav_stock_move();

-- Saldo sempre certo: refaz a sequência do item em ordem de data (e hora do lançamento).
-- O balanço fixa o saldo naquele dia; baixa/entrada lançada depois com data anterior (ou corrigida/desfeita)
-- não mexe no saldo de hoje se já houve balanço depois dela: a diferença daquele balanço é que se ajusta.
create or replace function public.gav_stock_recalc(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; run numeric := 0; d numeric;
begin
  perform pg_advisory_xact_lock(hashtext('gav_stock:' || p_item::text));
  perform set_config('gav.recalc', 'on', true);
  for r in select id, type, qty, delta, balance from stock_moves where item_id = p_item order by date, created_at, id loop
    d := case r.type when 'saida' then -r.qty when 'entrada' then r.qty else r.qty - run end;
    run := run + d;
    if d <> r.delta or run <> r.balance then update stock_moves set delta = d, balance = run where id = r.id; end if;
  end loop;
  perform set_config('gav.stock', 'on', true);
  update stock_items set qty = run, updated_at = now() where id = p_item and qty is distinct from run;
  perform set_config('gav.stock', 'off', true);
  perform set_config('gav.recalc', 'off', true);
end $$;

create or replace function public.gav_stock_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('gav.recalc', true), '') = 'on' then return null; end if;
  perform public.gav_stock_recalc(case when tg_op = 'DELETE' then old.item_id else new.item_id end);
  return null;
end $$;
drop trigger if exists stock_moves_after on public.stock_moves;
create trigger stock_moves_after after insert or update or delete on public.stock_moves for each row execute function public.gav_stock_after();

-- Desfazer: o saldo é refeito pelo gav_stock_after (versão antiga deste gatilho sai).
drop trigger if exists stock_moves_undo on public.stock_moves;
drop function if exists public.gav_stock_undo();

-- Corrigir um lançamento (quantidade, para quem, observação): o saldo do item acompanha a diferença.
create or replace function public.gav_stock_edit() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if coalesce(current_setting('gav.recalc', true), '') = 'on' then return new; end if;
  if new.item_id <> old.item_id or new.type <> old.type or new.date <> old.date or new.created_by is distinct from old.created_by
     or new.created_at <> old.created_at or new.price is distinct from old.price and old.type <> 'entrada' then
    raise exception 'Só dá para corrigir a quantidade, para quem e a observação.' using errcode = '42501';
  end if;
  new.created_by_name := old.created_by_name;
  if old.count_key is not null then raise exception 'Este lançamento vem da contagem dos garçons: corrija pela contagem.' using errcode = '42501'; end if;
  if old.type = 'ajuste' then
    if new.qty <> old.qty then raise exception 'Para corrigir um balanço, desfaça e faça de novo.' using errcode = '22023'; end if;
  else
    if new.qty <= 0 then raise exception 'Informe a quantidade.' using errcode = '22023'; end if;
    new.delta := case old.type when 'saida' then -new.qty else new.qty end;
  end if;
  new.to_whom := nullif(trim(new.to_whom), ''); new.note := nullif(trim(new.note), '');
  select name into who from profiles where id = auth.uid();
  new.edited_at := now(); new.edited_by_name := who;
  return new;
end $$;
drop trigger if exists stock_moves_edit on public.stock_moves;
create trigger stock_moves_edit before update on public.stock_moves for each row execute function public.gav_stock_edit();

-- O saldo só muda por movimento (entrada, baixa ou contagem), nunca digitado no cadastro.
create or replace function public.gav_stock_item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('gav.stock', true), '') <> 'on' then
    if tg_op = 'INSERT' then new.qty := 0; new.created_at := now(); else new.qty := old.qty; new.created_at := old.created_at; end if;
  end if;
  new.name := trim(regexp_replace(new.name, '\s+', ' ', 'g')); new.unit := upper(trim(new.unit)); new.grp := nullif(trim(new.grp), '');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists stock_items_guard on public.stock_items;
create trigger stock_items_guard before insert or update on public.stock_items for each row execute function public.gav_stock_item_guard();

alter table public.stock_items enable row level security;
alter table public.stock_moves enable row level security;
alter table public.stock_config enable row level security;
revoke all on public.stock_items, public.stock_moves, public.stock_config from public, anon, authenticated;
grant select, insert, update, delete on public.stock_items to authenticated;
grant select, insert, delete on public.stock_moves to authenticated;
grant update (qty, to_whom, note, price) on public.stock_moves to authenticated;
grant select, insert, update on public.stock_config to authenticated;

drop policy if exists "estoque: itens leitura" on public.stock_items;
create policy "estoque: itens leitura" on public.stock_items for select to authenticated using (public.gav_stock_member());
drop policy if exists "estoque: itens gestão" on public.stock_items;
create policy "estoque: itens gestão" on public.stock_items for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists "estoque: movimentos leitura" on public.stock_moves;
create policy "estoque: movimentos leitura" on public.stock_moves for select to authenticated
  using (public.is_manager() or (public.gav_stock_member() and created_by = auth.uid()));
drop policy if exists "estoque: movimentos inclusão" on public.stock_moves;
create policy "estoque: movimentos inclusão" on public.stock_moves for insert to authenticated
  with check (public.is_manager() or (public.gav_stock_member() and (type in ('saida', 'entrada')
    or (type = 'ajuste' and exists(select 1 from stock_items i where i.id = item_id and i.stock = 'bar')))));
-- Corrigir e desfazer: a gestão mexe em qualquer um; quem lançou (baixa ou entrada) corrige ou desfaz o próprio, por até 3 dias.
-- Balanço: a gestão em qualquer estoque; o administrativo também no Bar (além das contagens dos garçons).
drop policy if exists "estoque: movimentos desfazer" on public.stock_moves;
create policy "estoque: movimentos desfazer" on public.stock_moves for delete to authenticated
  using ((public.is_manager() and count_key is null) or (public.gav_stock_member() and created_by = auth.uid() and type in ('saida', 'entrada') and count_key is null and (created_at at time zone 'America/Sao_Paulo')::date >= gav_today() - 3));
drop policy if exists "estoque: movimentos corrigir" on public.stock_moves;
create policy "estoque: movimentos corrigir" on public.stock_moves for update to authenticated
  using (public.is_manager() or (public.gav_stock_member() and created_by = auth.uid() and type in ('saida', 'entrada') and count_key is null and (created_at at time zone 'America/Sao_Paulo')::date >= gav_today() - 3))
  with check (public.is_manager() or (created_by = auth.uid() and type in ('saida', 'entrada')));

drop policy if exists "estoque: prazo leitura" on public.stock_config;
create policy "estoque: prazo leitura" on public.stock_config for select to authenticated using (public.gav_stock_member());
drop policy if exists "estoque: prazo gestão" on public.stock_config;
create policy "estoque: prazo gestão" on public.stock_config for all to authenticated using (public.is_manager()) with check (public.is_manager());

revoke all on function public.gav_stock_move() from public, anon, authenticated;
revoke all on function public.gav_stock_after() from public, anon, authenticated;
revoke all on function public.gav_stock_recalc(uuid) from public, anon, authenticated;
revoke all on function public.gav_stock_edit() from public, anon, authenticated;
revoke all on function public.gav_stock_item_guard() from public, anon, authenticated;
revoke all on function public.gav_stock_member() from public, anon;
grant execute on function public.gav_stock_member() to authenticated;

-- O cadastro e seu saldo inicial são gravados na mesma transação, sob as políticas de gestão.
create or replace function public.gav_stock_create_item(
  p_stock text, p_name text, p_unit text, p_grp text, p_initial numeric default 0
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare item uuid;
begin
  if not public.is_manager() then
    raise exception 'Só a gestão cadastra itens.' using errcode = '42501';
  end if;
  if p_initial is null or not (p_initial >= 0 and p_initial < 1000000) then
    raise exception 'Saldo inicial inválido.' using errcode = '22023';
  end if;
  insert into stock_items(stock, name, unit, grp)
    values (p_stock, p_name, p_unit, p_grp) returning id into item;
  if p_initial > 0 then
    insert into stock_moves(item_id, type, qty, note) values (item, 'ajuste', p_initial, 'Saldo inicial');
  end if;
  return item;
end $$;
revoke all on function public.gav_stock_create_item(text,text,text,text,numeric) from public, anon;
grant execute on function public.gav_stock_create_item(text,text,text,text,numeric) to authenticated;
-- ---------- Bar: a contagem dos garçons é o balanço do Bar ----------
-- Os itens do Bar são os da lista da contagem. Cada contagem enviada vira um balanço de cada item (e a reposição
-- informada vira entrada, descontando o que o administrativo já lançou como entrada desde a contagem anterior).
-- Assim baixa, entrada e contagem convivem no Bar sem contar nada duas vezes: o balanço fixa o saldo,
-- e a baixa lançada entre duas contagens explica parte do que saiu (não soma).
create or replace function public.gav_stock_bar_item(p_name text, p_grp text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare i uuid; n text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if n = '' or length(n) > 120 then return null; end if;
  select id into i from stock_items where stock = 'bar' and lower(trim(name)) = lower(n);
  if found then return i; end if;
  insert into stock_items(stock, name, unit, grp) values ('bar', n, 'UN', nullif(trim(p_grp), '')) on conflict do nothing returning id into i;
  if i is null then select id into i from stock_items where stock = 'bar' and lower(trim(name)) = lower(n); end if;
  return i;
end $$;

-- Lista da contagem → itens do Bar (o app chama quando a gestão ou o administrativo abre o estoque).
-- Item que saiu da lista fica desativado (o histórico continua); voltou, reativa.
create or replace function public.gav_stock_bar_sync(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare it jsonb; ids uuid[] := '{}'; i uuid;
begin
  if not public.gav_stock_member() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 300 then return; end if;
  -- Renomeados na lista: o item do Bar leva o nome novo (e o histórico junto).
  update stock_items s set name = r.value from jsonb_each_text(coalesce((select data->'countRenames' from app_state where id = 1), '{}')) r
    where s.stock = 'bar' and lower(trim(s.name)) = lower(trim(r.key))
      and not exists(select 1 from stock_items o where o.stock = 'bar' and lower(trim(o.name)) = lower(trim(r.value)));
  for it in select x from jsonb_array_elements(p_items) x loop
    i := public.gav_stock_bar_item(it->>'name', it->>'grp');
    if i is null then continue; end if;
    ids := ids || i;
    update stock_items set active = true, grp = coalesce(nullif(trim(it->>'grp'), ''), grp) where id = i and (not active or grp is distinct from coalesce(nullif(trim(it->>'grp'), ''), grp));
  end loop;
  update stock_items set active = false where stock = 'bar' and active and not (id = any(ids));
end $$;

-- Nome atual de um item da contagem (renomear leva o histórico: o app guarda nome antigo → novo na configuração).
create or replace function public.gav_count_name(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select data->'countRenames'->>trim(p_name) from app_state where id = 1), trim(p_name)) $$;

create or replace function public.gav_stock_from_count(p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare c record; it jsonb; i uuid; got numeric; reg numeric; prev_t timestamptz; touched uuid[]; x uuid;
begin
  select coalesce(array_agg(distinct item_id), '{}') into touched from stock_moves where count_key = p_key;
  perform set_config('gav.recalc', 'on', true);
  delete from stock_moves where count_key = p_key;
  select * into c from counts where key = p_key;
  if found and jsonb_typeof(c.items) = 'array' then
    select k.created_at into prev_t from counts k where k.key <> p_key
      and (k.date < c.date or (k.date = c.date and k.shift = 'DIA' and c.shift = 'NOITE'))
      order by k.date desc, (k.shift = 'NOITE') desc limit 1;
    perform set_config('gav.count', 'on', true);
    for it in select y from jsonb_array_elements(c.items) y loop
      if jsonb_typeof(it->'qty') is distinct from 'number' then continue; end if;
      i := public.gav_stock_bar_item(public.gav_count_name(it->>'name'));
      if i is null then continue; end if;
      touched := touched || i;
      got := case when jsonb_typeof(it->'in') = 'number' then (it->>'in')::numeric else 0 end;
      if got > 0 and not coalesce((it->>'fix')::boolean, false) then
        select coalesce(sum(m.qty), 0) into reg from stock_moves m where m.item_id = i and m.type = 'entrada' and m.count_key is null
          and m.created_at > coalesce(prev_t, '-infinity'::timestamptz) and m.created_at <= c.created_at;
        if got - reg > 0 then
          insert into stock_moves(item_id, type, qty, date, created_by, created_by_name, created_at, note, count_key)
            values (i, 'entrada', got - reg, c.date, c.waiter_id, c.waiter_name, c.created_at - interval '1 second', 'Reposição informada na contagem', p_key);
        end if;
      end if;
      insert into stock_moves(item_id, type, qty, date, created_by, created_by_name, created_at, note, count_key)
        values (i, 'ajuste', (it->>'qty')::numeric, c.date, c.waiter_id, c.waiter_name, c.created_at,
                'Contagem ' || case c.shift when 'NOITE' then 'da noite' else 'do dia' end, p_key);
    end loop;
    perform set_config('gav.count', 'off', true);
  end if;
  perform set_config('gav.recalc', 'off', true);
  foreach x in array (select coalesce(array_agg(distinct u), '{}') from unnest(touched) u) loop perform public.gav_stock_recalc(x); end loop;
end $$;

create or replace function public.gav_stock_count_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.gav_stock_from_count(case when tg_op = 'DELETE' then old.key else new.key end);
  return null;
end $$;
-- Cada contagem dos garçons vira balanço do Bar no Estoque (e o "chegou", entrada).
-- O administrativo também faz o balanço dele no Bar quando quiser (Lançar): os dois entram no saldo, em ordem de hora.
drop trigger if exists counts_to_stock on public.counts;
create trigger counts_to_stock after insert or delete or update of items, created_at, date, shift on public.counts
  for each row execute function public.gav_stock_count_sync();
revoke all on function public.gav_stock_bar_item(text, text) from public, anon, authenticated;
revoke all on function public.gav_stock_from_count(text) from public, anon, authenticated;
revoke all on function public.gav_stock_count_sync() from public, anon, authenticated;
revoke all on function public.gav_stock_bar_sync(jsonb) from public, anon;
grant execute on function public.gav_stock_bar_sync(jsonb) to authenticated;
revoke all on function public.gav_count_name(text) from public, anon, authenticated;
drop function if exists public.gav_stock_bar_rename(text, text);

-- Contagem anterior + o que o administrativo já lançou como entrada no Bar desde ela:
-- na tela da contagem, o "quantas chegaram" já vem preenchido (quem conta só confere).
create or replace function public.gav_count_previous(p_shift text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date := gav_today(); r record; arr jsonb;
begin
  if not (public.is_manager() or public.gav_can_count()) then
    raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if p_shift is null or p_shift not in ('DIA','NOITE') then raise exception 'Turno inválido.'; end if;
  select key, date, shift, items, created_at into r from counts
   where date < d or (date = d and p_shift = 'NOITE' and shift = 'DIA')
   order by date desc, (shift = 'NOITE') desc limit 1;
  if not found then return null; end if;
  select coalesce(jsonb_object_agg(name, q), '{}') into arr from (
    select i.name, sum(m.qty) q from stock_moves m join stock_items i on i.id = m.item_id
     where i.stock = 'bar' and m.type = 'entrada' and m.count_key is null and m.created_at > r.created_at group by i.name) x;
  return jsonb_build_object('key', r.key, 'date', r.date, 'shift', r.shift, 'items', r.items, 'arrivals', arr);
end $$;
revoke all on function public.gav_count_previous(text) from public, anon;
grant execute on function public.gav_count_previous(text) to authenticated;

-- Acerta saldos já lançados com a regra nova (pode rodar de novo à vontade).
-- Itens do Bar a partir da lista salva da contagem e das contagens já feitas; depois, cada contagem vira balanço.
do $$ declare n text; k text; i uuid;
begin
  for n in select jsonb_array_elements_text(data->'countItems') from public.app_state where jsonb_typeof(data->'countItems') = 'array' loop perform public.gav_stock_bar_item(n); end loop;
  update public.stock_items s set name = r.value from jsonb_each_text(coalesce((select data->'countRenames' from public.app_state where id = 1), '{}')) r
    where s.stock = 'bar' and lower(trim(s.name)) = lower(trim(r.key)) and not exists(select 1 from public.stock_items o where o.stock = 'bar' and lower(trim(o.name)) = lower(trim(r.value)));
  for k in select key from public.counts order by date, created_at loop perform public.gav_stock_from_count(k); end loop;
  for i in select id from public.stock_items loop perform public.gav_stock_recalc(i); end loop;
end $$;

commit;
