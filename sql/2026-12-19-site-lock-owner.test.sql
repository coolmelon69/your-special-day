-- Test for sql/2026-12-19-site-lock-owner.sql and
-- sql/2026-12-19-per-couple-wrapped-text.sql (read only; safe to run any time).
-- Every row should say pass. Against live (pair-owner rules from Dec 20),
-- every row is expected to fail except "reads stay open". The behaviour test
-- is sql/2026-12-27-site-owner-behaviour.test.sql.
--
-- Goal being checked: only the site owner (app_metadata site_role = owner)
-- changes whole-site settings; each couple's Wrapped text is its own row,
-- written only by that couple's setter.

-- Site owner ---------------------------------------------------------------
select 'is_site_owner() exists and reads app_metadata, not user_metadata' as check_name,
       case when exists (
              select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'is_site_owner'
                and p.prosrc like '%app_metadata%' and p.prosrc not like '%user_metadata%'
            )
            then 'pass' else 'FAIL' end as result
union all
select 'global_admin_settings: every write policy requires is_site_owner()',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
            )
            and not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
                and coalesce(qual, '') || coalesce(with_check, '') not like '%is_site_owner%'
            )
            then 'pass' else 'FAIL' end
union all
select 'global_admin_settings: no write policy still allows any pair owner',
       case when not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
                and coalesce(qual, '') || coalesce(with_check, '') like '%is_pair_owner%'
            )
            then 'pass' else 'FAIL' end
union all
select 'global_admin_settings: reads stay open',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'global_admin_settings'
                and cmd = 'SELECT' and coalesce(qual, 'true') = 'true'
            )
            then 'pass' else 'FAIL' end
union all
select 'set and clear site lock password check is_site_owner(), not is_pair_owner()',
       case when (
              select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public'
                and p.proname in ('set_site_lock_password', 'clear_site_lock_password')
                and p.prosrc like '%is_site_owner%' and p.prosrc not like '%is_pair_owner%'
            ) = 2
            then 'pass' else 'FAIL' end
union all
select 'wrapped_template_copy (global starting text): writes need is_site_owner()',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'wrapped_template_copy'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
            )
            and not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'wrapped_template_copy'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
                and coalesce(qual, '') || coalesce(with_check, '') not like '%is_site_owner%'
            )
            then 'pass' else 'FAIL' end
union all
select 'trainer_card_config: writes need is_site_owner()',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'trainer_card_config'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
            )
            and not exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'trainer_card_config'
                and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
                and coalesce(qual, '') || coalesce(with_check, '') not like '%is_site_owner%'
            )
            then 'pass' else 'FAIL' end
union all
select 'exactly one account holds the site owner role',
       case when (
              select count(*) from auth.users
              where raw_app_meta_data ->> 'site_role' = 'owner'
            ) = 1
            then 'pass' else 'FAIL' end
-- Per-couple Wrapped text ---------------------------------------------------
union all
select 'couple_wrapped_copy exists with row level security on',
       case when exists (
              select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relname = 'couple_wrapped_copy' and c.relrowsecurity
            )
            then 'pass' else 'FAIL' end
union all
select 'couple_wrapped_copy: writes need the couple owner (setter), not any partner',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'couple_wrapped_copy'
                and cmd = 'ALL' and qual like '%owner_id%' and with_check like '%owner_id%'
                and qual not like '%partner_id%' and with_check not like '%partner_id%'
            )
            then 'pass' else 'FAIL' end
union all
select 'couple_wrapped_copy: both partners can read',
       case when exists (
              select 1 from pg_policies
              where schemaname = 'public' and tablename = 'couple_wrapped_copy'
                and cmd = 'SELECT' and qual like '%owner_id%' and qual like '%partner_id%'
            )
            then 'pass' else 'FAIL' end
union all
select 'couple_wrapped_copy: row id must match its scope',
       case when exists (
              select 1 from pg_constraint
              where conname = 'couple_wrapped_copy_id_matches_scope'
            )
            then 'pass' else 'FAIL' end;
