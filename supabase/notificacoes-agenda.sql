-- Rode depois de publicar gav-push. Informe o endpoint deste projeto antes de executar.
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
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 20000
    );
  $job$, endpoint));
end
$agenda$;
commit;
