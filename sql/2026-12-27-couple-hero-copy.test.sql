-- Test for sql/2026-12-27-couple-hero-copy.sql (read only; safe to run any time).
-- Every row should say pass. Before the change, every row fails.
--
-- Goal being checked: each couple has its own main page header. Whoever set up
-- the couple writes it, both of them read it, and nobody else can do either.

select 'each couple has its own header row' as check_name,
       case when to_regclass('public.couple_hero_copy') is not null then 'pass' else 'FAIL' end as result
union all
select 'row security is on',
       case when exists (
              select 1 from pg_class where oid = to_regclass('public.couple_hero_copy') and relrowsecurity
            ) then 'pass' else 'FAIL' end
union all
select 'no rule is open to everyone, or to signed-out visitors',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'couple_hero_copy')
             and not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'couple_hero_copy'
                and (roles::text <> '{authenticated}'
                     or coalesce(qual, with_check) = 'true'
                     or coalesce(qual, '') || coalesce(with_check, '') not like '%auth.uid()%')
            ) then 'pass' else 'FAIL' end
union all
select 'signed-out visitors have no access at all',
       case when to_regclass('public.couple_hero_copy') is not null
             and not exists (
              select 1 from information_schema.table_privileges
              where table_schema = 'public' and table_name = 'couple_hero_copy' and grantee = 'anon'
            ) then 'pass' else 'FAIL' end
union all
select 'nobody needs to be the site owner',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'couple_hero_copy')
             and not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'couple_hero_copy'
                and coalesce(qual, '') || coalesce(with_check, '') like '%is_site_owner%'
            ) then 'pass' else 'FAIL' end
union all
select 'my_hero_copy() is for signed-in accounts only',
       case when exists (
              select 1 from pg_proc p
              where p.pronamespace = 'public'::regnamespace and p.proname = 'my_hero_copy'
                and has_function_privilege('authenticated', p.oid, 'execute')
                and not has_function_privilege('anon', p.oid, 'execute')
            ) then 'pass' else 'FAIL' end;
