-- Private bucket for a couple's own Wrapped song.
-- NOT RUN. Apply only after Adam approves. Safe to run twice.
-- Tests: bash sql/couple-wrapped-audio/run-local.sh
--
-- Files live at <owner_id>/<file>. Both partners can read. Only the setter
-- (or a solo account) can upload, replace or delete. Does not touch other
-- buckets or policies.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'couple-wrapped-audio',
  'couple-wrapped-audio',
  false,
  10485760,
  array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/x-aac']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "couple-wrapped-audio select own or partner" on storage.objects;
create policy "couple-wrapped-audio select own or partner"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'couple-wrapped-audio'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.couples c
        where c.partner_id = auth.uid()
          and c.owner_id::text = (storage.foldername(name))[1]
      )
    )
  );

drop policy if exists "couple-wrapped-audio insert setter folder" on storage.objects;
create policy "couple-wrapped-audio insert setter folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

drop policy if exists "couple-wrapped-audio update setter folder" on storage.objects;
create policy "couple-wrapped-audio update setter folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  )
  with check (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

drop policy if exists "couple-wrapped-audio delete setter folder" on storage.objects;
create policy "couple-wrapped-audio delete setter folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

commit;
