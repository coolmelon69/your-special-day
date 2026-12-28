-- Stamps and spent coupons are changed by the server, not written by the
-- browser. Step 2 of 2.
--
-- LIVE since Dec 28 2026 (migration close_direct_stamp_writes). Only after step 1 is in and the site that uses it is live: from
-- here on, a page left open from before can't save a stamp until it is reloaded.
--
-- Everyone still reads their own stamps and coupons, and their couple's.
-- Changes go through the functions in step 1.
--
-- Run it in one transaction. Tests: bash sql/server-stamps/run-local.sh
drop policy "stamps_progress_couple_write" on public.stamps_progress;
drop policy "Users can insert their own stamps" on public.stamps_progress;
drop policy "Users can update their own stamps" on public.stamps_progress;
drop policy "Users can delete their own stamps" on public.stamps_progress;
drop policy "coupon_achievements_couple_write" on public.coupon_achievements;
drop policy "Users can insert their own coupon achievements" on public.coupon_achievements;
drop policy "Users can update their own coupon achievements" on public.coupon_achievements;
drop policy "Users can delete their own coupon achievements" on public.coupon_achievements;
revoke insert, update, delete, truncate, references, trigger on public.stamps_progress, public.coupon_achievements from public, anon, authenticated;

notify pgrst, 'reload schema';
