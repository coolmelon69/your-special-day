-- AI usage limit for the groq-proxy Edge Function.
--
-- NOT RUN YET. Run this on the special_day project before deploying groq-proxy.
--
-- One row per user per Malaysia-time day. RLS is on with no policies, so only
-- the service role (the Edge Function) can read or write it; nothing with the
-- anon or an authenticated JWT can touch it.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;
-- No policies on purpose: only the service role bypasses RLS.

-- Add one to today's count and return the new value, in a single statement, so
-- two taps at the same moment can't both slip past the limit. SECURITY DEFINER
-- runs it as the owner; the function is only reachable by the service role, so
-- revoke the default execute grant from anon and authenticated.
create or replace function public.increment_ai_usage(
  p_user_id uuid,
  p_day date,
  p_limit integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count integer;
begin
  insert into public.ai_usage (user_id, day, count, updated_at)
    values (p_user_id, p_day, 1, now())
  on conflict (user_id, day)
    do update set count = public.ai_usage.count + 1, updated_at = now()
  returning count into new_count;
  return new_count;
end;
$$;

revoke all on function public.increment_ai_usage(uuid, date, integer) from public;
revoke all on function public.increment_ai_usage(uuid, date, integer) from anon;
revoke all on function public.increment_ai_usage(uuid, date, integer) from authenticated;
-- Seal the table from direct client access too (Supabase grants new tables to
-- anon/authenticated by default; only the service role should reach it).
revoke all on table public.ai_usage from anon, authenticated;
-- service_role keeps execute via its bypass; no grant needed.
