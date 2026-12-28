-- A site owner controls the site lock, and nothing else. Step 2 of 2.
--
-- Run on special_day on 2026-12-28 (migration site_owner_lock_only), once the
-- new site was live: the site before it saved the lock together with the other
-- settings in the same row, which this refuses.
--
-- Run it in one transaction. Tests: bash sql/per-couple-settings/run-local.sh

-- The one whole-site row. Everyone reads it, because the site has to know
-- about the lock before anyone signs in. Its hidden stops and coupons stay as
-- they are, as the starting lists for a couple that hasn't chosen its own.
drop policy if exists "Site owner can insert global settings" on public.global_admin_settings;
drop policy if exists "Site owner can delete global settings" on public.global_admin_settings;
revoke all on public.global_admin_settings from anon, authenticated;
grant select on public.global_admin_settings to anon, authenticated;
-- Still only for is_site_owner(), by the update policy that is already there.
grant update (site_lock_enabled, last_modified, updated_at) on public.global_admin_settings to authenticated;

-- The old shared ranks. Each couple has its own now. Kept as a copy, but no
-- longer readable from the site: stop XP is filed under the stops' names.
drop policy if exists trainer_card_config_write on public.trainer_card_config;
drop policy if exists trainer_card_config_select on public.trainer_card_config;
revoke all on public.trainer_card_config from anon, authenticated;

-- The starting Wrapped words, which nothing in the site changes.
drop policy if exists wrapped_template_copy_write on public.wrapped_template_copy;
revoke all on public.wrapped_template_copy from anon, authenticated;
grant select on public.wrapped_template_copy to anon, authenticated;

-- Diary cards made from a photo are for the couple that made them. A site
-- owner could offer one to every couple; nobody has.
drop policy if exists postcard_designs_insert on public.postcard_designs;
create policy postcard_designs_insert on public.postcard_designs for insert to authenticated
  with check (created_by = (select auth.uid()) and not shared);

notify pgrst, 'reload schema';
