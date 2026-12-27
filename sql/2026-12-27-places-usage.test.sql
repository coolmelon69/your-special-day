-- Test for sql/2026-12-27-places-usage.sql (read only; safe to run any time).
-- Every row should say pass. Before the SQL is run, every row says FAIL.
--
-- Goal being checked: only the places-proxy function (service role) can read or
-- change the lookup counts, so nobody can reset or skip their own daily limit.

with t as (select to_regclass('public.places_usage') as tbl,
                  to_regprocedure('public.increment_places_usage(uuid,date,integer)') as fn)
select 'places_usage table exists' as check_name,
       case when tbl is not null then 'pass' else 'FAIL' end as result from t
union all
select 'RLS is on for places_usage',
       case when (select relrowsecurity from pg_class where oid = tbl) then 'pass' else 'FAIL' end from t
union all
select 'places_usage has no policies',
       case when tbl is not null and not exists (select 1 from pg_policies where schemaname='public' and tablename='places_usage')
            then 'pass' else 'FAIL' end from t
union all
select 'signed-out and signed-in visitors cannot touch the table',
       case when tbl is not null
             and not has_table_privilege('anon', tbl, 'select,insert,update,delete')
             and not has_table_privilege('authenticated', tbl, 'select,insert,update,delete')
            then 'pass' else 'FAIL' end from t
union all
select 'signed-out and signed-in visitors cannot call the counter',
       case when fn is not null
             and not has_function_privilege('anon', fn, 'execute')
             and not has_function_privilege('authenticated', fn, 'execute')
            then 'pass' else 'FAIL' end from t
union all
select 'the function''s own role can call the counter',
       case when fn is not null and has_function_privilege('service_role', fn, 'execute')
            then 'pass' else 'FAIL' end from t;
