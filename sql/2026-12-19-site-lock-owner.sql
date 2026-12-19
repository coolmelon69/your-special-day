-- Critical issue #2, part 2: only the site owner switches the site lock and
-- trainer card (global_admin_settings). Plan: docs/per-couple-wrapped-text.md
--
-- NOT RUN. Run after sql/2026-12-19-per-couple-wrapped-text.sql (which drops
-- the old "Authenticated can update global settings" policy), in the Supabase
-- SQL editor (project special_day).
--
-- Who is the owner: the account whose auth app_metadata has
-- "site_role": "owner". app_metadata can be set only from the dashboard or
-- the service role, never by the user, so nobody can grant it to themselves.
-- The app reads the same claim (isSiteOwnerMetadata in src/utils/siteAccess.ts)
-- to decide whether admin shows the two switches.
--
-- Kept in its own file so the rule can change without touching the Wrapped
-- text migration.

begin;

-- 1. Give your account the role. Put your sign-in email in, then check the
--    result says UPDATE 1. Afterwards sign out of the app and back in once,
--    so your token carries the role.
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"site_role": "owner"}'::jsonb
where email = '<your sign-in email>';

-- 2. Only a token with that role may write the global settings row.
drop policy if exists global_admin_settings_owner_write on global_admin_settings;
create policy global_admin_settings_owner_write on global_admin_settings
  for all
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'site_role') = 'owner')
  with check ((auth.jwt() -> 'app_metadata' ->> 'site_role') = 'owner');

commit;

-- To hand the role to someone else later, or take it away:
-- update auth.users
-- set raw_app_meta_data = raw_app_meta_data - 'site_role'
-- where email = '<email>';
