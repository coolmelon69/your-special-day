-- Test for sql/2026-12-19-ai-usage.sql (read only; safe to run any time).
-- Every row should say pass. Before the SQL is run, all rows fail.
--
-- Goal being checked: the ai_usage table is reachable only by the Edge
-- Function (service role) and the counter function is not callable by anon or
-- a normal signed-in user.

select 'ai_usage table exists' as check_name,
       case when exists (select 1 from pg_tables where schemaname='public' and tablename='ai_usage')
            then 'pass' else 'FAIL' end as result
union all
select 'RLS is on for ai_usage',
       case when (select relrowsecurity from pg_class where oid='public.ai_usage'::regclass)
            then 'pass' else 'FAIL' end
union all
select 'ai_usage has no policies (only service role reaches it)',
       case when (select count(*) from pg_policies where schemaname='public' and tablename='ai_usage')=0
            then 'pass' else 'FAIL' end
union all
select 'increment_ai_usage exists',
       case when exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                         where n.nspname='public' and p.proname='increment_ai_usage')
            then 'pass' else 'FAIL' end
union all
select 'anon cannot execute increment_ai_usage',
       case when not has_function_privilege('anon','public.increment_ai_usage(uuid,date,integer)','execute')
            then 'pass' else 'FAIL' end
union all
select 'authenticated cannot execute increment_ai_usage',
       case when not has_function_privilege('authenticated','public.increment_ai_usage(uuid,date,integer)','execute')
            then 'pass' else 'FAIL' end;
