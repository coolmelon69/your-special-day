-- Coin amounts per couple.
--
-- Run on special_day on 2026-12-28 (migration per_couple_coins), together with
-- the lines sql/2026-12-27-account-deletion.sql now has to hand these over.
--
-- Before: coin_rewards was one shared set of six amounts. Any account that had
-- made an invite, used or not, could change what every couple earns.
--
-- After: each couple has its own six, filed under the account that set the
-- couple up, exactly like its shop (sql/per-couple-shop/). Both partners read
-- them. Only whoever set the couple up can change them, as today. Accounts with
-- no partner get the standard amounts, which nobody can change from the site.
--
-- The site that is live now keeps working after it: it sends the same queries,
-- by key, and row level security narrows them to one couple.
--
-- Run it in one transaction. A second run fails on the first line and changes
-- nothing. Tests: bash sql/per-couple-coins/run-local.sh

alter table public.coin_rewards
  add column owner_id uuid references auth.users(id) on delete cascade;

-- ─── the amounts in use today go to the couple that uses them ───
do $$
declare v_owner uuid;
begin
  -- There is one linked couple. If that has changed, stop rather than guess.
  select owner_id into strict v_owner from public.couples where partner_id is not null;
  update public.coin_rewards set owner_id = v_owner;
exception
  when no_data_found or too_many_rows then
    raise exception 'expected exactly one linked couple; decide who keeps the current amounts before running this';
end $$;

alter table public.coin_rewards drop constraint coin_rewards_pkey;
alter table public.coin_rewards
  add constraint coin_rewards_one_per_couple unique nulls not distinct (owner_id, key);

-- ─── the standard amounts: DEFAULT_REWARDS in src/utils/coinRewardKeys.ts ───
insert into public.coin_rewards (owner_id, key, amount) values
  (null, 'level', 10),
  (null, 'photo', 3),
  (null, 'stamp', 10),
  (null, 'drop_common', 25),
  (null, 'drop_rare', 55),
  (null, 'rare_chance', 15);

-- ─── everyone else who has a shop starts from a copy of them ───
insert into public.coin_rewards (owner_id, key, amount)
  select s.owner_id, r.key, r.amount
    from public.shop_settings s cross join public.coin_rewards r
   where s.owner_id is not null and r.owner_id is null
  on conflict do nothing;

-- As it was, plus the coin amounts.
create or replace function public.give_couple_a_shop() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- `do nothing` keeps the shop of someone who unlinked and is inviting again.
  insert into item_shop (owner_id, slug, price, stock, action, hidden)
    select new.owner_id, slug, price, stock, action, hidden from item_shop where owner_id is null
    on conflict do nothing;
  insert into shop_settings (owner_id) values (new.owner_id) on conflict do nothing;
  insert into coin_rewards (owner_id, key, amount)
    select new.owner_id, key, amount from coin_rewards where owner_id is null
    on conflict do nothing;
  return new;
end $$;

-- ─── read your own couple's amounts; whoever set the couple up changes them ───
drop policy if exists coin_rewards_read on public.coin_rewards;
drop policy if exists coin_rewards_write on public.coin_rewards;
create policy coin_rewards_read on public.coin_rewards for select to authenticated
  using (owner_id is not distinct from (select public.my_shop_owner()));
create policy coin_rewards_write on public.coin_rewards for update to authenticated
  using (owner_id = (select auth.uid()) and owner_id = (select public.my_shop_owner()))
  with check (owner_id = (select auth.uid()) and owner_id = (select public.my_shop_owner()));

revoke all on public.coin_rewards from anon, authenticated;
grant select on public.coin_rewards to anon, authenticated;
grant update (amount, updated_at) on public.coin_rewards to authenticated;

-- ─── paying, at the earner's own couple's amounts ───
-- Both as before, apart from whose amounts they read. Whose they are is worked
-- out here from who is signed in, never sent by the app.
create or replace function public.award_coins(p_reason text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_kind   text := split_part(coalesce(p_reason, ''), ':', 1);
  v_detail text := split_part(coalesce(p_reason, ''), ':', 2);
  v_amount integer;
begin
  -- Both halves required. A bare 'photo' would pay once and then block every
  -- real 'photo:x' behind a key that can never be spent.
  if v_kind = '' or v_detail = '' then
    return 0;
  end if;

  -- Keep in step with PAYABLE_KINDS in src/utils/coinRewardKeys.ts.
  if v_kind not in ('level', 'photo', 'stamp') then
    return 0;
  end if;

  select amount into v_amount from coin_rewards
   where key = v_kind and owner_id is not distinct from my_shop_owner();
  if v_amount is null or v_amount <= 0 then
    return 0;
  end if;

  update profiles
     set coins  = coins + v_amount,
         awards = awards || to_jsonb(p_reason)
   where user_id = auth.uid()
     and not awards ? p_reason
     -- The ceiling from the security note. A real account collects a few
     -- dozen of these across a whole journey; 100 is far past that and far
     -- short of an open tap.
     and jsonb_array_length(awards) < 100;

  return case when found then v_amount else 0 end;
end $$;

create or replace function public.record_drop(p_source text, p_slug text, p_rarity text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_coins integer;
begin
  if p_rarity not in ('common', 'rare') then
    raise exception 'unknown rarity: %', p_rarity;
  end if;

  -- Read, never take from the caller: the client sends which rarity it rolled,
  -- and the database alone decides what that is worth.
  select coalesce(
           (select amount from coin_rewards
             where key = case p_rarity when 'rare' then 'drop_rare' else 'drop_common' end
               and owner_id is not distinct from my_shop_owner()),
           case p_rarity when 'rare' then 55 else 25 end
         )
    into v_coins;

  update profiles
     set items = items || jsonb_build_object(
           'slug',   p_slug,
           'rarity', p_rarity,
           'source', p_source,
           'at',     to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
         ),
         coins = coins + v_coins
   where user_id = auth.uid()
     and not exists (
       select 1 from jsonb_array_elements(items) e where e ->> 'source' = p_source
     );

  return found;
end $$;
