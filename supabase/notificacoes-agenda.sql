-- Rode depois de publicar gav-push e do notificacoes.sql. Informe o endpoint deste projeto antes de executar.
-- O agendador manda o segredo de public.push_cron; a função recusa quem chama sem ele (ou sem login da equipe).
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $agenda$
declare
  endpoint text := 'https://SEU-PROJETO.supabase.co/functions/v1/gav-push';
  job_id bigint;
begin
  if endpoint not like 'https://%' or endpoint like '%SEU-PROJETO%'
     or endpoint not like '%/functions/v1/gav-push' then
    raise exception 'Informe o endpoint HTTPS da função gav-push do seu projeto.';
  end if;

  select jobid into job_id from cron.job where jobname = 'gav-push';
  if job_id is not null then perform cron.unschedule(job_id); end if;
  perform cron.schedule('gav-push', '* * * * *', format($job$
    select net.http_post(
      url := %L,
      body := '{"op":"run"}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-gav-cron', coalesce((select secret from public.push_cron where id = 1), '')),
      timeout_milliseconds := 20000
    );
  $job$, endpoint));
end
$agenda$;
commit;
