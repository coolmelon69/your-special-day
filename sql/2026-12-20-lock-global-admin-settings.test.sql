-- Test for sql/2026-12-20-lock-global-admin-settings.sql (read only; safe to run any time).
-- Every row should say pass. Before the fix, the first three rows fail.
--
-- Goal being checked: only the pair owner can write global_admin_settings,
-- reads stay open, and no leftover policy lets any authenticated user write.

select 'no permissive write policy with using = true' as check_name,
       case when not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd in ('ALL', 'UPDATE', 'INSERT', 'DELETE')
                and coalesce(qual, 'true') = 'true'
                and coalesce(with_check, 'true') = 'true'
            )
            then 'pass' else 'FAIL' end as result
union all
select 'the old "Authenticated can update global settings" policy is gone',
       case when not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and policyname = 'Authenticated can update global settings'
            )
            then 'pass' else 'FAIL' end
union all
select 'insert / update / delete all require is_pair_owner()',
       case when (
              select count(*) from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd in ('INSERT', 'UPDATE', 'DELETE')
                and coalesce(qual, '') || coalesce(with_check, '') like '%is_pair_owner%'
            ) = 3
            then 'pass' else 'FAIL' end
union all
select 'write policies are for signed-in users only (not anon/public)',
       case when not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd in ('INSERT', 'UPDATE', 'DELETE')
                and roles::text <> '{authenticated}'
            )
            then 'pass' else 'FAIL' end
union all
select 'reads stay open to everyone',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd = 'SELECT' and coalesce(qual, 'true') = 'true'
            )
            then 'pass' else 'FAIL' end;
