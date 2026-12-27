-- Lock writes to global_admin_settings to the pair owner.
--
-- NOT RUN YET. Run on the special_day project only on your yes.
--
-- The problem: the only write policy on this site-wide settings row is
--   "Authenticated can update global settings"  cmd = ALL  using = true
-- so any signed-in user (today that's 16 of 17 accounts that aren't the
-- owner) can flip site_lock_enabled, disable the default stamps/coupons for
-- everyone, or delete the row. Reads stay open on purpose: the site needs to
-- read site_lock_enabled before anyone signs in.
--
-- The fix: drop that policy and allow writes only when is_pair_owner() is
-- true (the user owns a couple). Reads stay public.
--
-- Scope note: is_pair_owner() is true for ANY couple's owner. Today there is
-- one couple, so this is exactly you. If the app grows to many couples, this
-- single global row should move to one site-admin owner (part of the
-- admin-access redesign, item 3), because one couple's owner should not set
-- site-wide flags for everyone.

drop policy if exists "Authenticated can update global settings" on public.global_admin_settings;

-- Reads stay open (policy "Anyone can read global settings" is unchanged).

create policy "Pair owner can insert global settings"
  on public.global_admin_settings
  for insert to authenticated
  with check (public.is_pair_owner());

create policy "Pair owner can update global settings"
  on public.global_admin_settings
  for update to authenticated
  using (public.is_pair_owner())
  with check (public.is_pair_owner());

create policy "Pair owner can delete global settings"
  on public.global_admin_settings
  for delete to authenticated
  using (public.is_pair_owner());
