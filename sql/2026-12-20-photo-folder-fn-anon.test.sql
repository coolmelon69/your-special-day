-- Test for sql/2026-12-20-photo-folder-fn-anon.sql (read only; safe to run any time).
-- Every row should say pass. Before the fix, "anon cannot execute" fails.
--
-- Why: Supabase's security advisor (Dec 20) flags that signed-out visitors
-- (role anon) can call public.can_manage_photo_folder through
-- /rest/v1/rpc/can_manage_photo_folder. It returns false for them, but a
-- SECURITY DEFINER function has no reason to be callable signed out.
-- Signed-in users must keep EXECUTE: the stamp-photos storage policies call it.

select 'anon cannot execute' as check_name,
       case when not has_function_privilege('anon', 'public.can_manage_photo_folder(text)', 'execute')
            then 'pass' else 'FAIL' end as result
union all
select 'authenticated can still execute (storage policies need it)',
       case when has_function_privilege('authenticated', 'public.can_manage_photo_folder(text)', 'execute')
            then 'pass' else 'FAIL' end
union all
select 'stamp-photos select and delete policies still use it',
       case when (select count(*) from pg_policies
                  where schemaname = 'storage' and tablename = 'objects'
                    and policyname in ('stamp-photos select own or partner', 'stamp-photos delete own or partner')
                    and qual like '%can_manage_photo_folder%') = 2
            then 'pass' else 'FAIL' end
union all
select 'storage policies are for signed-in users only',
       case when not exists (select 1 from pg_policies
                             where schemaname = 'storage' and tablename = 'objects'
                               and policyname like 'stamp-photos%'
                               and roles::text <> '{authenticated}')
            then 'pass' else 'FAIL' end;
