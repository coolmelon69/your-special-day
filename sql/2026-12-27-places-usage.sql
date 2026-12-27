-- Daily Google lookup counts for the places-proxy Edge Function.
--
-- NOT RUN YET. Run this on the special_day project before deploying places-proxy.
--
-- Separate from ai_usage: that table allows 20 AI answers a day, while one page
-- of cafe photos can be dozens of lookups, so sharing it would block one with
-- the other. One row per person per Malaysia-time day. Adds a table and a
-- function; changes nothing that exists.

create table if not exists public.places_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  units integer not null default 0,
  primary key (user_id, day)
);

alter table public.places_usage enable row level security;
-- No policies on purpose: only the service role (the function) gets in.
revoke all on table public.places_usage from anon, authenticated;

-- Adds to today's count and returns the new total in one statement, so two taps
-- at the same moment can't both slip past the limit.
create or replace function public.increment_places_usage(p_user_id uuid, p_day date, p_units integer)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.places_usage as u (user_id, day, units)
    values (p_user_id, p_day, p_units)
  on conflict (user_id, day)
    do update set units = u.units + excluded.units
  returning u.units;
$$;

revoke all on function public.increment_places_usage(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.increment_places_usage(uuid, date, integer) to service_role;
