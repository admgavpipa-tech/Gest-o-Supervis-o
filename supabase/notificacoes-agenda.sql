-- Agenda das notificações: a cada minuto o banco chama a função gav-push,
-- que entrega o que estiver na fila e, a partir das 7h30, o "bom dia".
-- Rode DEPOIS de publicar a função gav-push (veja o README). Pode ser executado de novo.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'gav-push';
select cron.schedule('gav-push', '* * * * *', $$
  select net.http_post(
    url := 'https://lwegjqiavjfprrapxjle.supabase.co/functions/v1/gav-push',
    body := '{"op":"run"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
$$);
