-- Critical 4: stop a user editing the privileged columns of their own profile.
--
-- NOT RUN YET. Run on the special_day project only on your yes.
--
-- The hole: the profiles_write policy is ALL with USING/CHECK (auth.uid() =
-- user_id) and no column limit, and authenticated held table-wide INSERT and
-- UPDATE. So a signed-in user could PATCH their own row straight from the
-- browser console and change:
--   coins      -> give themselves unlimited coins
--   items      -> give themselves any shop/rare items
--   purchases  -> fake purchases
--   couple_id  -> repoint at another couple and reach that couple's data
--                 through the couple-scoped RLS (the worst part)
--   awards     -> hand themselves achievements
-- user_id is already safe: the RLS CHECK (auth.uid() = user_id) stops it being
-- set to anyone else, and the profile upsert writes it, so it stays grantable.
--
-- The real owners of those columns are all SECURITY DEFINER functions, so they
-- keep working after this: record_drop, buy_sku, buy_item, redeem_item,
-- grant_coins (coins/items/purchases); redeem_invite, adopt_owner_journey,
-- unlink_couple (couple_id).
--
-- The fix: drop the table-wide INSERT/UPDATE grants and re-grant only the
-- columns the app writes directly — createProfile / saveProfile (the card and
-- name fields) and the diary "seen" marker. Nothing else is user-writable.

revoke insert, update on public.profiles from anon, authenticated;

-- Columns createProfile / saveProfile set when creating or saving a row.
grant insert (user_id, display_name, birthday, trainer_name, avatar_id,
              team_id, photo_url, card_material, card_frame, card_title)
  on public.profiles to authenticated;

-- The same set, plus diary_seen_at (set when the user views the diary).
grant update (user_id, display_name, birthday, trainer_name, avatar_id,
              team_id, photo_url, card_material, card_frame, card_title,
              diary_seen_at)
  on public.profiles to authenticated;

-- coins, items, purchases, couple_id, awards and created_at are now writable
-- only by the SECURITY DEFINER functions above (and the service role).
