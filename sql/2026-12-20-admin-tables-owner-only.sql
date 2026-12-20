-- Lock the site-wide admin/config tables to the pair owner.
--
-- NOT RUN YET. Run on the special_day project only on your yes.
--
-- These five tables each hold one site-wide configuration shared by everyone
-- (no per-couple column): trainer_card_config (1 row), wrapped_template_copy
-- (1 row), shop_settings (1 row), item_shop (the 36-item catalogue) and
-- coin_rewards (6 rewards). Their write policies today are too loose:
--
--   trainer_card_config / wrapped_template_copy : USING auth.uid() IS NOT NULL
--       -> any signed-in account can insert/update/delete the config.
--   item_shop / shop_settings / coin_rewards     : USING can_admin_shop()
--       -> can_admin_shop() is true for any account NOT in a couple, so the
--          16 unlinked accounts can rewrite the shop prices and rewards.
--
-- The fix: writes require is_pair_owner() (the account owns a couple). Reads
-- are left exactly as they are. Each table keeps the same set of write
-- commands it had, so the admin panel's capabilities don't change for the
-- owner.
--
-- Note: is_pair_owner() is true for any couple's owner. With one couple that
-- is just you. If the app grows to many couples, a single global shop/config
-- owned by "any couple owner" should become either a single site admin or a
-- per-couple shop (a larger redesign, flagged separately).

-- trainer_card_config: any signed-in user -> owner only
drop policy if exists "trainer_card_config_write" on public.trainer_card_config;
create policy "trainer_card_config_write" on public.trainer_card_config
  for all to authenticated
  using (public.is_pair_owner())
  with check (public.is_pair_owner());

-- wrapped_template_copy: any signed-in user -> owner only
drop policy if exists "wrapped_template_copy_write" on public.wrapped_template_copy;
create policy "wrapped_template_copy_write" on public.wrapped_template_copy
  for all to authenticated
  using (public.is_pair_owner())
  with check (public.is_pair_owner());

-- item_shop: can_admin_shop() (unlinked users too) -> owner only
drop policy if exists "item_shop_write" on public.item_shop;
create policy "item_shop_write" on public.item_shop
  for update to authenticated
  using (public.is_pair_owner())
  with check (public.is_pair_owner());

-- shop_settings: can_admin_shop() -> owner only
drop policy if exists "shop_settings_write" on public.shop_settings;
create policy "shop_settings_write" on public.shop_settings
  for update to authenticated
  using (public.is_pair_owner())
  with check (public.is_pair_owner());

-- coin_rewards: can_admin_shop() -> owner only
drop policy if exists "coin_rewards_write" on public.coin_rewards;
create policy "coin_rewards_write" on public.coin_rewards
  for update to authenticated
  using (public.is_pair_owner())
  with check (public.is_pair_owner());
