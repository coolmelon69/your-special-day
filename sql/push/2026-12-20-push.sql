-- Web push for the diary: which phones want notifications, and a once-only log
-- so one diary entry never buzzes the partner twice.
-- Tests: sql/push/2026-12-20-push.test.sql (rolled back, safe to run any time).
--
-- push_subscriptions: one row per phone/browser that tapped "Notify me".
--   Each person reads, adds, changes and removes only their own rows.
--   The Edge Function reads the partner's rows with the service role.
-- push_events: written only by the Edge Function (service role). No user access.

create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint     text not null check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh       text not null check (char_length(p256dh) between 1 and 200),
  auth         text not null check (char_length(auth) between 1 and 100),
  user_agent   text check (user_agent is null or char_length(user_agent) <= 300),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table if not exists public.push_events (
  kind        text not null check (kind in ('diary_entry')),
  ref_id      uuid not null,
  created_at  timestamptz not null default now(),
  primary key (kind, ref_id)
);

create or replace function public.push_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.push_touch_updated_at() from public, anon, authenticated;

drop trigger if exists push_subscriptions_touch on public.push_subscriptions;
create trigger push_subscriptions_touch before update on public.push_subscriptions
  for each row execute function public.push_touch_updated_at();

revoke all on public.push_subscriptions, public.push_events from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.push_events to service_role;

alter table public.push_subscriptions enable row level security;
alter table public.push_events enable row level security;

drop policy if exists push_subscriptions_own_read on public.push_subscriptions;
create policy push_subscriptions_own_read on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_own_insert on public.push_subscriptions;
create policy push_subscriptions_own_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_own_update on public.push_subscriptions;
create policy push_subscriptions_own_update on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- push_events: RLS on with no policies, so only the service role (which
-- bypasses RLS) can use it.
