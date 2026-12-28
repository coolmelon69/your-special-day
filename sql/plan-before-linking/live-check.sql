-- Run on the real database right after the migration. Everything is rolled back.
-- It acts as real accounts, so it returns yes or no, never who. It links two
-- made-up accounts, never a real one.
begin;
create temp table live_check (n serial, name text, ok boolean);
grant all on live_check, live_check_n_seq to authenticated;
do $$
declare
  v_couple uuid; v_owner uuid; v_partner uuid; v_ok boolean; v_n int; v_code text; v_old text; v_before text;
  v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid();
begin
  select id, owner_id, partner_id into strict v_couple, v_owner, v_partner from couples where partner_id is not null order by created_at limit 1;
  select md5(coalesce(string_agg(x, '' order by x), '')) into v_before from (
    select s::text x from custom_stamps s union all select s::text from custom_coupons s union all select s::text from stamps_progress s
    union all select s::text from date_plans s union all select s::text from couples s) t;
  insert into auth.users (id) values (v_a), (v_b);
  insert into profiles select r.* from (select to_jsonb(p) as j from profiles p limit 1) one, unnest(array[v_a, v_b]) x,
    lateral jsonb_populate_record(null::profiles, one.j || jsonb_build_object('user_id', x, 'couple_id', null, 'display_name', 'Live check')) r;

  -- Someone with no partner sets up a date.
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into custom_stamps (id, "time", title, description, sprite, user_id) values ('live-check-1', '1:00AM', 'Live check 1', 'x', 'x', v_a);
  insert into date_plans (id, user_id, name, is_live) values ('live-check-plan', v_a, 'Live check', true);
  insert into live_check (name, ok) values
    ('with no partner, they add a stop and a plan', (select count(*) = 1 from date_plans)),
    ('collect a stop', collect_stamp('live-check-plan:1:00AM-Live check 1', now(), null, null) = 'collected'),
    ('and start over', reset_stamps(array['live-check-plan:1:00AM-Live check 1']) and reset_coupons() is not null);
  v_code := create_invite();

  -- The other person planned too, and made a code of their own.
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  v_old := create_invite();
  insert into date_plans (id, user_id, name) values ('live-check-own', v_b, 'Live check own');
  insert into live_check (name, ok) values
    ('they see only their own plan', (select count(*) = 1 from date_plans)),
    ('the code links them', redeem_invite(v_code) = 'linked');
  insert into live_check (name, ok) values
    ('now they see the other person''s plan and stop', exists (select 1 from date_plans where id = 'live-check-plan' and is_live and couple_id is not null)
       and exists (select 1 from custom_stamps where id = 'live-check-1')),
    ('they are in one couple', (select count(*) = 1 from couples)),
    ('and can''t start over', not reset_stamps(array['x']) and reset_coupons() is null);
  update date_plans set name = 'x' where couple_id is not null; get diagnostics v_n = row_count;
  begin insert into date_plans (id, user_id, couple_id, name) select 'live-check-p', v_b, id, 'x' from couples; v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('or change the plan', v_n = 0 and v_ok);

  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  update date_plans set name = 'Live check 2' where id = 'live-check-plan'; get diagnostics v_n = row_count;
  insert into live_check (name, ok) values
    ('whoever made the code still changes it', v_n = 1),
    ('unlinking works', unlink_couple());
  insert into live_check (name, ok) values
    ('and the plan stays with them', exists (select 1 from date_plans where id = 'live-check-plan' and couple_id is null));

  -- The real couple.
  perform set_config('request.jwt.claims', json_build_object('sub', v_partner, 'role', 'authenticated')::text, true);
  insert into live_check (name, ok) values ('the real couple''s partner still can''t start over', not reset_stamps(array['x']));
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  insert into live_check (name, ok) values ('and its owner still can', reset_stamps(array['x']));
  reset role;
  insert into live_check (name, ok) values
    ('the unused code is gone', not exists (select 1 from couples where invite_code = v_old)),
    ('nobody else''s stops, coupons, stamps or plans moved', v_before = (select md5(coalesce(string_agg(x, '' order by x), '')) from (
      select s::text x from custom_stamps s where user_id not in (v_a, v_b) union all select s::text from custom_coupons s union all select s::text from stamps_progress s where user_id not in (v_a, v_b)
      union all select s::text from date_plans s where user_id not in (v_a, v_b) union all select s::text from couples s where owner_id not in (v_a, v_b)) t)),
    ('signed out, the calls are closed', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('runs_journey', 'adopt_owner_journey', 'redeem_invite', 'unlink_couple', 'create_invite') and has_function_privilege('anon', p.oid, 'execute')));
end $$;
select string_agg((case when ok then 'pass  ' else 'FAIL  ' end) || name, E'\n' order by n) as result from live_check;
rollback;
