-- Test for sql/2026-12-27-hero-copy.sql (read only; safe to run any time).
-- Every row should say pass. Before the change, the first three rows fail.
--
-- Goal being checked: the main page header can be stored, anyone can read it
-- (signed-out visitors see the page), and only the pair owner can change it.

select 'hero_copy exists, as jsonb, and may be empty' as check_name,
       case when exists (
              select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'global_admin_settings'
                and column_name = 'hero_copy' and data_type = 'jsonb' and is_nullable = 'YES'
            ) then 'pass' else 'FAIL' end as result
union all
select 'only a small object can be stored',
       case when exists (
              select 1 from pg_constraint
              where conrelid = 'public.global_admin_settings'::regclass
                and conname = 'global_admin_settings_hero_copy_shape' and contype = 'c'
            ) then 'pass' else 'FAIL' end
union all
select 'signed-out visitors can read it',
       case when exists (
              select 1 from information_schema.column_privileges
              where table_schema = 'public' and table_name = 'global_admin_settings'
                and column_name = 'hero_copy' and grantee = 'anon' and privilege_type = 'SELECT'
            ) and exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd = 'SELECT' and qual = 'true'
            ) then 'pass' else 'FAIL' end
union all
-- Dec 27: writes moved from any pair owner to the one site owner
-- (sql/2026-12-19-site-lock-owner.sql), which is stricter.
select 'every write needs is_site_owner()',
       case when not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd <> 'SELECT'
                and coalesce(qual, '') || coalesce(with_check, '') not like '%is_site_owner%'
            ) then 'pass' else 'FAIL' end;
