-- Medium issue #2: lock down the stamp-photos bucket.
-- NOT RUN YET. Run in the Supabase SQL editor for project special_day only
-- after the branch claude/secure-photo-uploads is merged (or at the same time).
--
-- What it fixes (read from the live project on 2026-12-19):
--   * stamp-photos had no file_size_limit and no allowed_mime_types.
--   * Its four storage policies were granted to role "public" (signed out
--     visitors included) with only `bucket_id = 'stamp-photos'` as the check.
--     Anyone holding the app's public anon key could list every file, upload
--     anything, overwrite any photo and delete any photo.
--
-- What it does NOT change:
--   * The bucket stays public, so every photo URL already saved in
--     checkpoint_photos, stamps_progress, profiles, cafe_places and the gift
--     print columns keeps working. Public URLs do not go through these
--     policies. Making it private is a separate, larger change
--     (docs/secure-photo-uploads.md).
--   * Existing files are left alone. The limits apply to new uploads only.
--     Today: 97 files, largest 10.1MB, all jpeg/png/webp.
--
-- Every path the app writes starts with the uploader's user id:
--   <user_id>/<stamp>/<photo>.jpg, <user_id>/cafes/..., <user_id>/trainer/...,
--   <user_id>/gift-print/...  (all 97 existing files follow this).

begin;

-- 1. Server-side limits. Match src/utils/uploadGuard.ts.
update storage.buckets
set file_size_limit = 5242880,                                   -- 5MB
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'stamp-photos';

-- 2. Who may read the file list / delete: the owner of the folder, or their
--    partner (a shared journey lets either partner delete a stamp photo).
create or replace function public.can_manage_photo_folder(folder text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and (
       folder = auth.uid()::text
       or exists (
         select 1
         from profiles mine
         join profiles theirs on theirs.couple_id = mine.couple_id
         where mine.user_id = auth.uid()
           and mine.couple_id is not null
           and theirs.user_id::text = folder
       )
     );
$$;

revoke all on function public.can_manage_photo_folder(text) from public;
grant execute on function public.can_manage_photo_folder(text) to authenticated;

-- 3. Replace the wide-open policies.
drop policy if exists "User can upload their own photos 99x3nv_0" on storage.objects;
drop policy if exists "User can upload their own photos 99x3nv_1" on storage.objects;
drop policy if exists "User can upload their own photos 99x3nv_2" on storage.objects;
drop policy if exists "User can upload their own photos 99x3nv_3" on storage.objects;

-- Upload only into your own folder.
create policy "stamp-photos insert own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'stamp-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Overwrite (upsert) only your own files.
create policy "stamp-photos update own folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'stamp-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'stamp-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- List/read through the API: your own and your partner's files only.
-- (Upsert needs this. Public photo URLs never go through it.)
create policy "stamp-photos select own or partner"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'stamp-photos'
    and public.can_manage_photo_folder((storage.foldername(name))[1])
  );

-- Delete: your own and your partner's files only.
create policy "stamp-photos delete own or partner"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'stamp-photos'
    and public.can_manage_photo_folder((storage.foldername(name))[1])
  );

commit;

-- Check after running (read only):
--   select id, public, file_size_limit, allowed_mime_types
--   from storage.buckets where id = 'stamp-photos';
--   -- expect: true, 5242880, {image/jpeg,image/png,image/webp}
--
--   select policyname, cmd, roles from pg_policies
--   where schemaname = 'storage' and tablename = 'objects';
--   -- expect the four "stamp-photos ..." policies, all {authenticated}

-- Undo (puts back the old behaviour exactly, including the open policies):
-- begin;
-- update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'stamp-photos';
-- drop policy if exists "stamp-photos insert own folder" on storage.objects;
-- drop policy if exists "stamp-photos update own folder" on storage.objects;
-- drop policy if exists "stamp-photos select own or partner" on storage.objects;
-- drop policy if exists "stamp-photos delete own or partner" on storage.objects;
-- drop function if exists public.can_manage_photo_folder(text);
-- create policy "User can upload their own photos 99x3nv_0" on storage.objects for insert to public with check (bucket_id = 'stamp-photos');
-- create policy "User can upload their own photos 99x3nv_1" on storage.objects for update to public using (bucket_id = 'stamp-photos');
-- create policy "User can upload their own photos 99x3nv_2" on storage.objects for select to public using (bucket_id = 'stamp-photos');
-- create policy "User can upload their own photos 99x3nv_3" on storage.objects for delete to public using (bucket_id = 'stamp-photos');
-- commit;
