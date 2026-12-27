-- Critical issue #2: per-couple Wrapped text. Plan: docs/per-couple-wrapped-text.md
-- Test (read only): sql/2026-12-19-site-lock-owner.test.sql
--
-- NOT RUN. Run once in the Supabase SQL editor (project special_day), after
-- sql/2026-12-19-site-lock-owner.sql. Only adds a table, so the live app
-- keeps working; the app change on this branch is what starts using it.
--
-- Assumes couples(id uuid, owner_id uuid, partner_id uuid) as used by
-- is_pair_owner(). Check the couple_id type against your couples table first.

begin;

-- ---------------------------------------------------------------------------
-- 1. Wrapped text, one row per couple (or per solo account)
-- ---------------------------------------------------------------------------

create table if not exists public.couple_wrapped_copy (
  -- 'couple:<couple_id>' for a linked pair, 'user:<user_id>' for solo.
  id          text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  couple_id   uuid references public.couples(id) on delete cascade,
  content     jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  constraint couple_wrapped_copy_id_matches_scope check (
    (couple_id is not null and id = 'couple:' || couple_id::text)
    or (couple_id is null and id = 'user:' || user_id::text)
  )
);

create or replace function public.couple_wrapped_copy_touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists couple_wrapped_copy_touch on couple_wrapped_copy;
create trigger couple_wrapped_copy_touch
  before update on couple_wrapped_copy
  for each row execute function couple_wrapped_copy_touch_updated_at();

alter table public.couple_wrapped_copy enable row level security;

-- Signed-out visitors never need this table: the /wrapped page falls back to
-- the global starting text for them.
revoke all on table public.couple_wrapped_copy from anon;
grant select, insert, update, delete on table public.couple_wrapped_copy to authenticated;
revoke all on function public.couple_wrapped_copy_touch_updated_at() from public, anon, authenticated;

-- Read: both partners of the couple; a solo account reads its own row.
drop policy if exists couple_wrapped_copy_select on couple_wrapped_copy;
create policy couple_wrapped_copy_select on couple_wrapped_copy
  for select to authenticated using (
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
  for all to authenticated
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

commit;
