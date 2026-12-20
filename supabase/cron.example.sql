-- Schedules the checks. Run once in the Supabase SQL editor AFTER:
--   1. applying supabase/migrations/*.sql,
--   2. deploying the function:  supabase functions deploy check-monitors --no-verify-jwt
--   3. setting its secret:      supabase secrets set CRON_SECRET=<a long random string, 32+ characters>
-- Replace the two placeholders below. Never commit the real values.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<the same CRON_SECRET value>', 'statusly_cron_secret');
select vault.create_secret('https://<project-ref>.supabase.co', 'statusly_project_url');

select cron.schedule(
  'statusly-check-monitors',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'statusly_project_url') || '/functions/v1/check-monitors',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'statusly_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
