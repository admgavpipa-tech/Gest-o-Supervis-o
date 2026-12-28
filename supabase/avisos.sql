-- Avisos da gestão para a equipe + o que cada pessoa já viu (para nada se repetir entre aparelhos).
-- Cole no SQL Editor e clique em Run. Pode ser executado de novo sem perder dados.
-- Precisa do supabase/notificacoes.sql antes (os avisos também chegam como notificação).
begin;

-- ---------- O que cada pessoa já viu (resumo do dia, novidades) ----------
create table if not exists public.gav_seen(
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  key text not null check (length(key) between 1 and 200),
  seen_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.gav_seen enable row level security;
revoke all on public.gav_seen from public, anon, authenticated;
grant select, insert, delete on public.gav_seen to authenticated;
drop policy if exists "visto: só o próprio" on public.gav_seen;
create policy "visto: só o próprio" on public.gav_seen for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Avisos ----------
-- Para quem: todos, setores (limpeza, salao, adm, gestao) ou pessoas escolhidas.
create table if not exists public.gav_notices(
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 100),
  body text not null default '' check (length(body) <= 2000),
  audience text not null check (audience in ('all', 'sectors', 'people')),
  sectors text[] not null default '{}' check (sectors <@ array['limpeza', 'salao', 'adm', 'gestao']),
  people uuid[] not null default '{}',
  created_by uuid references public.profiles(id),
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists gav_notices_created on public.gav_notices(created_at desc);

create table if not exists public.gav_notice_reads(
  notice_id uuid not null references public.gav_notices(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);

-- Setor de cada perfil.
create or replace function public.gav_sector_of(p_role text) returns text
language sql immutable as $$
  select case p_role when 'asg' then 'limpeza' when 'garcom' then 'salao' when 'analista' then 'adm' when 'contratos' then 'adm' when 'gestor' then 'gestao' else '' end $$;

-- O aviso é para esta pessoa?
create or replace function public.gav_notice_for(p_audience text, p_sectors text[], p_people uuid[], p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles p where p.id = p_user and p.active and not p.archived and not coalesce(p.pending, false)
    and (p_audience = 'all' or (p_audience = 'sectors' and gav_sector_of(p.role) = any(p_sectors)) or (p_audience = 'people' and p.id = any(p_people)))) $$;

-- Novo aviso: só a gestão; carimba o autor; precisa ter para quem.
create or replace function public.gav_notice_new() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Só a gestão envia avisos.' using errcode = '42501'; end if;
  new.title := trim(new.title); new.body := trim(coalesce(new.body, ''));
  new.created_by := auth.uid(); new.created_by_name := (select name from profiles where id = auth.uid()); new.created_at := now();
  if new.audience = 'sectors' and cardinality(new.sectors) = 0 then raise exception 'Escolha pelo menos um setor.' using errcode = '22023'; end if;
  if new.audience = 'people' and cardinality(new.people) = 0 then raise exception 'Escolha pelo menos uma pessoa.' using errcode = '22023'; end if;
  if new.audience <> 'sectors' then new.sectors := '{}'; end if;
  if new.audience <> 'people' then new.people := '{}'; end if;
  return new;
end $$;
drop trigger if exists gav_notice_new on public.gav_notices;
create trigger gav_notice_new before insert on public.gav_notices for each row execute function public.gav_notice_new();

-- O aviso também chega como notificação (para quem ativou), menos para quem enviou.
create or replace function public.gav_notice_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if to_regprocedure('public.gav_push_add(uuid,text,text,text,text)') is null then return null; end if;
  for u in select p.id from profiles p where public.gav_notice_for(new.audience, new.sectors, new.people, p.id) loop
    perform public.gav_push_add(u, 'Aviso: ' || new.title, coalesce(nullif(new.body, ''), 'Toque para ler.'), '', 'aviso-' || new.id);
  end loop;
  -- Quem enviou já leu.
  insert into gav_notice_reads(notice_id, user_id) values (new.id, auth.uid()) on conflict do nothing;
  return null;
end $$;
drop trigger if exists gav_notice_push on public.gav_notices;
create trigger gav_notice_push after insert on public.gav_notices for each row execute function public.gav_notice_push();

alter table public.gav_notices enable row level security;
alter table public.gav_notice_reads enable row level security;
revoke all on public.gav_notices, public.gav_notice_reads from public, anon, authenticated;
grant select, insert, delete on public.gav_notices to authenticated;
grant select, insert on public.gav_notice_reads to authenticated;

drop policy if exists "avisos: leitura" on public.gav_notices;
create policy "avisos: leitura" on public.gav_notices for select to authenticated
  using (public.is_manager() or public.gav_notice_for(audience, sectors, people, auth.uid()));
drop policy if exists "avisos: gestão envia" on public.gav_notices;
create policy "avisos: gestão envia" on public.gav_notices for insert to authenticated with check (public.is_manager());
drop policy if exists "avisos: gestão apaga" on public.gav_notices;
create policy "avisos: gestão apaga" on public.gav_notices for delete to authenticated using (public.is_manager());

-- Lido: cada um marca o seu; a gestão vê quem leu.
drop policy if exists "avisos lidos: leitura" on public.gav_notice_reads;
create policy "avisos lidos: leitura" on public.gav_notice_reads for select to authenticated
  using (user_id = auth.uid() or public.is_manager());
drop policy if exists "avisos lidos: marcar" on public.gav_notice_reads;
create policy "avisos lidos: marcar" on public.gav_notice_reads for insert to authenticated
  with check (user_id = auth.uid() and exists(select 1 from gav_notices n where n.id = notice_id));

revoke all on function public.gav_notice_new() from public, anon, authenticated;
revoke all on function public.gav_notice_push() from public, anon, authenticated;
revoke all on function public.gav_notice_for(text, text[], uuid[], uuid) from public, anon;
grant execute on function public.gav_notice_for(text, text[], uuid[], uuid) to authenticated;

-- Aviso novo aparece na hora em quem está com o app aberto (cada um só recebe o que pode ler).
do $$ begin alter publication supabase_realtime add table public.gav_notices; exception when duplicate_object then null; end $$;

-- Regras de acesso rápidas (ver private.gav_fast_policies em administrativo.sql).
do $$ begin perform private.gav_fast_policies(); exception when undefined_function or invalid_schema_name then null; end $$;
commit;
