-- Diary postcards: which design an entry was sent in, designs made from a
-- photo of a real card, and which designs a couple has switched off.
--
-- NOT RUN. Run in the Supabase SQL editor (project special_day) BEFORE the
-- branch claude/diary-postcards goes live. Safe to run twice.
-- Test cases: bash sql/diary-postcards/run-local.sh
--
-- Who may do what:
--   * An entry's design is a plain column on diary_entries, so its existing
--     rules cover it. Empty means the plain page every old entry has.
--   * A design made from a photo belongs to whoever added it. They and their
--     partner see it (can_manage_photo_folder, the same rule as your photos),
--     so linking or unlinking needs no copying.
--   * shared = true offers it to every couple. Only is_site_owner() can do
--     that, never is_pair_owner(): any account that makes an invite passes that.
--   * Files sit in their own private bucket, opened by one-hour signed links.
--   * Designs are retired, not deleted, so entries sent in one keep it. When
--     their maker deletes their account the partner gets them
--     (sql/2026-12-27-account-deletion.sql, run again after this file).
--     With no partner they go too.

begin;

-- 1. Which design an entry came in.
alter table public.diary_entries add column if not exists design text;
alter table public.diary_entries drop constraint if exists diary_entries_design_check;
alter table public.diary_entries add constraint diary_entries_design_check
  check (design is null or design ~ '^[a-z0-9-]{1,40}$');

-- 2. Designs made from a photo.
create table if not exists public.postcard_designs (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 24),
  shared      boolean not null default false,
  width       integer not null check (width between 40 and 4000),
  height      integer not null check (height between 40 and 4000),
  front_path  text,
  back_path   text,
  layout      jsonb not null default '{}' check (jsonb_typeof(layout) = 'object' and char_length(layout::text) <= 4000),
  created_at  timestamptz not null default now(),
  retired_at  timestamptz,
  constraint postcard_designs_one_side check (front_path is not null or back_path is not null),
  -- A design can only show files from its maker's own folder.
  constraint postcard_designs_own_files check (
    (front_path is null or split_part(front_path, '/', 1) = created_by::text)
    and (back_path is null or split_part(back_path, '/', 1) = created_by::text))
);
create index if not exists postcard_designs_maker_idx on public.postcard_designs (created_by);

alter table public.postcard_designs enable row level security;
revoke all on public.postcard_designs from anon, authenticated;
grant select, insert on public.postcard_designs to authenticated;
-- Only these two can change later. Not shared, and not the files.
grant update (name, retired_at) on public.postcard_designs to authenticated;

drop policy if exists postcard_designs_read on public.postcard_designs;
create policy postcard_designs_read on public.postcard_designs for select to authenticated
  using (shared or public.can_manage_photo_folder(created_by::text));
drop policy if exists postcard_designs_insert on public.postcard_designs;
create policy postcard_designs_insert on public.postcard_designs for insert to authenticated
  with check (created_by = (select auth.uid()) and (not shared or public.is_site_owner()));
drop policy if exists postcard_designs_update on public.postcard_designs;
create policy postcard_designs_update on public.postcard_designs for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

-- 3. Designs switched off in a couple's picker. Either partner can switch one
--    back on, so both can clear the other's rows.
create table if not exists public.postcard_hidden (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  design      text not null check (design ~ '^[a-z0-9-]{1,40}$'),
  created_at  timestamptz not null default now(),
  primary key (user_id, design)
);
alter table public.postcard_hidden enable row level security;
revoke all on public.postcard_hidden from anon, authenticated;
grant select, insert, delete on public.postcard_hidden to authenticated;

drop policy if exists postcard_hidden_read on public.postcard_hidden;
create policy postcard_hidden_read on public.postcard_hidden for select to authenticated
  using (public.can_manage_photo_folder(user_id::text));
drop policy if exists postcard_hidden_insert on public.postcard_hidden;
create policy postcard_hidden_insert on public.postcard_hidden for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists postcard_hidden_delete on public.postcard_hidden;
create policy postcard_hidden_delete on public.postcard_hidden for delete to authenticated
  using (public.can_manage_photo_folder(user_id::text));

-- 4. The two names written on a card. Profiles are readable only by their
--    owner, so this returns the names and nothing else.
create or replace function public.couple_names()
returns table (user_id uuid, name text)
language sql stable security definer set search_path = public
as $$
  select p.user_id, p.display_name
    from profiles p
   where p.user_id = auth.uid()
      or p.couple_id = (select m.couple_id from profiles m where m.user_id = auth.uid());
$$;
revoke all on function public.couple_names() from public, anon;
grant execute on function public.couple_names() to authenticated;

-- 5. The files. Private, same limits as stamp-photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('postcard-designs', 'postcard-designs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "postcard-designs insert own folder" on storage.objects;
create policy "postcard-designs insert own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'postcard-designs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "postcard-designs select own, partner or shared" on storage.objects;
create policy "postcard-designs select own, partner or shared" on storage.objects for select to authenticated
  using (bucket_id = 'postcard-designs' and (
    public.can_manage_photo_folder((storage.foldername(name))[1])
    or exists (select 1 from public.postcard_designs d
                where d.shared and objects.name in (d.front_path, d.back_path))));
drop policy if exists "postcard-designs delete own folder" on storage.objects;
create policy "postcard-designs delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'postcard-designs' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
