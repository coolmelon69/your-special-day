-- Saved date plans: many reusable journeys instead of one.
--
-- Run once in the Supabase SQL editor. Until it runs, the app keeps working
-- exactly as before (one "Original plan", live), and the admin panel saves
-- new plans on that device only.
--
-- Scoping matches every other shared table (see src/utils/coupleScope.ts):
--   linked  ->  couple_id = <profiles.couple_id>
--   solo    ->  user_id = auth.uid() AND couple_id IS NULL
-- If your shared-journey SQL uses a helper function for the caller's couple
-- id, you can swap the subqueries below for it; the predicate must match.
--
-- Nothing here touches existing rows. The original journey keeps its stamps
-- (stamps_progress keys without a plan prefix) and its order (admin_settings).

create table if not exists public.date_plans (
  row_id uuid primary key default gen_random_uuid(),
  id text not null,                       -- plan id; 'original' for the journey that existed before plans
  user_id uuid not null references auth.users (id) on delete cascade,
  couple_id uuid null,
  name text not null check (length(btrim(name)) > 0),
  plan_date date null,
  stop_order text[] not null default '{}',        -- 'default:<title>' | 'custom:<id>'
  disabled_defaults text[] not null default '{}', -- built-in stop titles left out
  excluded_stops text[] not null default '{}',    -- 'custom:<id>' stops left out of this plan only
  archived boolean not null default false,
  is_live boolean not null default false,
  copied_from text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per plan id per scope. Not partial: PostgREST sends a bare column
-- list as the conflict target (see scopeConflict in coupleScope.ts).
create unique index if not exists date_plans_user_id_id_key on public.date_plans (user_id, id);
create unique index if not exists date_plans_couple_id_id_key on public.date_plans (couple_id, id);

alter table public.date_plans enable row level security;

drop policy if exists "date_plans scoped read" on public.date_plans;
create policy "date_plans scoped read" on public.date_plans
  for select using (
    (couple_id is not null and couple_id = (select p.couple_id from public.profiles p where p.user_id = auth.uid()))
    or (couple_id is null and user_id = auth.uid())
  );

drop policy if exists "date_plans scoped insert" on public.date_plans;
create policy "date_plans scoped insert" on public.date_plans
  for insert with check (
    user_id = auth.uid()
    and (
      couple_id is null
      or couple_id = (select p.couple_id from public.profiles p where p.user_id = auth.uid())
    )
  );

drop policy if exists "date_plans scoped update" on public.date_plans;
create policy "date_plans scoped update" on public.date_plans
  for update using (
    (couple_id is not null and couple_id = (select p.couple_id from public.profiles p where p.user_id = auth.uid()))
    or (couple_id is null and user_id = auth.uid())
  ) with check (
    (couple_id is not null and couple_id = (select p.couple_id from public.profiles p where p.user_id = auth.uid()))
    or (couple_id is null and user_id = auth.uid())
  );

-- No delete policy on purpose: plans are archived, never deleted.
