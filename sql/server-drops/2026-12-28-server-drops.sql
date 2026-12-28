-- The server decides what a stop drops.
--
-- NOT RUN YET. Run on the special_day project only on your yes, BEFORE the new
-- site goes live. The site that is live now keeps working after it.
--
-- Before: record_drop banked whatever item and rarity the browser sent, for
-- any stop name it sent. Someone technical could give themselves rare items,
-- and coins with them, as often as they liked.
--
-- After: the browser only says which stop. This checks that the stop is on that
-- person's journey, rolls the item here, and pays once. At most 20 in 24 hours,
-- because people make their own stops and could make them endlessly.
--
-- Weak signal: the phone asks ahead (my_drop_offers), so it can show an item
-- with no signal and bank that same one later. Seeing it early doesn't help
-- anyone change it.
--
-- What this can't know is whether they were really at the place: only the
-- phone sees the location.
--
-- Run it in one transaction. Tests: bash sql/server-drops/run-local.sh

-- One roll per person per stop, kept until the stop is collected. Nobody can
-- read or write it from the site; it goes with the account.
create table public.drop_offers (
  user_id    uuid not null references auth.users(id) on delete cascade,
  source     text not null,
  roll       double precision not null,
  slug       text not null,
  rarity     text not null check (rarity in ('common', 'rare')),
  offered_at timestamptz not null default now(),
  primary key (user_id, source)
);
alter table public.drop_offers enable row level security;
revoke all on table public.drop_offers from public, anon, authenticated;

-- The signed-in person's live journey, in order, as src/utils/datePlans.ts
-- builds it (pickActivePlan, buildJourney). The built-in stops are the ones in
-- src/components/TimelineSection.tsx; serverDrops.check.ts keeps them in step.
create function public.my_drop_stops()
returns table (source text, title text, idx integer, is_last boolean, located boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_couple   uuid := (select p.couple_id from profiles p where p.user_id = auth.uid());
  v_live     date_plans%rowtype;
  v_plan     text;
  v_order    text[];
  v_disabled text[];
  v_excluded text[];
begin
  -- The chosen plan, or the original one when none is chosen. If the chosen one
  -- was archived, the open plan changed last.
  select * into v_live from date_plans d
   where (case when v_couple is null then d.couple_id is null and d.user_id = v_uid else d.couple_id = v_couple end)
     and not d.archived
   order by d.is_live desc, d.updated_at desc limit 1;
  if v_live.id is not null and not v_live.is_live and not exists (
    select 1 from date_plans d
     where (case when v_couple is null then d.couple_id is null and d.user_id = v_uid else d.couple_id = v_couple end)
       and d.archived and (d.is_live or d.id = 'original')
  ) then
    select * into v_live from date_plans d
     where (case when v_couple is null then d.couple_id is null and d.user_id = v_uid else d.couple_id = v_couple end)
       and d.id = 'original';
  end if;
  v_plan     := coalesce(v_live.id, 'original');
  v_excluded := coalesce(v_live.excluded_stops, '{}');

  if v_plan = 'original' then
    -- The original plan's order and hidden stops live in the settings. No
    -- column for the order yet: read this way, it counts once there is one.
    select array(select jsonb_array_elements_text(to_jsonb(s) -> 'stamp_order')) into v_order from admin_settings s
     where (case when v_couple is null then s.couple_id is null and s.user_id = v_uid else s.couple_id = v_couple end)
       and jsonb_typeof(to_jsonb(s) -> 'stamp_order') = 'array'
     limit 1;
    -- sql/per-couple-settings/ gives each couple its own hidden list, and
    -- either change can go live first.
    if to_regclass('public.couple_settings') is not null then
      select s.disabled_default_stamps into v_disabled from couple_settings s
       where s.owner_id = coalesce((select c.owner_id from couples c where c.partner_id = v_uid limit 1), v_uid);
    end if;
    v_disabled := coalesce(v_disabled, (select g.disabled_default_stamps from global_admin_settings g where g.id = 'global'));
  else
    v_order    := v_live.stop_order;
    v_disabled := v_live.disabled_defaults;
  end if;
  v_order    := coalesce(v_order, '{}');
  v_disabled := coalesce(v_disabled, '{}');

  return query
  with stops as (
    select 'default:' || d.t as ref, d.at || '-' || d.t as base, d.t as name, true as has_place, 0 as grp, d.n as n
      from (values
        (1::bigint, '9:00 AM', 'Breakfast Quest'),
        (2, '11:00 AM', 'Flower Gathering'),
        (3, '1:00 PM', 'Feast Time'),
        (4, '3:30 PM', 'Memory Capture'),
        (5, '6:00 PM', 'Melody Hour'),
        (6, '9:00 PM', 'Starlight Banquet')
      ) as d (n, at, t)
     where d.t <> all (v_disabled)
    union all
    -- stamp_key is a renamed stop's old key (src/utils/stopKey.ts), from a
    -- column this database may not have yet.
    select 'custom:' || c.id, coalesce(nullif(to_jsonb(c) ->> 'stamp_key', ''), c.time || '-' || c.title), c.title,
           coalesce(jsonb_typeof(c.location) = 'object', false), 1, row_number() over (order by c.created_at, c.id)
      from custom_stamps c
     where (case when v_couple is null then c.couple_id is null and c.user_id = v_uid else c.couple_id = v_couple end)
       and not c.hidden and 'custom:' || c.id <> all (v_excluded)
  ), kept as (
    -- With no order chosen, two stops with the same key are one stop.
    select s.*, row_number() over (partition by s.base order by s.grp, s.n) as copy from stops s
  ), placed as (
    select k.*, row_number() over (order by array_position(v_order, k.ref) nulls last, k.grp, k.n) as place, count(*) over () as total
      from kept k where k.copy = 1 or cardinality(v_order) > 0
  )
  select distinct on (p.base)
         case when v_plan = 'original' then p.base else v_plan || ':' || p.base end,
         p.name, (p.place - 1)::integer, p.place = p.total, p.has_place
    from placed p order by p.base, p.place;
end $$;

-- Roll any stop that has no roll yet, and work out the item for each at today's
-- order and odds. The roll itself never changes, so asking again is no use.
create function public.refresh_drop_offers() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_rare   double precision;
  -- ITEM_POOL and RARE_POOL in src/utils/pokeItems.ts.
  v_common text[] := array['oran-berry', 'sun-stone', 'sitrus-berry', 'heart-scale', 'lucky-egg', 'star-piece'];
  v_rares  text[] := array['rare-candy', 'shiny-charm', 'master-ball'];
begin
  -- One at a time per person, so two tabs can't roll the same stop twice.
  perform 1 from profiles where user_id = auth.uid() for update;
  if not found then return; end if;

  select coalesce((select amount from coin_rewards where key = 'rare_chance' and owner_id is not distinct from my_shop_owner()), 15) / 100.0
    into v_rare;

  insert into drop_offers as o (user_id, source, roll, slug, rarity)
  with rolled as materialized (
    select s.*, coalesce(d.roll, random()) as r
      from my_drop_stops() s
      left join drop_offers d on d.user_id = auth.uid() and d.source = s.source
     where s.located and not exists (
       select 1 from profiles p, jsonb_array_elements(p.items) e where p.user_id = auth.uid() and e ->> 'source' = s.source
     )
  )
  select auth.uid(), x.source, x.r,
         case when x.is_last or x.r < v_rare
              then v_rares[1 + floor(x.r * 3000)::integer % 3]
              else coalesce(
                v_common[array_position(array['Breakfast Quest', 'Flower Gathering', 'Feast Time', 'Memory Capture', 'Melody Hour', 'Starlight Banquet'], x.title)],
                v_common[1 + x.idx % 6]) end,
         case when x.is_last or x.r < v_rare then 'rare' else 'common' end
    from rolled x
  on conflict (user_id, source) do update set slug = excluded.slug, rarity = excluded.rarity;
end $$;

-- What each stop ahead holds, for the phone to keep in case the signal goes.
create function public.my_drop_offers() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform refresh_drop_offers();
  return coalesce((
    select jsonb_agg(jsonb_build_object('source', o.source, 'slug', o.slug, 'rarity', o.rarity) order by o.source)
      from drop_offers o where o.user_id = auth.uid()
       and exists (select 1 from my_drop_stops() s where s.source = o.source and s.located)
  ), '[]');
end $$;

-- Collect one stop's drop. Null means no: not a stop of theirs, or over the
-- day's limit. Asking twice gives the same item and pays nothing.
create function public.claim_drop(p_source text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_items  jsonb;
  v_slug   text;
  v_rarity text;
  v_new    boolean := false;
  v_coins  integer;
begin
  select items into v_items from profiles where user_id = auth.uid() for update;
  if not found then return null; end if;

  select e ->> 'slug', e ->> 'rarity' into v_slug, v_rarity
    from jsonb_array_elements(v_items) e where e ->> 'source' = p_source limit 1;
  if not found then
    if (select count(*) from jsonb_array_elements(v_items) e
         where e ->> 'source' not like 'shop:%'
           and e ->> 'at' > to_char((now() - interval '24 hours') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) >= 20 then
      return null;
    end if;
    perform refresh_drop_offers();
    -- A stop renamed or taken off since the phone last had signal still has the
    -- roll it was given while it was there.
    delete from drop_offers where user_id = auth.uid() and source = p_source
      returning slug, rarity into v_slug, v_rarity;
    if not found then return null; end if;
    v_new := true;
  end if;

  select coalesce(
           (select amount from coin_rewards
             where key = case v_rarity when 'rare' then 'drop_rare' else 'drop_common' end
               and owner_id is not distinct from my_shop_owner()),
           case v_rarity when 'rare' then 55 else 25 end
         )
    into v_coins;

  if v_new then
    update profiles
       set items = items || jsonb_build_object(
             'slug',   v_slug,
             'rarity', v_rarity,
             'source', p_source,
             'at',     to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
           ),
           coins = coins + v_coins
     where user_id = auth.uid();
  end if;
  return jsonb_build_object('slug', v_slug, 'rarity', v_rarity, 'coins', v_coins, 'new', v_new);
end $$;

-- The old call, for tabs left open and drops waiting on phones from before.
-- It no longer listens to the item or the rarity it is sent.
create or replace function public.record_drop(p_source text, p_slug text, p_rarity text) returns boolean
language sql security definer set search_path = public as $$
  select coalesce((claim_drop(p_source) ->> 'new')::boolean, false);
$$;

revoke all on function public.my_drop_stops(), public.refresh_drop_offers() from public, anon, authenticated;
revoke all on function public.my_drop_offers(), public.claim_drop(text), public.record_drop(text, text, text) from public, anon;
grant execute on function public.my_drop_offers(), public.claim_drop(text), public.record_drop(text, text, text) to authenticated;

notify pgrst, 'reload schema';
