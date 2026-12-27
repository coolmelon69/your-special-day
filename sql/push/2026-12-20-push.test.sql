-- Push notification database checks. Written BEFORE the migration (his rule: test first).
-- Safe on the live project too: the block always ends by raising an error, so
-- every row it writes is rolled back. The error message IS the report:
--   RESULTS pass=N fail=M | <one line per case>
-- Before the migration every case should FAIL (tables missing).
do $tests$
declare
  a uuid; b uuid; cid uuid;
  s_a uuid; n int; ok boolean;
  out text := ''; passes int := 0; fails int := 0;
  ep text := 'https://push.example/test-' || gen_random_uuid();
begin
  select co.owner_id, co.partner_id, co.id into a, b, cid
    from couples co
   where exists (select 1 from profiles p where p.user_id = co.owner_id and p.couple_id = co.id)
     and exists (select 1 from profiles p where p.user_id = co.partner_id and p.couple_id = co.id)
   limit 1;

  -- 01 a member saves their own phone
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute 'insert into public.push_subscriptions (endpoint, p256dh, auth) values ($1, ''k'', ''x'') returning id'
      into s_a using ep;
    execute 'reset role';
    passes := passes + 1; out := out || ' | 01 PASS saves own phone';
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 01 FAIL saves own phone: ' || sqlerrm; end;

  -- 02 the row is stamped with the caller, not whatever they claim
  begin
    execute 'select count(*) from public.push_subscriptions where id = $1 and user_id = $2' into n using s_a, a;
    if n = 1 then passes := passes + 1; out := out || ' | 02 PASS row belongs to caller';
    else fails := fails + 1; out := out || ' | 02 FAIL row belongs to caller: ' || n; end if;
  exception when others then fails := fails + 1; out := out || ' | 02 FAIL row belongs to caller: ' || sqlerrm; end;

  -- 03 nobody can save a phone in someone else's name
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      execute 'insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, ''k'', ''x'')'
        using b, ep || '-b';
      ok := false;
    exception when insufficient_privilege or check_violation then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 03 PASS cannot save for partner';
    else fails := fails + 1; out := out || ' | 03 FAIL cannot save for partner: insert went through'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 03 FAIL cannot save for partner: ' || sqlerrm; end;

  -- 04 the partner cannot see, change or remove A's phone
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute 'select count(*) from public.push_subscriptions where id = $1' into n using s_a;
    execute 'with u as (update public.push_subscriptions set endpoint = ''https://x.example/'' where id = $1 returning 1) select $2::int + count(*) from u' into n using s_a, n;
    execute 'with d as (delete from public.push_subscriptions where id = $1 returning 1) select $2::int + count(*) from d' into n using s_a, n;
    execute 'reset role';
    if n = 0 then passes := passes + 1; out := out || ' | 04 PASS partner cannot touch it';
    else fails := fails + 1; out := out || ' | 04 FAIL partner cannot touch it: touched ' || n; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 04 FAIL partner cannot touch it: ' || sqlerrm; end;

  -- 05 signed-out visitors see nothing
  begin
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
    begin
      execute 'select count(*) from public.push_subscriptions' into n;
      ok := (n = 0);
    exception when insufficient_privilege then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 05 PASS anon sees nothing';
    else fails := fails + 1; out := out || ' | 05 FAIL anon sees nothing: saw ' || n; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 05 FAIL anon sees nothing: ' || sqlerrm; end;

  -- 06 turning it on twice on the same phone updates, not duplicates
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute 'insert into public.push_subscriptions (endpoint, p256dh, auth) values ($1, ''k2'', ''x2'')
             on conflict (user_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth' using ep;
    execute 'select count(*) from public.push_subscriptions where endpoint = $1' into n using ep;
    execute 'reset role';
    if n = 1 then passes := passes + 1; out := out || ' | 06 PASS re-enable updates in place';
    else fails := fails + 1; out := out || ' | 06 FAIL re-enable updates in place: ' || n || ' rows'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 06 FAIL re-enable updates in place: ' || sqlerrm; end;

  -- 07 only https push addresses are kept
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      execute 'insert into public.push_subscriptions (endpoint, p256dh, auth) values (''http://plain.example/x'', ''k'', ''x'')';
      ok := false;
    exception when check_violation then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 07 PASS https only';
    else fails := fails + 1; out := out || ' | 07 FAIL https only: http accepted'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 07 FAIL https only: ' || sqlerrm; end;

  -- 08 the owner can turn it off (delete own row)
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute 'with d as (delete from public.push_subscriptions where endpoint = $1 returning 1) select count(*) from d' into n using ep;
    execute 'reset role';
    if n = 1 then passes := passes + 1; out := out || ' | 08 PASS owner turns it off';
    else fails := fails + 1; out := out || ' | 08 FAIL owner turns it off: ' || n; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 08 FAIL owner turns it off: ' || sqlerrm; end;

  -- 09 signed-in users cannot read or write the once-only log
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      execute 'insert into public.push_events (kind, ref_id) values (''diary_entry'', gen_random_uuid())';
      ok := false;
    exception when insufficient_privilege then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 09 PASS users cannot touch push_events';
    else fails := fails + 1; out := out || ' | 09 FAIL users cannot touch push_events: insert went through'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 09 FAIL users cannot touch push_events: ' || sqlerrm; end;

  -- 10 the sender claims an entry once; a second claim gets nothing back
  begin
    execute 'set local role service_role';
    execute 'with i as (insert into public.push_events (kind, ref_id) values (''diary_entry'', $1) on conflict do nothing returning 1) select count(*) from i' into n using s_a;
    execute 'with i as (insert into public.push_events (kind, ref_id) values (''diary_entry'', $1) on conflict do nothing returning 1) select $2::int * 10 + count(*) from i' into n using s_a, n;
    execute 'reset role';
    if n = 10 then passes := passes + 1; out := out || ' | 10 PASS sender claims an entry once';
    else fails := fails + 1; out := out || ' | 10 FAIL sender claims an entry once: ' || n; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 10 FAIL sender claims an entry once: ' || sqlerrm; end;

  -- 11 the sender (service role) can read the partner's phones and drop a dead one
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute 'insert into public.push_subscriptions (endpoint, p256dh, auth) values ($1, ''k'', ''x'')' using ep || '-b';
    execute 'reset role';
    execute 'set local role service_role';
    execute 'select count(*) from public.push_subscriptions where user_id = $1 and endpoint = $2' into n using b, ep || '-b';
    execute 'with d as (delete from public.push_subscriptions where user_id = $1 and endpoint = $2 returning 1) select $3::int + count(*) from d' into n using b, ep || '-b', n;
    execute 'reset role';
    if n = 2 then passes := passes + 1; out := out || ' | 11 PASS sender reads and cleans';
    else fails := fails + 1; out := out || ' | 11 FAIL sender reads and cleans: ' || n; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 11 FAIL sender reads and cleans: ' || sqlerrm; end;

  -- 12 signed-in users can never read the push keys
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      execute 'select count(*) from public.push_vapid_keys' into n;
      ok := false;
    exception when insufficient_privilege then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 12 PASS users cannot read push keys';
    else fails := fails + 1; out := out || ' | 12 FAIL users cannot read push keys: query ran'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 12 FAIL users cannot read push keys: ' || sqlerrm; end;

  -- 13 signed-out visitors can never read the push keys
  begin
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
    begin
      execute 'select count(*) from public.push_vapid_keys' into n;
      ok := false;
    exception when insufficient_privilege then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 13 PASS anon cannot read push keys';
    else fails := fails + 1; out := out || ' | 13 FAIL anon cannot read push keys: query ran'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 13 FAIL anon cannot read push keys: ' || sqlerrm; end;

  -- 14 signed-in users cannot plant their own keys
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      execute 'insert into public.push_vapid_keys (id, public_key, private_key) values (1, ''p'', ''q'')';
      ok := false;
    exception when insufficient_privilege then ok := true; end;
    execute 'reset role';
    if ok then passes := passes + 1; out := out || ' | 14 PASS users cannot plant keys';
    else fails := fails + 1; out := out || ' | 14 FAIL users cannot plant keys: insert went through'; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 14 FAIL users cannot plant keys: ' || sqlerrm; end;

  -- 15 the sender keeps exactly one pair: a second save never replaces the first
  begin
    execute 'set local role service_role';
    execute 'insert into public.push_vapid_keys (id, public_key, private_key) values (1, ''first-pub'', ''first-priv'') on conflict (id) do nothing';
    execute 'insert into public.push_vapid_keys (id, public_key, private_key) values (1, ''second-pub'', ''second-priv'') on conflict (id) do nothing';
    begin
      execute 'insert into public.push_vapid_keys (id, public_key, private_key) values (2, ''x'', ''y'')';
      ok := false;
    exception when check_violation then ok := true; end;
    execute 'select count(*) from public.push_vapid_keys where public_key = ''first-pub''' into n;
    execute 'reset role';
    if ok and n = 1 then passes := passes + 1; out := out || ' | 15 PASS one pair, never replaced';
    else fails := fails + 1; out := out || ' | 15 FAIL one pair, never replaced: extra row refused=' || ok || ' first kept=' || n; end if;
  exception when others then execute 'reset role'; fails := fails + 1; out := out || ' | 15 FAIL one pair, never replaced: ' || sqlerrm; end;

  -- 16 deleting an account takes its phones with it (delete_account_data deletes the auth user)
  begin
    select count(*) into n
      from pg_constraint c
     where c.conrelid = 'public.push_subscriptions'::regclass
       and c.confrelid = 'auth.users'::regclass
       and c.contype = 'f'
       and c.confdeltype = 'c';
    if n = 1 then passes := passes + 1; out := out || ' | 16 PASS phones go with the account';
    else fails := fails + 1; out := out || ' | 16 FAIL phones go with the account: cascade links=' || n; end if;
  exception when others then fails := fails + 1; out := out || ' | 16 FAIL phones go with the account: ' || sqlerrm; end;

  raise exception 'RESULTS pass=% fail=% %', passes, fails, out;
end
$tests$;
