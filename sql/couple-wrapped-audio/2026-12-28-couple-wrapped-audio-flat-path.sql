-- Follow-up to 2026-12-28-couple-wrapped-audio.sql.
-- NOT RUN on live. Apply only after Adam approves. Safe to run twice.
--
-- Insert and update must use exactly <uid>/<file>. Nested paths are refused.
-- Does not change the bucket, select/delete policies, or other buckets.

begin;

drop policy if exists "couple-wrapped-audio insert setter folder" on storage.objects;
create policy "couple-wrapped-audio insert setter folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 1
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

drop policy if exists "couple-wrapped-audio update setter folder" on storage.objects;
create policy "couple-wrapped-audio update setter folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 1
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  )
  with check (
    bucket_id = 'couple-wrapped-audio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 1
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

commit;
