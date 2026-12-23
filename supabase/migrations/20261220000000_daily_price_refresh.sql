-- Fetch prices once a day on the server, so the price history has a row for every day
-- and not only for days someone opened the app.
--
-- Every day at 04:00 UTC, pg_cron calls the refresh-prices Edge Function in its trusted
-- mode, which refreshes every card in anyone's collection or wishlist whose price is
-- older than 20 hours. The function's SYNC_SECRET is read from Supabase Vault (secret
-- name 'refresh_prices_secret'); it's added in the dashboard, never in this file. Until
-- it's there, the call is just refused by the function.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- cron.schedule with an existing job name replaces that job.
select cron.schedule(
  'refresh-prices-daily',
  '0 4 * * *',
  $job$
  select net.http_post(
    url := 'https://fbbgqtfqnthysjckrnbq.supabase.co/functions/v1/refresh-prices',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object(
      'secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'refresh_prices_secret')
    ),
    timeout_milliseconds := 120000
  );
  $job$
);
