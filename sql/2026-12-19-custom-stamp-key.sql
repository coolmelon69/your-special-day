-- Renamed stops keep their stamp, photos and coins (critical #12).
--
-- Run once in the Supabase SQL editor. Nothing here changes existing rows:
-- the new column starts empty, and an empty stamp_key means "use the stop's
-- time and title", which is the key every stop has today.
--
-- When an admin first renames or retimes a custom stop, the app saves the key
-- it had before into stamp_key and keeps using it for that stop's progress,
-- photos, XP and coin rewards. Until this runs, the admin panel refuses to
-- change a stop's time or title (other edits still work), so nothing is lost.

alter table public.custom_stamps
  add column if not exists stamp_key text;
