-- LOCAL ONLY. A stand-in for the parts of the live database the per-couple
-- shop touches, so the migration and its tests run on a throwaway Postgres.
-- Never run this on Supabase: it creates its own auth schema and tables.
--
-- Tables, policies, grants and functions are copied from the live schema as
-- read on Dec 27 2026. Every row is made up; no real shop text is in here.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create table couples (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  partner_id uuid references auth.users(id) on delete cascade,
  invite_code text not null unique,
  code_expires_at timestamptz not null,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint couples_partner_not_owner check (partner_id is null or partner_id <> owner_id)
);
create unique index couples_owner_unique on couples (owner_id);
create unique index couples_partner_unique on couples (partner_id) where partner_id is not null;

create table profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  couple_id uuid references couples(id),
  display_name text,
  coins integer not null default 0 check (coins >= 0),
  items jsonb not null default '[]'
);
create table item_shop (
  slug text primary key,
  price integer not null check (price > 0),
  stock integer check (stock >= 0),
  action text,
  updated_at timestamptz not null default now(),
  hidden boolean not null default false
);
create table shop_settings (
  id text primary key default 'shop' check (id = 'shop'),
  open boolean not null default true,
  updated_at timestamptz not null default now()
);
create table coin_rewards (
  key text primary key,
  amount integer not null default 0 check (amount between 0 and 100),
  updated_at timestamptz not null default now()
);
grant all on couples, profiles, item_shop, shop_settings, coin_rewards to anon, authenticated;

create function current_couple_id() returns uuid
language sql stable security definer set search_path = public as $$
  select couple_id from profiles where user_id = auth.uid();
$$;
create function is_pair_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couples where owner_id = auth.uid());
$$;

alter table couples enable row level security;
alter table profiles enable row level security;
alter table item_shop enable row level security;
alter table shop_settings enable row level security;
alter table coin_rewards enable row level security;
create policy couples_select on couples for select using (auth.uid() = owner_id or auth.uid() = partner_id);
create policy profiles_select on profiles for select using (auth.uid() = user_id);
create policy item_shop_read on item_shop for select to authenticated using (true);
create policy item_shop_write on item_shop for update to authenticated using (is_pair_owner()) with check (is_pair_owner());
create policy shop_settings_read on shop_settings for select to authenticated using (true);
create policy shop_settings_write on shop_settings for update to authenticated using (is_pair_owner()) with check (is_pair_owner());
create policy coin_rewards_read on coin_rewards for select to authenticated using (true);
create policy coin_rewards_write on coin_rewards for update to authenticated using (is_pair_owner()) with check (is_pair_owner());

-- The pairing functions, trimmed to what they do to couples and profiles.
create function create_invite() returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if exists (select 1 from profiles where user_id = auth.uid() and couple_id is not null) then
    raise exception 'you already belong to a couple';
  end if;
  select invite_code into v_code from couples where owner_id = auth.uid() and partner_id is null;
  if v_code is not null then return v_code; end if;
  v_code := upper(substr(md5(random()::text), 1, 6));
  insert into couples (owner_id, invite_code, code_expires_at)
  values (auth.uid(), v_code, now() + interval '7 days');
  return v_code;
end $$;
create function redeem_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare v_row couples%rowtype;
begin
  select * into v_row from couples where invite_code = p_code and partner_id is null;
  if not found then return 'not_found'; end if;
  update couples set partner_id = auth.uid(), linked_at = now() where id = v_row.id;
  update profiles set couple_id = v_row.id where user_id in (v_row.owner_id, auth.uid());
  return 'linked';
end $$;
create function unlink_couple() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from couples where owner_id = auth.uid();
  if not found then raise exception 'only the pair owner can unlink'; end if;
  update profiles set couple_id = null where couple_id = v_id;
  delete from couples where id = v_id;
  return true;
end $$;

-- buy_item and redeem_item exactly as they are live today.
create function buy_item(p_slug text, p_qty integer default 1) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_qty    integer := coalesce(p_qty, 1);
  v_price  integer;
  v_stock  integer;
  v_hidden boolean;
  v_source text := 'shop:' || p_slug;
  v_cost   integer;
  v_stacks boolean;
begin
  if v_qty < 1 or v_qty > 99 then
    raise exception 'bad quantity: %', v_qty;
  end if;
  if not coalesce((select open from shop_settings where id = 'shop'), true) then
    return false;
  end if;
  select price, stock, hidden into v_price, v_stock, v_hidden
    from item_shop where slug = p_slug for update;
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
    update item_shop set stock = stock - v_qty, updated_at = now() where slug = p_slug;
  end if;
  return true;
end $$;
create function redeem_item(p_source text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from item_shop where 'shop:' || slug = p_source and hidden) then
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
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;

-- People. A set up couple 1 and B is linked to them: the pair that uses the
-- shop today. C and D become a second couple inside the tests. E has made an
-- invite nobody used yet. S has no partner.
insert into auth.users select (repeat(x, 8) || '-0000-0000-0000-000000000000')::uuid
  from unnest(array['a','b','c','d','e','f','1']) x;
insert into profiles (user_id, coins, display_name)
  select id, 500, 'Person ' || left(id::text, 1) from auth.users;
insert into couples (owner_id, partner_id, invite_code, code_expires_at, linked_at)
values ('aaaaaaaa-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000000', 'COUPL1', now(), now());
insert into couples (owner_id, invite_code, code_expires_at)
values ('eeeeeeee-0000-0000-0000-000000000000', 'PENDNG', now() + interval '7 days');
update profiles set couple_id = (select id from couples where invite_code = 'COUPL1')
 where user_id::text like 'aaaa%' or user_id::text like 'bbbb%';

-- Couple 1's shop as they have customised it: made-up prices and promises.
insert into item_shop (slug, price) select unnest(array[
  'pecha-berry','cheri-berry','rawst-berry','leppa-berry','fresh-water','potion','sweet-heart','berry-juice','honey',
  'soda-pop','great-ball','casteliacone','moomoo-milk','lemonade','super-potion','escape-rope','full-heal','everstone',
  'exp-share','metronome','ultra-ball','leftovers','love-ball','revive','fire-stone','water-stone','thunder-stone',
  'dawn-stone','moon-stone','amulet-coin','dusk-stone','soothe-bell','max-revive','soul-dew','destiny-knot','full-restore']), 10;
update item_shop set price = 7, action = 'couple one private promise' where slug = 'potion';
update item_shop set hidden = true where slug = 'lemonade';
update item_shop set stock = 3 where slug = 'honey';
insert into shop_settings default values;
insert into coin_rewards (key, amount) values ('level', 10), ('photo', 3), ('stamp', 10);

-- What couple 1's shop looked like before anything changed.
create table before_shop as select slug, price, stock, action, hidden from item_shop;
create table before_rewards as select key, amount from coin_rewards;
