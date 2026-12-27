-- A shop per couple.
--
-- NOT RUN on Supabase. Run it on special_day only on Shafeeq's yes.
--
-- Before: item_shop and shop_settings were one shared list. Any account that
-- had made an invite could change it for everyone, and every signed-in account
-- could read the promises written in it.
--
-- After: each couple has its own copy that only the two of them can read, and
-- either of them can change. Accounts with no partner see the standard shop.
--
-- A couple's shop is filed under the account that set the couple up
-- (owner_id = couples.owner_id), not under the couple's own id. A couples row
-- is deleted when a pair unlinks, and that would have taken every price and
-- promise with it.
--
-- owner_id null marks the standard shop. New couples start from a copy of it.
--
-- The app sends the same queries as before (by slug, or id = 'shop'); row level
-- security narrows them to one shop. So this can run before or after the site
-- is deployed. coin_rewards is not touched.
--
-- Run it in one transaction. A second run fails on the first line and changes
-- nothing. Tests: bash sql/per-couple-shop/run-local.sh

alter table public.item_shop
  add column owner_id uuid references auth.users(id) on delete cascade;
alter table public.shop_settings
  add column owner_id uuid references auth.users(id) on delete cascade;

-- ─── the shop in use today goes to the couple that uses it ───
do $$
declare v_owner uuid;
begin
  -- There is one linked couple. If that has changed, stop rather than guess
  -- whose private promises these are.
  select owner_id into strict v_owner from public.couples where partner_id is not null;
  update public.item_shop set owner_id = v_owner;
  update public.shop_settings set owner_id = v_owner;
exception
  when no_data_found or too_many_rows then
    raise exception 'expected exactly one linked couple; decide who keeps the current shop before running this';
end $$;

alter table public.item_shop drop constraint item_shop_pkey;
alter table public.shop_settings drop constraint shop_settings_pkey;
alter table public.item_shop
  add constraint item_shop_one_per_shop unique nulls not distinct (owner_id, slug),
  -- Everyone without a partner shares the standard shop, so nothing in it can
  -- run out.
  add constraint item_shop_standard_unlimited check (owner_id is not null or stock is null);
alter table public.shop_settings
  add constraint shop_settings_one_per_shop unique nulls not distinct (owner_id);

-- ─── the standard shop: the prices in src/utils/itemShop.ts, no promises ───
insert into public.item_shop (owner_id, slug, price) values
  (null, 'pecha-berry', 5),
  (null, 'cheri-berry', 5),
  (null, 'rawst-berry', 5),
  (null, 'leppa-berry', 5),
  (null, 'fresh-water', 5),
  (null, 'potion', 6),
  (null, 'sweet-heart', 6),
  (null, 'berry-juice', 6),
  (null, 'honey', 6),
  (null, 'soda-pop', 7),
  (null, 'great-ball', 8),
  (null, 'casteliacone', 8),
  (null, 'moomoo-milk', 9),
  (null, 'lemonade', 9),
  (null, 'super-potion', 10),
  (null, 'escape-rope', 10),
  (null, 'full-heal', 11),
  (null, 'everstone', 12),
  (null, 'exp-share', 12),
  (null, 'metronome', 13),
  (null, 'ultra-ball', 14),
  (null, 'leftovers', 14),
  (null, 'love-ball', 15),
  (null, 'revive', 16),
  (null, 'fire-stone', 18),
  (null, 'water-stone', 18),
  (null, 'thunder-stone', 18),
  (null, 'dawn-stone', 19),
  (null, 'moon-stone', 20),
  (null, 'amulet-coin', 20),
  (null, 'dusk-stone', 21),
  (null, 'soothe-bell', 22),
  (null, 'max-revive', 22),
  (null, 'soul-dew', 23),
  (null, 'destiny-knot', 24),
  (null, 'full-restore', 25);
insert into public.shop_settings (owner_id) values (null);

-- ─── every other couple starts from a copy of it ───
create function public.give_couple_a_shop() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- `do nothing` keeps the shop of someone who unlinked and is inviting again.
  insert into item_shop (owner_id, slug, price, stock, action, hidden)
    select new.owner_id, slug, price, stock, action, hidden from item_shop where owner_id is null
    on conflict do nothing;
  insert into shop_settings (owner_id) values (new.owner_id) on conflict do nothing;
  return new;
end $$;
revoke execute on function public.give_couple_a_shop() from public, anon, authenticated;
create trigger couples_give_shop after insert on public.couples
  for each row execute function public.give_couple_a_shop();

insert into public.item_shop (owner_id, slug, price)
  select c.owner_id, s.slug, s.price from public.couples c cross join public.item_shop s
   where s.owner_id is null
  on conflict do nothing;
insert into public.shop_settings (owner_id) select owner_id from public.couples on conflict do nothing;

-- ─── whose shop am I in? ───
-- The couple I am linked to comes first, for both partners. Otherwise my own, if
-- I have one: I sent an invite nobody has used yet, or we unlinked. Otherwise
-- null, the standard shop.
create function public.my_shop_owner() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select c.owner_id from profiles p join couples c on c.id = p.couple_id where p.user_id = auth.uid()),
    (select owner_id from shop_settings where owner_id = auth.uid())
  );
$$;
revoke execute on function public.my_shop_owner() from public, anon;
grant execute on function public.my_shop_owner() to authenticated;

-- ─── read your own shop, change your own shop ───
-- Nobody can change the standard shop: `owner_id = null` is never true.
drop policy if exists item_shop_read on public.item_shop;
drop policy if exists item_shop_write on public.item_shop;
drop policy if exists shop_settings_read on public.shop_settings;
drop policy if exists shop_settings_write on public.shop_settings;
create policy item_shop_read on public.item_shop for select to authenticated
  using (owner_id is not distinct from (select public.my_shop_owner()));
create policy item_shop_write on public.item_shop for update to authenticated
  using (owner_id = (select public.my_shop_owner()))
  with check (owner_id = (select public.my_shop_owner()));
create policy shop_settings_read on public.shop_settings for select to authenticated
  using (owner_id is not distinct from (select public.my_shop_owner()));
create policy shop_settings_write on public.shop_settings for update to authenticated
  using (owner_id = (select public.my_shop_owner()))
  with check (owner_id = (select public.my_shop_owner()));

-- Only the columns the app edits. Signed-out visitors keep an empty read, which
-- the navigation bar relies on to stay quiet.
revoke all on public.item_shop, public.shop_settings from anon, authenticated;
grant select on public.item_shop, public.shop_settings to anon, authenticated;
grant update (price, stock, action, hidden, updated_at) on public.item_shop to authenticated;
grant update (open, updated_at) on public.shop_settings to authenticated;

-- ─── buying and using, in the buyer's own shop ───
-- Same as before apart from v_shop / my_shop_owner().
create or replace function public.buy_item(p_slug text, p_qty integer default 1) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_qty    integer := coalesce(p_qty, 1);
  v_price  integer;
  v_stock  integer;
  v_hidden boolean;
  v_source text := 'shop:' || p_slug;
  v_cost   integer;
  v_stacks boolean;
  -- Whose shop this is. Worked out here from who is signed in, never sent by
  -- the app. Null is the standard shop, for someone with no partner.
  v_shop   uuid := my_shop_owner();
begin
  -- The app picks the number, and the app is not to be trusted with it.
  if v_qty < 1 or v_qty > 99 then
    raise exception 'bad quantity: %', v_qty;
  end if;
  if not coalesce((select open from shop_settings
                    where id = 'shop' and owner_id is not distinct from v_shop), true) then
    return false;
  end if;
  -- `for update` makes two people going for the last one queue up, so the shelf
  -- never goes below zero.
  select price, stock, hidden into v_price, v_stock, v_hidden
    from item_shop
   where slug = p_slug and owner_id is not distinct from v_shop
     for update;
  if not found then
    raise exception 'unknown item: %', p_slug;
  end if;
  if v_hidden then return false; end if;
  if v_stock is not null and v_stock < v_qty then return false; end if;
  v_cost := v_price * v_qty;
  select exists (
    select 1 from profiles p, jsonb_array_elements(p.items) e
     where p.user_id = auth.uid() and e ->> 'source' = v_source and e ->> 'redeemedAt' is null
  ) into v_stacks;
  if v_stacks then
    update profiles set coins = coins - v_cost, items = (
      select jsonb_agg(case when e ->> 'source' = v_source and e ->> 'redeemedAt' is null
               then e || jsonb_build_object('qty', coalesce((e ->> 'qty')::integer, 1) + v_qty)
               else e end order by ord)
        from jsonb_array_elements(items) with ordinality as t(e, ord))
     where user_id = auth.uid() and coins >= v_cost;
  else
    update profiles set coins = coins - v_cost, items = items || jsonb_build_object(
             'slug', p_slug, 'rarity', 'common', 'source', v_source, 'qty', v_qty,
             'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
     where user_id = auth.uid() and coins >= v_cost;
  end if;
  if not found then return false; end if;
  if v_stock is not null then
    update item_shop set stock = stock - v_qty, updated_at = now()
     where slug = p_slug and owner_id is not distinct from v_shop;
  end if;
  return true;
end $$;

create or replace function public.redeem_item(p_source text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from item_shop
     where 'shop:' || slug = p_source and hidden
       and owner_id is not distinct from my_shop_owner()) then
    return false;
  end if;
  update profiles set items = (
    select jsonb_agg(case when e ->> 'source' = p_source and e ->> 'redeemedAt' is null
             then e || jsonb_build_object('redeemedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
             else e end order by ord)
      from jsonb_array_elements(items) with ordinality as t(e, ord))
   where user_id = auth.uid() and exists (
     select 1 from jsonb_array_elements(items) e
      where e ->> 'source' = p_source and e ->> 'redeemedAt' is null);
  return found;
end $$;
