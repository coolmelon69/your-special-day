-- Test for sql/2026-12-20-site-lock-password.sql (read only; safe to run any time).
-- Every row should say pass. Before the SQL is run, all rows report FAIL
-- (the objects don't exist yet); it does not error.
--
-- Goal being checked: the site_lock table is reachable only through the
-- functions; set/clear are owner-only (not callable by signed-out visitors);
-- verify is callable by everyone (the lockscreen runs before sign-in); and the
-- hash column is never exposed to anon or a normal signed-in user.

select 'site_lock table exists with RLS on' as check_name,
       case when to_regclass('public.site_lock') is not null
             and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.site_lock')), false)
            then 'pass' else 'FAIL' end as result
union all
select 'site_lock has no policies (only the functions reach it)',
       case when to_regclass('public.site_lock') is not null
             and (select count(*) from pg_policies where schemaname='public' and tablename='site_lock') = 0
            then 'pass' else 'FAIL' end
union all
select 'set_site_lock_password exists and checks is_pair_owner()',
       case when exists (
              select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
              where n.nspname='public' and p.proname='set_site_lock_password'
                and pg_get_functiondef(p.oid) like '%is_pair_owner%')
            then 'pass' else 'FAIL' end
union all
select 'anon cannot set or clear the password',
       case when to_regprocedure('public.set_site_lock_password(text)') is not null
             and to_regprocedure('public.clear_site_lock_password()') is not null
             and not has_function_privilege('anon','public.set_site_lock_password(text)','execute')
             and not has_function_privilege('anon','public.clear_site_lock_password()','execute')
            then 'pass' else 'FAIL' end
union all
select 'anon and authenticated can verify a password',
       case when to_regprocedure('public.verify_site_lock(text)') is not null
             and has_function_privilege('anon','public.verify_site_lock(text)','execute')
             and has_function_privilege('authenticated','public.verify_site_lock(text)','execute')
            then 'pass' else 'FAIL' end
union all
select 'anon cannot read the hash table directly',
       case when to_regclass('public.site_lock') is not null
             and not has_table_privilege('anon','public.site_lock','select')
            then 'pass' else 'FAIL' end;
