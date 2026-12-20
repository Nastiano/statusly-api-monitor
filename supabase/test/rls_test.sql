\set ON_ERROR_STOP on
\set alice '11111111-1111-1111-1111-111111111111'
\set bob   '22222222-2222-2222-2222-222222222222'
set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false);
select public.statusly_seed_demo();
do $$ begin
  assert (select count(*) from public.statusly_monitors) = 4, '4 demo monitors';
  assert (select count(*) from public.statusly_checks) = 0, 'demo history starts empty';
  assert (select owner_id from public.statusly_monitors limit 1) = '11111111-1111-1111-1111-111111111111', 'owner is the caller';
end $$;
-- Seeding again replaces the set instead of duplicating it.
select public.statusly_seed_demo();
do $$ begin assert (select count(*) from public.statusly_monitors) = 4, 'seed is idempotent'; end $$;

-- Invalid monitors are refused by the database as well as by the app.
do $$
declare bad text;
begin
  foreach bad in array array[
    'http://example.com', 'https://127.0.0.1/', 'https://10.0.0.1:443/x', 'https://user:pw@example.com',
    'https://[::1]/', 'ftp://example.com', 'https://example.com:8443/', 'example.com'
  ] loop
    begin
      insert into public.statusly_monitors (name, url) values ('bad', bad);
      raise exception 'accepted %', bad;
    exception when check_violation then null; end;
  end loop;
  begin insert into public.statusly_monitors (name, url, interval_minutes) values ('x', 'https://example.com', 3); raise exception 'bad interval accepted';
  exception when check_violation then null; end;
  begin insert into public.statusly_monitors (name, url, timeout_ms) values ('x', 'https://example.com', 20000); raise exception 'bad timeout accepted';
  exception when check_violation then null; end;
  begin insert into public.statusly_monitors (name, url) values ('   ', 'https://example.com'); raise exception 'blank name accepted';
  exception when check_violation then null; end;
  insert into public.statusly_monitors (name, url) values ('ok', 'https://example.com:443/path?q=1');
end $$;

-- The 8-monitor limit: 5 monitors now exist, 3 more are allowed, the 9th is refused.
do $$ begin
  insert into public.statusly_monitors (name, url) values ('m6', 'https://example.com/6'), ('m7', 'https://example.com/7'), ('m8', 'https://example.com/8');
  begin insert into public.statusly_monitors (name, url) values ('m9', 'https://example.com/9'); raise exception 'limit not enforced';
  exception when program_limit_exceeded then null; end;
end $$;

-- Clients cannot write check history, nor change who owns a monitor.
do $$ declare mid uuid; begin
  select id into mid from public.statusly_monitors limit 1;
  begin insert into public.statusly_checks (monitor_id, owner_id, ok) values (mid, '11111111-1111-1111-1111-111111111111', true); raise exception 'client wrote a check';
  exception when insufficient_privilege then null; end;
  begin update public.statusly_monitors set owner_id = '22222222-2222-2222-2222-222222222222' where id = mid; raise exception 'owner changed';
  exception when insufficient_privilege then null; end;
  begin delete from public.statusly_checks; exception when insufficient_privilege then null; end;
end $$;

-- The Edge Function writes checks with the service role (RLS bypassed); emulated here as the superuser.
reset role;
do $$ declare mid uuid; begin
  select id into mid from public.statusly_monitors where name = 'GitHub API';
  insert into public.statusly_checks (monitor_id, owner_id, at, ok, status, latency_ms) values (mid, '11111111-1111-1111-1111-111111111111', now() - interval '10 minutes', true, 200, 120);
  insert into public.statusly_checks (monitor_id, owner_id, at, ok, status, latency_ms, error) values (mid, '11111111-1111-1111-1111-111111111111', now() - interval '5 minutes', false, 503, 90, 'unexpected_status');
  -- ok and error must agree.
  begin insert into public.statusly_checks (monitor_id, owner_id, ok, error) values (mid, '11111111-1111-1111-1111-111111111111', true, 'timeout'); raise exception 'inconsistent check accepted';
  exception when check_violation then null; end;
  begin insert into public.statusly_checks (monitor_id, owner_id, ok) values (mid, '11111111-1111-1111-1111-111111111111', false); raise exception 'failed check without error accepted';
  exception when check_violation then null; end;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false);
do $$ begin
  assert (select count(*) from public.statusly_checks) = 2, 'alice reads her checks';
  begin perform 1 from public.statusly_last_check; raise exception 'clients can read the scheduler view';
  exception when insufficient_privilege then null; end;
end $$;

-- Bob sees nothing of Alice's, cannot edit or delete her monitors, and cannot attach his own to them.
select set_config('request.jwt.claim.sub', :'bob', false);
do $$ begin
  assert (select count(*) from public.statusly_monitors) = 0, 'bob sees no monitors';
  assert (select count(*) from public.statusly_checks) = 0, 'bob sees no checks';
  update public.statusly_monitors set name = 'hijacked';
  delete from public.statusly_monitors;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.statusly_monitors where owner_id = '11111111-1111-1111-1111-111111111111') = 8, 'bob changed nothing';
  assert (select count(*) from public.statusly_monitors where name = 'hijacked') = 0, 'no hijack';
end $$;

-- Deleting a monitor removes its history.
set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false);
delete from public.statusly_monitors where name = 'GitHub API';
reset role;
do $$ begin assert (select count(*) from public.statusly_checks) = 0, 'history deleted with the monitor'; end $$;

-- Anonymous (signed-out) requests get nothing.
set role anon;
do $$ begin
  begin perform 1 from public.statusly_monitors; raise exception 'anon can read monitors';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.statusly_checks; raise exception 'anon can read checks';
  exception when insufficient_privilege then null; end;
  begin perform public.statusly_seed_demo(); raise exception 'anon can seed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'statusly RLS tests passed' as result;
