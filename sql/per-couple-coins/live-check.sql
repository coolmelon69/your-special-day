-- Run on the real database right after the change. Everything is rolled back.
-- It acts as real accounts, so it returns counts and yes or no, never who.
begin;
create temp table live_check (n serial, name text, ok boolean);
grant all on live_check, live_check_n_seq to authenticated;
do $$
declare
  v_owner uuid; v_partner uuid; v_solo uuid; v_n int; v_before text; v_after text;
begin
  select owner_id, partner_id into strict v_owner, v_partner from couples where partner_id is not null;
  select u.id into v_solo from auth.users u join profiles p on p.user_id = u.id
   where p.couple_id is null and not exists (select 1 from couples c where u.id in (c.owner_id, c.partner_id)) limit 1;
  select string_agg(key || ' ' || amount, ', ' order by key) into v_before from coin_rewards where owner_id = v_owner;
  insert into live_check (name, ok) values
    ('the couple has all six amounts', (select count(*) from coin_rewards where owner_id = v_owner) = 6),
    ('the standard set has all six', (select count(*) from coin_rewards where owner_id is null) = 6),
    ('a test account with no partner was found', v_solo is not null);

  -- A stranger makes an invite, which used to be enough.
  perform set_config('request.jwt.claims', json_build_object('sub', v_solo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform create_invite();
  update coin_rewards set amount = 99 where true;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('a stranger with a new invite changes only their own six', v_n = 6);
  reset role;
  select string_agg(key || ' ' || amount, ', ' order by key) into v_after from coin_rewards where owner_id = v_owner;
  insert into live_check (name, ok) values
    ('the couple''s amounts did not move', v_after = v_before),
    ('nor did the standard ones', (select max(amount) from coin_rewards where owner_id is null) = 55);

  perform set_config('request.jwt.claims', json_build_object('sub', v_partner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into live_check (name, ok) values ('the partner reads the couple''s six',
    (select string_agg(key || ' ' || amount, ', ' order by key) from coin_rewards) = v_before);
  insert into live_check (name, ok) values ('and is paid by them',
    award_coins('level:live-check') = (select amount from coin_rewards where key = 'level'));
  update coin_rewards set amount = 98 where true;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('the partner cannot change them', v_n = 0);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update coin_rewards set amount = 44, updated_at = now() where key = 'level';
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('whoever set the couple up can', v_n = 1);
  insert into live_check (name, ok) values ('and is paid that amount', award_coins('level:live-check') = 44);
  reset role;
  insert into live_check (name, ok) values
    ('deleting an account hands the amounts over', pg_get_functiondef('public.delete_account_data'::regproc) like '%update coin_rewards set owner_id = v_partner%');
end $$;
select string_agg((case when ok then 'pass  ' else 'FAIL  ' end) || name, E'\n' order by n) as result from live_check;
rollback;
