-- A site owner's switch for the crystal ball on the home page.
--
-- NOT RUN YET. Run it before the new site goes live: today's site ignores the
-- new column, and the new site can't save the switch without it.
--
-- It starts on, so nothing changes until a site owner turns it off. Everyone
-- can read it, like the rest of this one row, because the home page has to know
-- before anyone signs in.
--
-- Run it in one transaction. Tests: bash sql/crystal-ball-switch/run-local.sh

alter table public.global_admin_settings
  add column crystal_ball_enabled boolean not null default true;

-- Still only for is_site_owner(), by the update policy that is already there.
grant update (crystal_ball_enabled) on public.global_admin_settings to authenticated;

notify pgrst, 'reload schema';
