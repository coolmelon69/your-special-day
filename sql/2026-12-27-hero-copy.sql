-- The main page header ("Happy birthday, Mochi…"), editable in Admin → Home page.
--
-- Run on the special_day project on Dec 27 2026, on your yes, before the
-- app code went live.
--
-- Adds one empty column to the site-wide settings row. Empty means "use the
-- original words", so nothing on the page changes until the first save.
-- The existing rules on this table already fit and are not changed: anyone
-- can read it, only the pair owner can write it.

alter table public.global_admin_settings
  add column if not exists hero_copy jsonb;

alter table public.global_admin_settings
  drop constraint if exists global_admin_settings_hero_copy_shape;

alter table public.global_admin_settings
  add constraint global_admin_settings_hero_copy_shape
  check (
    hero_copy is null
    or (jsonb_typeof(hero_copy) = 'object' and length(hero_copy::text) <= 4000)
  );

-- Let the API see the new column straight away.
notify pgrst, 'reload schema';
