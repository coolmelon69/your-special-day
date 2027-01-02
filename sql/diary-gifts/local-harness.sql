-- LOCAL ONLY. Never run this on Supabase. Loaded after the account deletion
-- harness and sql/2026-12-27-account-deletion.sql, it adds what gifts touch on
-- top: who may read a diary page, whose coin amounts apply, and linking. The
-- people are the made-up ones from that harness: a + b are linked and a made the
-- pair, c + d are another pair, s is on their own.
create function public.current_couple_id() returns uuid language sql stable security definer set search_path = public as
  $$ select couple_id from profiles where user_id = auth.uid() $$;
create function public.my_shop_owner() returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select c.owner_id from profiles p join couples c on c.id = p.couple_id where p.user_id = auth.uid()),
    (select owner_id from shop_settings where owner_id = auth.uid()));
$$;
create function public.couple_shared_tables() returns text[] language sql immutable as $$
  select array['stamps_progress', 'checkpoint_photos', 'custom_stamps', 'custom_coupons', 'custom_wrapped_slides',
               'admin_settings', 'coupon_achievements', 'cafe_categories', 'cafe_places']
$$;
-- The real one also unlinks profiles that point at it; adopt_owner_journey is replaced by the next file.
create function public.adopt_owner_journey(p_couple_id uuid, p_owner uuid, p_partner uuid) returns void language plpgsql as $$ begin end $$;
create function public.unlink_couple() returns boolean language plpgsql as $$ begin return false; end $$;

alter table diary_entries enable row level security;
revoke all on diary_entries, profiles, coin_rewards from anon, authenticated;
grant select, insert, update, delete on diary_entries to authenticated;
create policy diary_entries_read on diary_entries for select to authenticated using ((couple_id is not null and couple_id = current_couple_id()) or (couple_id is null and user_id = auth.uid()));
create policy diary_entries_insert on diary_entries for insert to authenticated with check (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id()));
create policy diary_entries_update on diary_entries for update to authenticated using (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id())) with check (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id()));
create policy diary_entries_delete on diary_entries for delete to authenticated using (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id()));
alter table diary_entries add constraint diary_entries_body_check check (char_length(btrim(body)) between 1 and 4000);

-- As sql/2026-12-20-lock-profile-columns.sql leaves it: nobody writes their own coins.
alter table profiles enable row level security;
create policy profiles_select on profiles for select to authenticated using (auth.uid() = user_id);
create policy profiles_write on profiles for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select on profiles to authenticated;
grant update (display_name, trainer_name, diary_seen_at) on profiles to authenticated;
alter table profiles add constraint profiles_coins_check check (coins >= 0);
alter table coin_rewards add constraint coin_rewards_amount_check check (amount between 0 and 100);
