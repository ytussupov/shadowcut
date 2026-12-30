-- Run once in Supabase: SQL Editor -> New query -> Run.
create table if not exists channels (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists projects (
  id text primary key, channel_id text not null references channels(id), version int not null default 1,
  data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists projects_created on projects (created_at desc);
create table if not exists docs (id text primary key, version int not null default 1, data jsonb not null); -- chat, scheduled tasks
create table if not exists spend (
  key text primary key, project_id text not null, label text not null, usd numeric(10,5) not null check (usd >= 0),
  status text not null default 'reserved' check (status in ('reserved','submitted','done','refunded')),
  ref text, created_at timestamptz not null default now());
create index if not exists spend_created on spend (created_at);

-- No policies on purpose: only the server, with the service role key, can read or write.
alter table channels enable row level security;
alter table projects enable row level security;
alter table docs enable row level security;
alter table spend enable row level security;

create or replace function month_spend() returns numeric language sql stable security invoker set search_path = public as $$
  select coalesce(sum(usd), 0) from spend where status <> 'refunded' and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
$$;

-- One lock for all reservations, so two parallel jobs cannot both pass the limit.
create or replace function reserve_spend(p_key text, p_project text, p_label text, p_usd numeric, p_ref text, p_monthly numeric)
returns boolean language plpgsql security invoker set search_path = public as $$
declare booked numeric;
begin
  perform pg_advisory_xact_lock(727274);
  select coalesce(sum(usd), 0) into booked from spend
   where status <> 'refunded' and key <> p_key and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  if booked + p_usd > p_monthly then return false; end if;
  insert into spend (key, project_id, label, usd, ref) values (p_key, p_project, p_label, p_usd, p_ref)
  on conflict (key) do update set usd = excluded.usd, status = 'reserved', ref = excluded.ref, created_at = now();
  return true;
end $$;
revoke execute on function month_spend() from public, anon, authenticated;
revoke execute on function reserve_spend(text, text, text, numeric, text, numeric) from public, anon, authenticated;
grant execute on function month_spend() to service_role;
grant execute on function reserve_spend(text, text, text, numeric, text, numeric) to service_role;

insert into storage.buckets (id, name, public) values ('media', 'media', false) on conflict (id) do nothing;
