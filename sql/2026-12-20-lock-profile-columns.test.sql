-- Test for sql/2026-12-20-lock-profile-columns.sql (read only; safe to run any time).
-- Every row should say pass. Before the fix, the first two rows fail.
--
-- Goal: a normal signed-in user cannot write coins, items, purchases,
-- couple_id or awards on profiles, but can still save the editable fields and
-- mark the diary as seen.

select 'authenticated cannot UPDATE coins/items/purchases/couple_id/awards' as check_name,
       case when not has_column_privilege('authenticated','public.profiles','coins','UPDATE')
             and not has_column_privilege('authenticated','public.profiles','items','UPDATE')
             and not has_column_privilege('authenticated','public.profiles','purchases','UPDATE')
             and not has_column_privilege('authenticated','public.profiles','couple_id','UPDATE')
             and not has_column_privilege('authenticated','public.profiles','awards','UPDATE')
            then 'pass' else 'FAIL' end as result
union all
select 'authenticated cannot INSERT coins/items/couple_id',
       case when not has_column_privilege('authenticated','public.profiles','coins','INSERT')
             and not has_column_privilege('authenticated','public.profiles','items','INSERT')
             and not has_column_privilege('authenticated','public.profiles','couple_id','INSERT')
            then 'pass' else 'FAIL' end
union all
select 'authenticated can still UPDATE the editable profile fields',
       case when has_column_privilege('authenticated','public.profiles','display_name','UPDATE')
             and has_column_privilege('authenticated','public.profiles','team_id','UPDATE')
             and has_column_privilege('authenticated','public.profiles','photo_url','UPDATE')
             and has_column_privilege('authenticated','public.profiles','card_title','UPDATE')
            then 'pass' else 'FAIL' end
union all
select 'authenticated can still mark the diary seen (diary_seen_at)',
       case when has_column_privilege('authenticated','public.profiles','diary_seen_at','UPDATE')
            then 'pass' else 'FAIL' end
union all
select 'authenticated can still create its own row (user_id + name/card fields)',
       case when has_column_privilege('authenticated','public.profiles','user_id','INSERT')
             and has_column_privilege('authenticated','public.profiles','display_name','INSERT')
             and has_column_privilege('authenticated','public.profiles','card_title','INSERT')
            then 'pass' else 'FAIL' end;
