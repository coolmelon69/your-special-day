-- Coupon redeem, done by the database in one step.
--
-- Fixes two bugs from the review:
--   #6  A failed load followed by a redeem wrote an empty list back and erased
--       every earlier redemption. This function adds one coupon to the row it
--       has locked, so it can never write a list it didn't read.
--   #11 Paid coupons were free. The price now lives in the database
--       (custom_coupons.price_coins) and this function takes it from the
--       caller's coins in the same transaction as the redeem.
--
-- Safe to run more than once. Run it before deploying the branch
-- claude/fix-coupon-wipe; the app works without it (free coupons only) but
-- refuses priced coupons until it is in.

-- 1. Coupon prices live in the database, not only on the admin's device.
alter table public.custom_coupons
  add column if not exists price_coins integer not null default 0;

alter table public.custom_coupons
  drop constraint if exists custom_coupons_price_coins_nonneg;
alter table public.custom_coupons
  add constraint custom_coupons_price_coins_nonneg check (price_coins >= 0);

-- 2. The same number the app stores for a custom coupon (convertCouponId in
--    src/utils/couponRedemption.ts): hash = wrap32(hash * 31 + code).
create or replace function public.coupon_number(p_id text)
returns bigint
language plpgsql
immutable
as $$
declare
  h bigint := 0;
  i integer;
begin
  for i in 1 .. coalesce(length(p_id), 0) loop
    h := h * 31 + ascii(substr(p_id, i, 1));
    h := ((h + 2147483648) % 4294967296 + 4294967296) % 4294967296 - 2147483648;
  end loop;
  return 10000 + abs(h);
end $$;

-- 3. Redeem. p_coupon_key is "default:<1-3>" or "custom:<custom_coupons.id>".
--    Returns jsonb: { status, data? } where status is one of
--    redeemed | already | not_enough_coins | unknown_coupon | unauthenticated.
create or replace function public.redeem_coupon(p_coupon_key text, p_total_coupons integer)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid;
  v_price integer := 0;
  v_number bigint;
  v_custom_id text;
  v_row coupon_achievements%rowtype;
  v_ids jsonb;
  v_unlocked jsonb;
  v_stamps jsonb;
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_count integer;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;

  select couple_id into v_couple from profiles where user_id = v_uid;

  -- Which coupon, and what it costs. Only coupons that exist in this book.
  if p_coupon_key in ('default:1', 'default:2', 'default:3') then
    v_number := substr(p_coupon_key, 9)::bigint;
  elsif p_coupon_key like 'custom:%' then
    v_custom_id := substr(p_coupon_key, 8);
    select c.price_coins into v_price
      from custom_coupons c
     where c.id = v_custom_id
       and not c.hidden
       and (
         (v_couple is not null and c.couple_id = v_couple)
         or (v_couple is null and c.user_id = v_uid and c.couple_id is null)
       );
    if not found then
      return jsonb_build_object('status', 'unknown_coupon');
    end if;
    v_number := coupon_number(v_custom_id);
  else
    return jsonb_build_object('status', 'unknown_coupon');
  end if;

  -- The redemption row for this scope, locked so two devices take turns.
  select * into v_row
    from coupon_achievements a
   where (v_couple is not null and a.couple_id = v_couple)
      or (v_couple is null and a.user_id = v_uid and a.couple_id is null)
   for update;

  if not found then
    insert into coupon_achievements (user_id, couple_id)
    values (v_uid, v_couple)
    on conflict do nothing;

    select * into v_row
      from coupon_achievements a
     where (v_couple is not null and a.couple_id = v_couple)
        or (v_couple is null and a.user_id = v_uid and a.couple_id is null)
     for update;

    if not found then
      raise exception 'could not create coupon row';
    end if;
  end if;

  v_ids := coalesce(v_row.redeemed_coupon_ids, '[]'::jsonb);
  v_unlocked := coalesce(v_row.achievements_unlocked, '[]'::jsonb);
  v_stamps := coalesce(v_row.achievement_timestamps, '{}'::jsonb);

  if v_ids @> to_jsonb(v_number) then
    return jsonb_build_object(
      'status', 'already',
      'data', jsonb_build_object(
        'redeemedCouponIds', v_ids,
        'achievementsUnlocked', v_unlocked,
        'achievementTimestamps', v_stamps
      )
    );
  end if;

  -- Take the price from the person redeeming, or stop with nothing changed.
  if v_price > 0 then
    update profiles
       set coins = coins - v_price
     where user_id = v_uid
       and coins >= v_price;
    if not found then
      return jsonb_build_object('status', 'not_enough_coins');
    end if;
  end if;

  v_ids := v_ids || to_jsonb(v_number);
  v_count := jsonb_array_length(v_ids);

  if v_count >= 1 and not v_unlocked ? 'adventure-seeker' then
    v_unlocked := v_unlocked || '"adventure-seeker"'::jsonb;
    v_stamps := v_stamps || jsonb_build_object('adventure-seeker', v_now);
  end if;
  if v_count >= 5 and not v_unlocked ? 'romantic-explorer' then
    v_unlocked := v_unlocked || '"romantic-explorer"'::jsonb;
    v_stamps := v_stamps || jsonb_build_object('romantic-explorer', v_now);
  end if;
  if coalesce(p_total_coupons, 0) > 0 and v_count >= p_total_coupons
     and not v_unlocked ? 'coupon-master' then
    v_unlocked := v_unlocked || '"coupon-master"'::jsonb;
    v_stamps := v_stamps || jsonb_build_object('coupon-master', v_now);
  end if;

  update coupon_achievements
     set redeemed_coupon_ids = v_ids,
         achievements_unlocked = v_unlocked,
         achievement_timestamps = v_stamps,
         updated_at = now()
   where id = v_row.id;

  return jsonb_build_object(
    'status', 'redeemed',
    'data', jsonb_build_object(
      'redeemedCouponIds', v_ids,
      'achievementsUnlocked', v_unlocked,
      'achievementTimestamps', v_stamps
    )
  );
end $$;

revoke all on function public.redeem_coupon(text, integer) from public;
revoke all on function public.redeem_coupon(text, integer) from anon;
grant execute on function public.redeem_coupon(text, integer) to authenticated;
