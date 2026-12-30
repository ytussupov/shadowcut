-- Optional: wakes the agent every 10 minutes, so scheduled tasks start on time and long renders continue.
-- Free Vercel only allows one cron run a day. Replace both values, then run once in the SQL Editor.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('shadowcut', '*/10 * * * *', $$
  select net.http_get(
    url := 'https://ВАШ-САЙТ.vercel.app/api/cron',
    headers := jsonb_build_object('authorization', 'Bearer ВАШ_CRON_SECRET'),
    timeout_milliseconds := 5000)
$$);
