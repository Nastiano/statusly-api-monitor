-- Statusly schema: monitors and their check history, owned per user, protected by Row Level Security.
-- Clients create and edit monitors; only the check-monitors Edge Function (service role) writes checks.

create table public.statusly_monitors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- Defence in depth: https only, a DNS name (letters, digits, dots, dashes), never an IP literal.
  -- The Edge Function re-validates and resolves the host before every request.
  url text not null check (
    char_length(url) <= 2048
    and url ~ '^https://[A-Za-z0-9.-]+(:443)?([/?#]|$)'
    and url !~ '^https://[0-9.]+(:443)?([/?#]|$)'
  ),
  method text not null default 'GET' check (method in ('GET', 'HEAD')),
  expected_status integer not null default 200 check (expected_status between 100 and 599),
  timeout_ms integer not null default 8000 check (timeout_ms between 1000 and 10000),
  interval_minutes integer not null default 5 check (interval_minutes in (5, 15, 30, 60)),
  paused boolean not null default false,
  created_at timestamptz not null default now()
);

create index statusly_monitors_owner_idx on public.statusly_monitors (owner_id);

create table public.statusly_checks (
  id bigint generated always as identity primary key,
  monitor_id uuid not null references public.statusly_monitors (id) on delete cascade,
  owner_id uuid not null,
  at timestamptz not null default now(),
  ok boolean not null,
  status integer check (status between 100 and 599),
  latency_ms integer check (latency_ms between 0 and 60000),
  error text check (error in ('blocked', 'dns', 'timeout', 'network', 'unexpected_status')),
  check (ok = (error is null))
);

create index statusly_checks_monitor_idx on public.statusly_checks (monitor_id, at desc);
create index statusly_checks_owner_idx on public.statusly_checks (owner_id, at desc);

-- At most 8 monitors per user, so the demo cannot be used to generate unbounded traffic.
create or replace function public.statusly_limit_monitors() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.statusly_monitors m where m.owner_id = new.owner_id) >= 8 then
    raise exception 'Monitor limit reached (8)' using errcode = '54000';
  end if;
  return new;
end $$;

create trigger statusly_monitors_limit before insert on public.statusly_monitors
for each row execute function public.statusly_limit_monitors();

-- Latest check per monitor, used by the Edge Function to find monitors that are due.
create view public.statusly_last_check with (security_invoker = true) as
  select monitor_id, max(at) as at from public.statusly_checks group by monitor_id;

alter table public.statusly_monitors enable row level security;
alter table public.statusly_checks enable row level security;

create policy "own monitors" on public.statusly_monitors for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "own checks read" on public.statusly_checks for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.statusly_monitors, public.statusly_checks, public.statusly_last_check from anon, authenticated;
grant select, delete on public.statusly_monitors to authenticated;
grant insert (name, url, method, expected_status, timeout_ms, interval_minutes, paused) on public.statusly_monitors to authenticated;
grant update (name, url, method, expected_status, timeout_ms, interval_minutes, paused) on public.statusly_monitors to authenticated;
-- Check history is written by the Edge Function only; clients can read their own.
grant select on public.statusly_checks to authenticated;

-- Replaces the caller's monitors with a small demo set. The targets are real public APIs and the
-- history starts empty: every check recorded afterwards is a real measurement.
create or replace function public.statusly_seed_demo() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  delete from public.statusly_monitors where owner_id = auth.uid();
  insert into public.statusly_monitors (name, url, method, expected_status, interval_minutes) values
    ('GitHub API', 'https://api.github.com/zen', 'GET', 200, 5),
    ('GitHub Status', 'https://www.githubstatus.com/api/v2/status.json', 'GET', 200, 5),
    ('JSONPlaceholder', 'https://jsonplaceholder.typicode.com/todos/1', 'GET', 200, 5),
    ('Failing on purpose (demo)', 'https://httpbin.org/status/503', 'GET', 200, 5);
end $$;

revoke all on function public.statusly_seed_demo() from public, anon;
revoke all on function public.statusly_limit_monitors() from public, anon, authenticated;
grant execute on function public.statusly_seed_demo() to authenticated;
