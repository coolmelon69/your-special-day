-- Run on the real database right after step 2. Everything is rolled back.
-- It acts as real accounts, so it returns yes or no, never who.
begin;
create temp table live_check (n serial, name text, ok boolean);
grant all on live_check, live_check_n_seq to authenticated;
do $$
declare
  v_couple uuid; v_owner uuid; v_partner uuid; v_solo uuid; v_ok boolean; v_n int; v_others text; v_stops int; v_key text;
begin
  select id, owner_id, partner_id into strict v_couple, v_owner, v_partner from couples where partner_id is not null order by created_at limit 1;
  select p.user_id into strict v_solo from profiles p
   where p.couple_id is null and not exists (select 1 from couples c where p.user_id in (c.owner_id, c.partner_id)) limit 1;
  select count(*) into v_stops from custom_stamps where couple_id = v_couple;
  select md5(coalesce(string_agg(s::text, '' order by s.id), '')) into v_others from stamps_progress s where user_id <> v_solo and couple_id is distinct from v_couple;

  -- Stops and coupons of their own, so this doesn't depend on today's journey.
  insert into custom_stamps (id, "time", title, description, sprite, user_id, location, hidden) values
    ('live-check-1', '1:00AM', 'Live check 1', 'x', 'x', v_solo, '{"latitude":3,"longitude":101,"radius":100}', false),
    ('live-check-2', '2:00AM', 'Live check 2', 'x', 'x', v_solo, null, false);
  insert into custom_coupons (id, title, description, emoji, color, user_id, required_stamps) values
    ('live-check-a', 'Live check a', 'x', 'x', 'x', v_solo, 0), ('live-check-b', 'Live check b', 'x', 'x', 'x', v_solo, 999);

  perform set_config('request.jwt.claims', json_build_object('sub', v_solo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin insert into stamps_progress (user_id, stamp_key, is_past) values (v_solo, '1:00AM-Live check 1', true); v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('nobody writes a collected stamp', v_ok);
  begin update stamps_progress set is_past = true; v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('or marks one collected', v_ok);
  begin update coupon_achievements set redeemed_coupon_ids = '[]'; v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('or un-spends a coupon', v_ok);
  insert into live_check (name, ok) values
    ('from somewhere else, a stop is refused', collect_stamp('1:00AM-Live check 1', now(), 3.2, 101.5) = 'too_far'),
    ('without a place too', collect_stamp('1:00AM-Live check 1', now(), null, null) = 'no_place'),
    ('and a made-up stop', collect_stamp('live check made up', now(), 3, 101) = 'unknown_stop'),
    ('at the stop, it is collected', collect_stamp('1:00AM-Live check 1', now(), 3, 101) = 'collected'),
    ('a stop with no set place still works anywhere', collect_stamp('2:00AM-Live check 2', now(), null, null) = 'collected');
  insert into live_check (name, ok) values
    ('they can read what they collected', (select count(*) = 2 from stamps_progress where stamp_key like '%Live check%' and is_past)),
    ('a coupon is spent', redeem_coupon('custom:live-check-a') ->> 'status' = 'redeemed'),
    ('and only once', redeem_coupon('custom:live-check-a') ->> 'status' = 'already'),
    ('one that needs more stamps waits', redeem_coupon('custom:live-check-b') ->> 'status' = 'not_enough_stamps'),
    ('someone who set up no couple can''t start over', not reset_stamps(array['1:00AM-Live check 1']) and reset_coupons() is null);
  begin perform my_stamp_count(); v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('the inside steps are closed', v_ok);

  -- The couple's partner: reads everything, changes neither stops nor coupons.
  perform set_config('request.jwt.claims', json_build_object('sub', v_partner, 'role', 'authenticated')::text, true);
  insert into live_check (name, ok) values ('the partner still sees the couple''s stops', (select count(*) = v_stops from custom_stamps where couple_id = v_couple));
  update custom_stamps set title = 'x' where couple_id = v_couple; get diagnostics v_n = row_count; v_ok := v_n = 0;
  update custom_coupons set price_coins = 0 where couple_id = v_couple; get diagnostics v_n = row_count; v_ok := v_ok and v_n = 0;
  delete from custom_coupons where couple_id = v_couple; get diagnostics v_n = row_count; v_ok := v_ok and v_n = 0;
  begin insert into custom_coupons (id, title, user_id, couple_id) values ('live-check-p', 'x', v_partner, v_couple); v_ok := false; exception when insufficient_privilege then null; end;
  insert into live_check (name, ok) values
    ('but can''t change, delete or add any', v_ok),
    ('or start the couple over', not reset_stamps(array['x']) and reset_coupons() is null);

  -- Whoever set the couple up.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  update custom_stamps set hidden = hidden where couple_id = v_couple; get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('the owner can change all of them', v_n = v_stops);
  insert into custom_coupons (id, title, description, emoji, color, user_id, couple_id, required_stamps) values ('live-check-o', 'x', 'x', 'x', 'x', v_owner, v_couple, 0);
  insert into live_check (name, ok) values ('and add a coupon', true);
  select stamp_key into v_key from stamps_progress where couple_id = v_couple and is_past limit 1;
  if v_key is not null then perform reset_stamps(array[v_key]); end if;
  insert into live_check (name, ok) values ('and start a stop over', v_key is null or exists (select 1 from stamps_progress where couple_id = v_couple and stamp_key = v_key and not is_past));
  reset role;
  insert into live_check (name, ok) values
    ('nobody else''s stamps moved', (select md5(coalesce(string_agg(s::text, '' order by s.id), '')) from stamps_progress s where user_id <> v_solo and couple_id is distinct from v_couple) = v_others),
    ('signed out, the calls are closed', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('collect_stamp', 'set_stamp_photo', 'reset_stamps', 'reset_coupons', 'redeem_coupon', 'my_stamp_count', 'my_stop_places', 'runs_journey')
       and has_function_privilege('anon', p.oid, 'execute')));
end $$;
select string_agg((case when ok then 'pass  ' else 'FAIL  ' end) || name, E'\n' order by n) as result from live_check;
rollback;
