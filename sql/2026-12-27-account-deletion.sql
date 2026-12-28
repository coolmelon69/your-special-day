-- Account deletion, the database half. Run in the Supabase SQL editor. Safe to
-- run again. Run sql/diary-postcards/2026-12-27-diary-postcards.sql and
-- sql/per-couple-shop/2026-12-27-per-couple-shop.sql and
-- sql/per-couple-coins/2026-12-28-per-couple-coins.sql and
-- sql/per-couple-settings/2026-12-28-1-per-couple-settings.sql before it.
-- Tests: bash sql/2026-12-27-account-deletion.run-local.sh
--
-- delete_account_data(person, rule) removes one person in a single
-- transaction: all of it happens or none of it does. Only the server can call
-- it. The delete-account function removes the photo files first, because files
-- can't be deleted from SQL.
--
-- The rule says what happens to shared things the leaver added while linked:
--   'handover'  the partner keeps them, without the leaver's photos
--   'remove'    they go too; the partner keeps only what they added themselves
-- Either way the leaver's profile, diary, photos and sign-in are deleted.

begin;

-- A phone that is still signed in could otherwise save a photo record for an
-- account that no longer exists.
alter table public.checkpoint_photos
  drop constraint if exists checkpoint_photos_user_id_fkey;
alter table public.checkpoint_photos
  add constraint checkpoint_photos_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

-- A gift someone has opened is theirs to keep, even if the giver leaves.
alter table public.mystery_gifts alter column created_by drop not null;
alter table public.mystery_gifts drop constraint if exists mystery_gifts_created_by_fkey;
alter table public.mystery_gifts
  add constraint mystery_gifts_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

create or replace function public.delete_account_data(p_user uuid, p_shared text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_couple  couples%rowtype;
  v_partner uuid;
  v_table   text;
  -- Matches a link to one of the leaver's files, as a bare path or an old full address.
  v_file    text := '(^|/stamp-photos/)' || p_user || '/';
begin
  if p_shared is null or p_shared not in ('handover', 'remove') then
    raise exception 'unknown rule: %', p_shared;
  end if;
  perform 1 from auth.users where id = p_user for update;
  if not found then
    raise exception 'account not found';
  end if;

  -- Their photo files are gone, so nobody's rows may still point at them.
  update stamps_progress set image_url = null where image_url ~ v_file;
  update cafe_places set photo_url = null where photo_url ~ v_file;
  update mystery_gifts set print_hero = null where print_hero ~ v_file;
  update mystery_gifts set print_mark = null where print_mark ~ v_file;
  update diary_entries
     set photos = array(select x from unnest(photos) with ordinality u(x, i) where x !~ v_file order by i)
   where exists (select 1 from unnest(photos) x where x ~ v_file);

  -- Personal things. These never pass to the partner.
  delete from push_events where ref_id in (select id from diary_entries where user_id = p_user);
  delete from diary_entries where user_id = p_user;
  delete from checkpoint_photos where user_id = p_user;
  delete from mystery_gifts where created_by = p_user and claimed_by is null;
  update mystery_gifts set created_by = null, note = null where created_by = p_user;
  -- A gift the leaver opened goes back to unopened below, so its printed code
  -- must stop working or it could be opened twice.
  update mystery_gifts
     set code = upper(replace(gen_random_uuid()::text, '-', ''))
   where claimed_by = p_user;
  update site_lock set updated_by = null where updated_by = p_user;

  -- A person can be in one pair and still have an old unused invite, so loop.
  for v_couple in
    select * from couples where owner_id = p_user or partner_id = p_user for update
  loop
    v_partner := case when v_couple.owner_id = p_user then v_couple.partner_id else v_couple.owner_id end;

    if v_partner is not null then
      -- Some old cafe rows have a pair but no author.
      update cafe_categories set user_id = v_partner where couple_id = v_couple.id and user_id is null;
      update cafe_places set user_id = v_partner where couple_id = v_couple.id and user_id is null;

      -- A cafe list goes with its cafes, so a list holding any of the
      -- partner's cafes is always handed over.
      if p_shared = 'handover' then
        update cafe_places set user_id = v_partner
         where couple_id = v_couple.id and user_id = p_user;
      else
        delete from cafe_places where couple_id = v_couple.id and user_id = p_user;
      end if;
      -- The partner may have an old list of the same name from before linking.
      -- Move its cafes across so there is one list and nothing is lost.
      update cafe_places p set category_id = shared.id
        from cafe_categories shared, cafe_categories old
       where shared.couple_id = v_couple.id and shared.user_id = p_user
         and old.user_id = v_partner and old.couple_id is null and old.slug = shared.slug
         and p.category_id = old.id;
      delete from cafe_categories old using cafe_categories shared
       where shared.couple_id = v_couple.id and shared.user_id = p_user
         and old.user_id = v_partner and old.couple_id is null and old.slug = shared.slug;
      update cafe_categories c set user_id = v_partner
       where c.couple_id = v_couple.id and c.user_id = p_user
         and (p_shared = 'handover' or exists (select 1 from cafe_places p where p.category_id = c.id));

      if p_shared = 'handover' then
        -- The shared row is the one the partner sees today, so it wins over a
        -- hidden one of theirs from before linking.
        delete from stamps_progress o using stamps_progress s
         where o.user_id = v_partner and o.couple_id is null
           and s.user_id = p_user and s.couple_id = v_couple.id and s.stamp_key = o.stamp_key;
        delete from custom_coupons o using custom_coupons s
         where o.user_id = v_partner and o.couple_id is null
           and s.user_id = p_user and s.couple_id = v_couple.id and s.id = o.id;
        delete from date_plans o using date_plans s
         where o.user_id = v_partner and o.couple_id is null
           and s.user_id = p_user and s.couple_id = v_couple.id and s.id = o.id;
        delete from admin_settings o
         where o.user_id = v_partner and o.couple_id is null
           and exists (select 1 from admin_settings s where s.user_id = p_user and s.couple_id = v_couple.id);
        delete from coupon_achievements o
         where o.user_id = v_partner and o.couple_id is null
           and exists (select 1 from coupon_achievements s where s.user_id = p_user and s.couple_id = v_couple.id);

        foreach v_table in array array[
          'stamps_progress', 'custom_stamps', 'custom_coupons', 'custom_wrapped_slides',
          'date_plans', 'admin_settings', 'coupon_achievements'
        ] loop
          execute format('update %I set user_id = $1 where user_id = $2 and couple_id = $3', v_table)
            using v_partner, p_user, v_couple.id;
        end loop;
      end if;

      -- Diary cards made from a photo. The delete-account function has already
      -- copied the pictures into the partner's folder, so the paths follow.
      -- A user id is 36 characters long.
      if p_shared = 'handover' then
        update postcard_designs
           set created_by = v_partner,
               front_path = v_partner || substr(front_path, 37),
               back_path = v_partner || substr(back_path, 37)
         where created_by = p_user;
        insert into postcard_hidden (user_id, design)
          select v_partner, design from postcard_hidden where user_id = p_user
          on conflict do nothing;
      end if;

      -- The pair's Wrapped words are one row named after the pair, and it would
      -- go with the pair. Rename it to the partner's own row.
      if p_shared = 'remove' then
        delete from couple_wrapped_copy where couple_id = v_couple.id and user_id = p_user;
      end if;
      if exists (select 1 from couple_wrapped_copy where couple_id = v_couple.id) then
        delete from couple_wrapped_copy where id = 'user:' || v_partner;
        update couple_wrapped_copy
           set id = 'user:' || v_partner, user_id = v_partner, couple_id = null
         where couple_id = v_couple.id;
      end if;

      -- The pair's shop is filed under whoever made the pair. Someone who leaves
      -- hands it over. The partner may have an unused one of their own from an
      -- old invite: the items they made in it stay, its prices give way.
      if p_shared = 'remove' then
        delete from item_shop where owner_id = v_couple.owner_id and created_by = p_user;
      end if;
      if v_couple.owner_id = p_user then
        delete from item_shop where owner_id = v_partner and name is null;
        delete from shop_settings where owner_id = v_partner;
        update item_shop set owner_id = v_partner where owner_id = p_user;
        update shop_settings set owner_id = v_partner where owner_id = p_user;
        -- The coin amounts are filed the same way and go with it.
        delete from coin_rewards where owner_id = v_partner;
        update coin_rewards set owner_id = v_partner where owner_id = p_user;
        -- So are the ranks, the trainer card switch and what's hidden. Stop XP
        -- is filed under the stops' names, so it goes when the stops go.
        if p_shared = 'remove' then
          update couple_settings set trainer_config = trainer_config - 'stampXp' where owner_id = p_user;
        end if;
        delete from couple_settings where owner_id = v_partner;
        update couple_settings set owner_id = v_partner where owner_id = p_user;
      end if;

      -- Only one plan may be live. The pair's live plan is the one in use.
      if exists (select 1 from date_plans where couple_id = v_couple.id and user_id = v_partner and is_live) then
        update date_plans set is_live = false
         where user_id = v_partner and couple_id is null and is_live;
      end if;

      -- What's left is the partner's own journey now.
      foreach v_table in array array[
        'stamps_progress', 'checkpoint_photos', 'custom_stamps', 'custom_coupons',
        'custom_wrapped_slides', 'date_plans', 'admin_settings', 'coupon_achievements',
        'cafe_categories', 'cafe_places', 'diary_entries'
      ] loop
        execute format('update %I set couple_id = null where couple_id = $1 and user_id = $2', v_table)
          using v_couple.id, v_partner;
      end loop;
    end if;
  end loop;

  -- Everything still in the leaver's name. Most tables would follow the
  -- account by themselves; the cafe tables wouldn't, and rows that point at the
  -- pair have to go before the pair does.
  foreach v_table in array array[
    'cafe_places', 'cafe_categories', 'stamps_progress', 'custom_stamps',
    'custom_coupons', 'custom_wrapped_slides', 'date_plans', 'admin_settings',
    'coupon_achievements'
  ] loop
    execute format('delete from %I where user_id = $1', v_table) using p_user;
  end loop;

  delete from postcard_designs where created_by = p_user;
  delete from postcard_hidden where user_id = p_user;

  update profiles set couple_id = null
   where couple_id in (select id from couples where owner_id = p_user or partner_id = p_user);
  delete from couples where owner_id = p_user or partner_id = p_user;

  -- The profile, coins, notification sign-ups, AI count, sessions and sign-in
  -- details all follow this row.
  delete from auth.users where id = p_user;
end $function$;

revoke execute on function public.delete_account_data(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid, text) to service_role;

commit;

-- To undo (accounts already deleted can't come back):
--   drop function public.delete_account_data(uuid, text);
--   alter table public.checkpoint_photos drop constraint checkpoint_photos_user_id_fkey;
