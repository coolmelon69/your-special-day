-- Site owner switches for Wrapped, and for couples uploading their own song.
--
-- NOT RUN on the live project. Wait for Adam's approval.
-- Tests: bash sql/wrapped-site-switches/run-local.sh
--
-- Both start on, so nothing changes until a site owner turns one off.
-- Everyone can read them, like the rest of this one row. Writes stay with
-- is_site_owner() through the update policy that is already there.
-- Turning a switch off never deletes Wrapped copy or uploaded songs.

alter table public.global_admin_settings
  add column if not exists wrapped_enabled boolean not null default true;

alter table public.global_admin_settings
  add column if not exists wrapped_custom_audio_enabled boolean not null default true;

grant update (wrapped_enabled, wrapped_custom_audio_enabled) on public.global_admin_settings to authenticated;

notify pgrst, 'reload schema';
