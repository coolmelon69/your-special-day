-- The order of a journey's stops, when its owner hasn't chosen one.
--
-- LIVE since Dec 28 2026 (migration stop_order).
--
-- The site now shows such stops by time of day (src/utils/stopTime.ts). They
-- used to be the built-in ones and then the couple's own as they were typed in.
-- The last stop of a journey always gives a rare item, and this is where the
-- database decides which stop is last, so it has to sort the same way.
-- Changes no saved row. Tests: bash sql/stop-order/run-local.sh

-- The minute of the date a stop's time means, or null when there is no clock
-- time in it. Before 5 AM is still the night before. `clockMinutes` in the site.
create function public.stop_minutes(p_time text) returns integer
language sql immutable set search_path = public as $$
  select case
    when m is null or (m[2] is null and m[3] is null) or coalesce(m[2]::integer, 0) > 59 then null
    when m[3] is null and m[1]::integer > 23 then null
    when m[3] is not null and m[1]::integer not between 1 and 12 then null
    else (h + case when h < 5 then 24 else 0 end) * 60 + coalesce(m[2]::integer, 0)
  end
  from (select regexp_match(translate(p_time, U&'\00A0\2009\202F' || E'\t\n\r', '      '),
                            '^ *([0-9]{1,2})(?:[:.]([0-9]{2}))?(?![0-9]) *(?:([ap])\.?m(?![a-z]))?', 'i')) r (m),
  lateral (select case when m[3] is null then m[1]::integer
                       else m[1]::integer % 12 + case when lower(m[3]) = 'p' then 12 else 0 end end) x (h);
$$;
revoke all on function public.stop_minutes(text) from public, anon, authenticated;

-- As in sql/server-drops/, but for the "timed" and "placed" steps.
create or replace function public.my_drop_stops()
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
    select 'default:' || d.t as ref, d.at || '-' || d.t as base, d.t as name, d.at as said, true as has_place, 0 as grp, d.n as n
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
    select 'custom:' || c.id, coalesce(nullif(to_jsonb(c) ->> 'stamp_key', ''), c.time || '-' || c.title), c.title, c.time,
           coalesce(jsonb_typeof(c.location) = 'object', false), 1, row_number() over (order by c.created_at, c.id)
      from custom_stamps c
     where (case when v_couple is null then c.couple_id is null and c.user_id = v_uid else c.couple_id = v_couple end)
       and not c.hidden and 'custom:' || c.id <> all (v_excluded)
  ), kept as (
    -- With no order chosen, two stops with the same key are one stop.
    select s.*, row_number() over (partition by s.base order by s.grp, s.n) as copy from stops s
  ), timed as (
    -- With no order chosen, by time of day. A stop with no clock time stays
    -- behind the one it was added after: they share a lead.
    select k.*, count(k.at) over (order by k.grp, k.n) as lead
      from (select kept.*, stop_minutes(kept.said) as at from kept where kept.copy = 1 or cardinality(v_order) > 0) k
  ), led as (
    select t.*, coalesce(max(t.at) over (partition by t.lead), -1) as lead_at from timed t
  ), placed as (
    select l.*, count(*) over () as total, row_number() over (order by
             array_position(v_order, l.ref) nulls last,
             case when cardinality(v_order) = 0 then l.lead_at end,
             l.grp, l.n) as place
      from led l
  )
  select distinct on (p.base)
         case when v_plan = 'original' then p.base else v_plan || ':' || p.base end,
         p.name, (p.place - 1)::integer, p.place = p.total, p.has_place
    from placed p order by p.base, p.place;
end $$;
