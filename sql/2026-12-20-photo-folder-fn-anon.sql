-- Close public.can_manage_photo_folder to signed-out visitors.
-- NOT RUN YET. Needs Shafeeq's yes. Test: sql/2026-12-20-photo-folder-fn-anon.test.sql
--
-- The Dec 19 lockdown revoked EXECUTE from PUBLIC, but Supabase also grants
-- EXECUTE on new public functions to anon directly, so anon kept it.
-- Nothing signed out needs it: the stamp-photos policies apply only to
-- signed-in users, and the app never calls it as an RPC.

revoke execute on function public.can_manage_photo_folder(text) from anon;

-- Undo:
-- grant execute on function public.can_manage_photo_folder(text) to anon;
