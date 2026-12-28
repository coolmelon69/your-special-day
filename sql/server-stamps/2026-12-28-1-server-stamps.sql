-- Stamps and spent coupons are changed by the server, not written by the
-- browser. Step 1 of 2.
--
-- LIVE since Dec 28 2026 (migration server_stamps). Order: this file, then the site, then step 2
-- (2026-12-28-2-close-direct-writes.sql). The site from before keeps working
-- until step 2.
--
-- Before: a signed-in person could write "collected" on their own stamps, or
-- "not spent" on their own coupons, straight into the tables. A partner could
-- also change the couple's stops, coupons and coupon prices, which belong to
-- whoever set the couple up.
--
-- After: collecting goes through collect_stamp, which checks the stop is theirs
-- and that the place the phone reports is at the stop. The place is compared
-- and thrown away, never saved. Starting over goes through reset_stamps and
-- reset_coupons, for whoever set the couple up.
--
-- What this can't know is whether the phone tells the truth about its place.
--
-- Run it in one transaction. Tests: bash sql/server-stamps/run-local.sh

-- Did the caller set up the couple they are in? An invite they once made and
-- nobody used doesn't count after they joined someone else's.
create function public.runs_journey() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couples c where c.owner_id = auth.uid() and c.id = coalesce(current_couple_id(), c.id));
$$;

-- Where the stop with this stamp key is, if it is one of the caller's. More
-- than one row when two stops share a time and title. A key can carry one of
-- their date plans in front (src/utils/datePlans.ts), live or not: a stamp can
-- arrive from an offline phone after the plan was switched. The built-in stops
-- are the ones in TimelineSection.tsx; serverStamps.check.ts keeps them in step.
create function public.my_stop_places(p_stamp_key text) returns table (location jsonb)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, current_couple_id() as couple),
  base as (
    select coalesce((
      select substr(p_stamp_key, length(d.id) + 2) from date_plans d, me
       where (case when me.couple is null then d.couple_id is null and d.user_id = me.uid else d.couple_id = me.couple end)
         and d.id <> 'original' and starts_with(p_stamp_key, d.id || ':') limit 1
    ), p_stamp_key) as key
  )
  select jsonb_build_object('latitude', b.lat, 'longitude', b.lng, 'radius', 100)
    from base, (values
      ('9:00 AM-Breakfast Quest', 3.1264380531781195, 101.46812048003719),
      ('11:00 AM-Flower Gathering', 3.1453037807694812, 101.69544687421923),
      ('1:00 PM-Feast Time', 3.1390, 101.6869),
      ('3:30 PM-Memory Capture', 3.1390, 101.6869),
      ('6:00 PM-Melody Hour', 3.1390, 101.6869),
      ('9:00 PM-Starlight Banquet', 3.1390, 101.6869)
    ) as b (key, lat, lng)
   where b.key = base.key
  union all
  select c.location from base, me, custom_stamps c
   where (case when me.couple is null then c.couple_id is null and c.user_id = me.uid else c.couple_id = me.couple end)
     and coalesce(nullif(to_jsonb(c) ->> 'stamp_key', ''), c.time || '-' || c.title) = base.key;
$$;

-- Collect one stop. Answers: collected, reset (the owner reset it after this
-- phone collected it), unknown_stop, no_place or too_far. Asking twice is fine:
-- the earliest time and the first photo stay.
create function public.collect_stamp(
  p_stamp_key text, p_collected_at timestamptz,
  p_latitude double precision, p_longitude double precision,
  p_image_url text default null, p_next_key text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_couple uuid := current_couple_id();
  v_at     timestamptz := least(coalesce(p_collected_at, now()), now());
  v_row    stamps_progress%rowtype;
begin
  if not exists (select 1 from my_stop_places(p_stamp_key)) then return 'unknown_stop'; end if;

  if exists (select 1 from my_stop_places(p_stamp_key) s where jsonb_typeof(s.location) is distinct from 'object') then
    null; -- A stop with no set place can be collected anywhere.
  elsif p_latitude is null or p_longitude is null then
    -- A phone can still hold a stamp from the site before this, which sent no
    -- place. Refusing it protects nothing until step 2 closes the table.
    if not has_table_privilege('authenticated', 'public.stamps_progress', 'UPDATE') then return 'no_place'; end if;
  elsif not exists (
    -- The same distance as calculateDistance in TimelineSection.tsx, in metres,
    -- with a metre to spare for rounding.
    select 1 from my_stop_places(p_stamp_key) s,
      lateral (select (s.location ->> 'latitude')::double precision as lat, (s.location ->> 'longitude')::double precision as lng) t
     where 2 * 6371000 * asin(sqrt(least(1,
             sin(radians(t.lat - p_latitude) / 2) ^ 2
             + cos(radians(p_latitude)) * cos(radians(t.lat)) * sin(radians(t.lng - p_longitude) / 2) ^ 2
           ))) <= coalesce((s.location ->> 'radius')::double precision, 100) + 1
  ) then
    return 'too_far';
  end if;

  insert into stamps_progress (user_id, couple_id, stamp_key, is_past, is_active, checked_at, image_url, updated_at)
  values (v_uid, v_couple, p_stamp_key, true, false, v_at, p_image_url, now())
  on conflict do nothing;
  if not found then
    select * into strict v_row from stamps_progress p
     where p.stamp_key = p_stamp_key
       and (case when v_couple is null then p.couple_id is null and p.user_id = v_uid else p.couple_id = v_couple end)
     for update;
    if not v_row.is_past and v_row.updated_at > v_at then return 'reset'; end if;
    update stamps_progress
       set is_past = true, is_active = false, updated_at = now(),
           checked_at = least(v_at, case when v_row.is_past then v_row.checked_at end),
           image_url = coalesce(v_row.image_url, p_image_url)
     where id = v_row.id;
  end if;

  -- Light up the next stop for the other phone. The old date on a new row says
  -- it was never reset, so a stamp collected there earlier still counts.
  if exists (select 1 from my_stop_places(p_next_key)) then
    insert into stamps_progress (user_id, couple_id, stamp_key, is_active, updated_at)
    values (v_uid, v_couple, p_next_key, true, to_timestamp(0))
    on conflict do nothing;
    update stamps_progress p set is_active = true
     where p.stamp_key = p_next_key and not p.is_past
       and (case when v_couple is null then p.couple_id is null and p.user_id = v_uid else p.couple_id = v_couple end);
  end if;
  return 'collected';
end $$;

-- Keep a stop's first photo. It never collects the stop.
create function public.set_stamp_photo(p_stamp_key text, p_image_url text, p_active boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_couple uuid := current_couple_id();
begin
  if p_image_url is null or not exists (select 1 from my_stop_places(p_stamp_key)) then return false; end if;
  insert into stamps_progress (user_id, couple_id, stamp_key, is_active, image_url, updated_at)
  values (v_uid, v_couple, p_stamp_key, coalesce(p_active, false), p_image_url, to_timestamp(0))
  on conflict do nothing;
  update stamps_progress p set image_url = p_image_url
   where p.stamp_key = p_stamp_key and p.image_url is null
     and (case when v_couple is null then p.couple_id is null and p.user_id = v_uid else p.couple_id = v_couple end);
  return true;
end $$;

-- Un-collect stops, for whoever set the couple up. p_active_key: the stop that
-- is up next afterwards; left out, the lights stay as they are.
create function public.reset_stamps(p_stamp_keys text[], p_active_key text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := current_couple_id();
begin
  if not runs_journey() then return false; end if;
  update stamps_progress p
     set is_past = false, checked_at = null, image_url = null, updated_at = now(),
         is_active = case when p_active_key is null then p.is_active else p.stamp_key = p_active_key end
   where p.stamp_key = any (p_stamp_keys)
     and (case when v_couple is null then p.couple_id is null and p.user_id = auth.uid() else p.couple_id = v_couple end);
  return true;
end $$;

-- Un-spend coupons, for whoever set the couple up: the ones named, or all.
-- Returns the list as it is now, or null for a no.
create function public.reset_coupons(p_coupon_ids bigint[] default null, p_badges boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := current_couple_id();
  v_row    coupon_achievements%rowtype;
begin
  if not runs_journey() then return null; end if;
  update coupon_achievements a
     set redeemed_coupon_ids = case when p_coupon_ids is null then '[]' else coalesce((
           select jsonb_agg(e order by n) from jsonb_array_elements(a.redeemed_coupon_ids) with ordinality t (e, n)
            where e <> all (select to_jsonb(x) from unnest(p_coupon_ids) x)
         ), '[]') end,
         achievements_unlocked = case when p_badges then '[]' else a.achievements_unlocked end,
         achievement_timestamps = case when p_badges then '{}' else a.achievement_timestamps end,
         updated_at = now()
   where (case when v_couple is null then a.couple_id is null and a.user_id = auth.uid() else a.couple_id = v_couple end)
  returning * into v_row;
  return jsonb_build_object(
    'redeemedCouponIds', coalesce(v_row.redeemed_coupon_ids, '[]'),
    'achievementsUnlocked', coalesce(v_row.achievements_unlocked, '[]'),
    'achievementTimestamps', coalesce(v_row.achievement_timestamps, '{}')
  );
end $$;

-- How many stops of today's journey are collected: what the coupon page counts.
create function public.my_stamp_count() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from my_drop_stops() s
    join stamps_progress p on p.stamp_key = s.source and p.is_past
     and (case when current_couple_id() is null then p.couple_id is null and p.user_id = auth.uid() else p.couple_id = current_couple_id() end);
$$;

-- Redeeming, as in sql/2026-12-19-coupon-redeem.sql, and now also: the coupon's
-- stamps have to be there, a hidden built-in coupon isn't in the book, and the
-- "every coupon" badge counts the book here. p_total_coupons, which the browser
-- used to send for that, is ignored; it stays so open tabs keep working.
create or replace function public.redeem_coupon(p_coupon_key text, p_total_coupons integer default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  v_couple    uuid := current_couple_id();
  v_price     integer := 0;
  v_needs     integer;
  v_number    bigint;
  v_hidden    integer[];
  v_row       coupon_achievements%rowtype;
  v_ids       jsonb;
  v_unlocked  jsonb;
  v_stamps    jsonb;
  v_now       bigint := (extract(epoch from now()) * 1000)::bigint;
  v_count     integer;
  v_total     integer;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;

  -- The couple's own list of hidden built-in coupons, or the starting one.
  select s.disabled_default_coupons into v_hidden from couple_settings s
   where s.owner_id = coalesce((select c.owner_id from couples c where c.partner_id = v_uid limit 1), v_uid);
  v_hidden := coalesce(v_hidden, (select g.disabled_default_coupons from global_admin_settings g where g.id = 'global'), '{}');

  -- Which coupon, and what it takes. Only coupons that are in this book.
  if p_coupon_key in ('default:1', 'default:2', 'default:3') then
    v_number := substr(p_coupon_key, 9)::bigint;
    v_needs := v_number; -- 1, 2 and 3 stamps, as in AdventureContext.tsx
    if v_number = any (v_hidden) then
      return jsonb_build_object('status', 'unknown_coupon');
    end if;
  elsif p_coupon_key like 'custom:%' then
    select c.price_coins, c.required_stamps into v_price, v_needs
      from custom_coupons c
     where c.id = substr(p_coupon_key, 8) and not c.hidden
       and (case when v_couple is null then c.couple_id is null and c.user_id = v_uid else c.couple_id = v_couple end);
    if not found then
      return jsonb_build_object('status', 'unknown_coupon');
    end if;
    v_number := coupon_number(substr(p_coupon_key, 8));
  else
    return jsonb_build_object('status', 'unknown_coupon');
  end if;

  -- The redemption row for this scope, locked so two devices take turns.
  insert into coupon_achievements (user_id, couple_id) values (v_uid, v_couple) on conflict do nothing;
  select * into strict v_row from coupon_achievements a
   where (case when v_couple is null then a.couple_id is null and a.user_id = v_uid else a.couple_id = v_couple end)
   for update;

  v_ids := coalesce(v_row.redeemed_coupon_ids, '[]');
  v_unlocked := coalesce(v_row.achievements_unlocked, '[]');
  v_stamps := coalesce(v_row.achievement_timestamps, '{}');

  if v_ids @> to_jsonb(v_number) then
    return jsonb_build_object('status', 'already', 'data', jsonb_build_object(
      'redeemedCouponIds', v_ids, 'achievementsUnlocked', v_unlocked, 'achievementTimestamps', v_stamps));
  end if;

  if my_stamp_count() < v_needs then
    return jsonb_build_object('status', 'not_enough_stamps');
  end if;

  -- Take the price from the person redeeming, or stop with nothing changed.
  if v_price > 0 then
    update profiles set coins = coins - v_price where user_id = v_uid and coins >= v_price;
    if not found then
      return jsonb_build_object('status', 'not_enough_coins');
    end if;
  end if;

  v_ids := v_ids || to_jsonb(v_number);
  v_count := jsonb_array_length(v_ids);
  select (select count(*) from unnest(array[1, 2, 3]) n where n <> all (v_hidden))
       + (select count(*) from custom_coupons c where not c.hidden
           and (case when v_couple is null then c.couple_id is null and c.user_id = v_uid else c.couple_id = v_couple end))
    into v_total;

  if v_count >= 1 and not v_unlocked ? 'adventure-seeker' then
    v_unlocked := v_unlocked || '"adventure-seeker"'::jsonb;
    v_stamps := v_stamps || jsonb_build_object('adventure-seeker', v_now);
  end if;
  if v_count >= 5 and not v_unlocked ? 'romantic-explorer' then
    v_unlocked := v_unlocked || '"romantic-explorer"'::jsonb;
    v_stamps := v_stamps || jsonb_build_object('romantic-explorer', v_now);
  end if;
  if v_count >= v_total and not v_unlocked ? 'coupon-master' then
    v_unlocked := v_unlocked || '"coupon-master"'::jsonb;
    v_stamps := v_stamps || jsonb_build_object('coupon-master', v_now);
  end if;

  update coupon_achievements
     set redeemed_coupon_ids = v_ids, achievements_unlocked = v_unlocked, achievement_timestamps = v_stamps, updated_at = now()
   where id = v_row.id;
  return jsonb_build_object('status', 'redeemed', 'data', jsonb_build_object(
    'redeemedCouponIds', v_ids, 'achievementsUnlocked', v_unlocked, 'achievementTimestamps', v_stamps));
end $$;

revoke all on function public.runs_journey(), public.my_stop_places(text), public.my_stamp_count() from public, anon, authenticated;
revoke all on function public.collect_stamp(text, timestamptz, double precision, double precision, text, text),
  public.set_stamp_photo(text, text, boolean), public.reset_stamps(text[], text), public.reset_coupons(bigint[], boolean),
  public.redeem_coupon(text, integer) from public, anon;
grant execute on function public.collect_stamp(text, timestamptz, double precision, double precision, text, text),
  public.set_stamp_photo(text, text, boolean), public.reset_stamps(text[], text), public.reset_coupons(bigint[], boolean),
  public.redeem_coupon(text, integer) to authenticated;

-- Stops, coupons and settings: a couple's are changed by whoever set it up, and
-- people with no partner change their own. Reading stays as it was. The old
-- rules also let a row carry another couple's id; these don't.
drop policy "custom_stamps_couple_write" on public.custom_stamps;
drop policy "Users can insert their own custom stamps" on public.custom_stamps;
drop policy "Users can update their own custom stamps" on public.custom_stamps;
drop policy "Users can delete their own custom stamps" on public.custom_stamps;
drop policy "custom_coupons_couple_write" on public.custom_coupons;
drop policy "Users can insert their own custom coupons" on public.custom_coupons;
drop policy "Users can update their own custom coupons" on public.custom_coupons;
drop policy "Users can delete their own custom coupons" on public.custom_coupons;
drop policy "admin_settings_couple_write" on public.admin_settings;
drop policy "admin_settings_own_solo" on public.admin_settings;
do $$ declare t text; v_theirs text := '(case when couple_id is null then user_id = (select auth.uid()) else couple_id in (select c.id from public.couples c where c.owner_id = (select auth.uid())) end)'; begin
  foreach t in array array['custom_stamps', 'custom_coupons', 'admin_settings'] loop
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (user_id = (select auth.uid()) and %s)',
      t || '_owner_write', t, v_theirs, v_theirs);
  end loop;
end $$;

notify pgrst, 'reload schema';
