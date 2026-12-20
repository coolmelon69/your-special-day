-- Test for sql/2026-12-20-admin-tables-owner-only.sql (read only; safe to run any time).
-- Every row should say pass. Before the fix, the first two rows fail.
--
-- Goal being checked: across the five site-wide admin/config tables, every
-- write policy requires is_pair_owner(), and none still lets a non-owner
-- write (no can_admin_shop(), no bare "auth.uid() IS NOT NULL", no true).

with w as (
  select tablename, policyname, cmd,
         coalesce(qual,'') || ' ' || coalesce(with_check,'') as expr
  from pg_policies
  where schemaname = 'public'
    and tablename in ('trainer_card_config','wrapped_template_copy',
                      'item_shop','shop_settings','coin_rewards')
    and cmd in ('ALL','INSERT','UPDATE','DELETE')
)
select 'no write policy allows a non-owner' as check_name,
       case when not exists (
              select 1 from w
              where expr not like '%is_pair_owner%'
            ) then 'pass' else 'FAIL' end as result
union all
select 'no write policy still uses can_admin_shop() or a bare signed-in check',
       case when not exists (
              select 1 from w
              where expr like '%can_admin_shop%'
                 or expr like '%auth.uid() IS NOT NULL%'
            ) then 'pass' else 'FAIL' end
union all
select 'every one of the five tables has at least one owner-gated write policy',
       case when (
              select count(distinct tablename) from w where expr like '%is_pair_owner%'
            ) = 5 then 'pass' else 'FAIL' end;
