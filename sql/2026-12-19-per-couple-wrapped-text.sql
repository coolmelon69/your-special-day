-- Critical issue #2: per-couple Wrapped text, and close the shared settings
-- table to strangers. Plan: docs/per-couple-wrapped-text.md
--
-- NOT RUN. Read it, then run it once in the Supabase SQL editor
-- (project special_day). Ship the app change in the same go: once part 2
-- runs, the current app can no longer save Wrapped text.
--
-- Assumes couples(id uuid, owner_id uuid, partner_id uuid) as used by
-- is_pair_owner(). Check the couple_id type against your couples table first.

begin;

-- ---------------------------------------------------------------------------
-- 1. Wrapped text, one row per couple (or per solo account)
-- ---------------------------------------------------------------------------

create table if not exists couple_wrapped_copy (
  -- 'couple:<couple_id>' for a linked pair, 'user:<user_id>' for solo.
  id          text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  couple_id   uuid references couples(id) on delete cascade,
  content     jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  constraint couple_wrapped_copy_id_matches_scope check (
    (couple_id is not null and id = 'couple:' || couple_id::text)
    or (couple_id is null and id = 'user:' || user_id::text)
  )
);

create or replace function couple_wrapped_copy_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists couple_wrapped_copy_touch on couple_wrapped_copy;
create trigger couple_wrapped_copy_touch
  before update on couple_wrapped_copy
  for each row execute function couple_wrapped_copy_touch_updated_at();

alter table couple_wrapped_copy enable row level security;

-- Read: both partners of the couple; a solo account reads its own row.
drop policy if exists couple_wrapped_copy_select on couple_wrapped_copy;
create policy couple_wrapped_copy_select on couple_wrapped_copy
  for select using (
    (couple_id is null and user_id = auth.uid())
    or (couple_id is not null and exists (
      select 1 from couples c
      where c.id = couple_wrapped_copy.couple_id
        and auth.uid() in (c.owner_id, c.partner_id)
    ))
  );

-- Write: only the setter (couples.owner_id) for a couple's row; a solo
-- account for its own row. The receiver can read but not write.
drop policy if exists couple_wrapped_copy_write on couple_wrapped_copy;
create policy couple_wrapped_copy_write on couple_wrapped_copy
  for all
  using (
    (couple_id is null and user_id = auth.uid())
    or (couple_id is not null and exists (
      select 1 from couples c
      where c.id = couple_wrapped_copy.couple_id
        and c.owner_id = auth.uid()
    ))
  )
  with check (
    user_id = auth.uid()
    and (
      couple_id is null
      or exists (
        select 1 from couples c
        where c.id = couple_wrapped_copy.couple_id
          and c.owner_id = auth.uid()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Old global Wrapped row: keep as read-only starting text
-- ---------------------------------------------------------------------------
-- The public read policy (wrapped_template_copy_select) stays. With the write
-- policy gone, the row changes only from the dashboard.

drop policy if exists wrapped_template_copy_write on wrapped_template_copy;

-- ---------------------------------------------------------------------------
-- 3. global_admin_settings: no more writes from any signed-in account
-- ---------------------------------------------------------------------------
-- Reads stay public: the lock screen reads site_lock_enabled before sign-in.
-- After this, the site lock and trainer card switches change only from the
-- dashboard until you pick who controls them (option A below, or B in the
-- plan).

drop policy if exists "Authenticated can update global settings" on global_admin_settings;

-- Make sure a public read policy exists once the open one is gone (that
-- policy was FOR ALL, so it may have been the only one allowing reads).
drop policy if exists global_admin_settings_public_read on global_admin_settings;
create policy global_admin_settings_public_read on global_admin_settings
  for select using (true);

commit;

-- ---------------------------------------------------------------------------
-- Option A (only if you choose "only me as site owner"). Not part of the run
-- above. Put your own auth user id in, then run this block separately.
-- ---------------------------------------------------------------------------
-- create table if not exists site_owners (
--   user_id uuid primary key references auth.users(id) on delete cascade
-- );
-- alter table site_owners enable row level security;  -- no policies: API can't read or write it
--
-- create or replace function is_site_owner()
-- returns boolean language sql stable security definer set search_path = public as $$
--   select exists (select 1 from site_owners where user_id = auth.uid());
-- $$;
--
-- insert into site_owners (user_id) values ('<your auth user id>')
--   on conflict do nothing;
--
-- drop policy if exists global_admin_settings_owner_write on global_admin_settings;
-- create policy global_admin_settings_owner_write on global_admin_settings
--   for all
--   using (is_site_owner())
--   with check (is_site_owner());
