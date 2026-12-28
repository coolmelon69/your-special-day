-- LOCAL ONLY. Stand-in for the Supabase pieces that account deletion touches,
-- with the same tables, keys and unique indexes as the real project, filled
-- with made-up people. Used by sql/2026-12-27-account-deletion.run-local.sh.
-- Never run this on Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, ip inet, user_agent text);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, identity_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
-- Supabase hands new public functions to these roles by default, so the
-- migration has to take that away again. Same here.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table public.couples (id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade, partner_id uuid references auth.users(id) on delete cascade, invite_code text not null unique, code_expires_at timestamptz not null, created_at timestamptz not null default now(), linked_at timestamptz);
create unique index couples_owner_unique on couples (owner_id);
create unique index couples_partner_unique on couples (partner_id) where partner_id is not null;

create table public.profiles (user_id uuid primary key references auth.users(id) on delete cascade, display_name text not null, birthday date not null, trainer_name text not null, avatar_id text not null, created_at timestamptz not null default now(), team_id text, photo_url text, items jsonb not null default '[]', coins integer not null default 0, purchases jsonb not null default '[]', card_material text, card_frame text, card_title text, couple_id uuid references couples(id), awards jsonb not null default '[]', diary_seen_at timestamptz);

create table public.admin_settings (user_id uuid primary key references auth.users(id) on delete cascade, use_custom_stamps boolean default false, use_custom_coupons boolean default false, disabled_default_stamps text[] default '{}', disabled_default_coupons integer[] default '{}', last_modified timestamptz default now(), updated_at timestamptz default now(), couple_id uuid references couples(id));
create unique index admin_settings_couple_unique on admin_settings (couple_id);
create table public.ai_usage (user_id uuid not null references auth.users(id) on delete cascade, day date not null, count integer not null default 0, updated_at timestamptz not null default now(), primary key (user_id, day));
create table public.cafe_categories (id uuid primary key default gen_random_uuid(), name text not null, slug text not null, icon text, sort_order integer not null default 0, created_at timestamptz not null default now(), user_id uuid references auth.users(id), couple_id uuid references couples(id));
create unique index cafe_categories_couple_slug on cafe_categories (couple_id, slug);
create unique index cafe_categories_user_slug on cafe_categories (user_id, slug);
create table public.cafe_places (id uuid primary key default gen_random_uuid(), category_id uuid not null references cafe_categories(id) on delete cascade, name text not null, status text not null default 'wishlist', area text, price_band smallint, visited_on date, note text, photo_url text, would_return boolean, rating_him numeric(2,1), rating_her numeric(2,1), gmaps_place_id text, gmaps_url text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), user_id uuid references auth.users(id), couple_id uuid references couples(id));
create table public.checkpoint_photos (user_id uuid not null, photo_id text not null, checkpoint_id text not null, storage_url text not null, caption text, filter text, frame text, stickers jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), couple_id uuid references couples(id), primary key (user_id, photo_id));
create unique index checkpoint_photos_couple_unique on checkpoint_photos (couple_id, photo_id);
create table public.coin_grants (id bigint generated always as identity primary key, granted_by uuid not null references auth.users(id) on delete cascade, target_id uuid not null references auth.users(id) on delete cascade, amount integer not null, note text, created_at timestamptz not null default now());
create table public.coupon_achievements (id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade, redeemed_coupon_ids jsonb not null default '[]', achievements_unlocked jsonb not null default '[]', achievement_timestamps jsonb not null default '{}', updated_at timestamptz not null default now(), couple_id uuid references couples(id));
create unique index coupon_achievements_couple_unique on coupon_achievements (couple_id);
create table public.custom_coupons (id text not null, user_id uuid not null references auth.users(id) on delete cascade, title text not null, description text not null, emoji text not null, color text not null, required_stamps integer not null default 1, category text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), couple_id uuid references couples(id), hidden boolean not null default false, price_coins integer not null default 0, primary key (user_id, id));
create unique index custom_coupons_couple_unique on custom_coupons (couple_id, id);
create table public.custom_stamps (id text primary key, "time" text not null, title text not null, description text not null, sprite text not null, is_active boolean default false, is_past boolean default false, location jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), user_id uuid not null references auth.users(id) on delete cascade, couple_id uuid references couples(id), hidden boolean not null default false, unique (user_id, id));
create unique index custom_stamps_couple_unique on custom_stamps (couple_id, id);
create table public.custom_wrapped_slides (id text primary key, user_id uuid not null references auth.users(id) on delete cascade, eyebrow text not null, icon text, heading text not null, emphasis text, body text not null, sort_order integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), couple_id uuid references couples(id));
create table public.date_plans (row_id uuid primary key default gen_random_uuid(), id text not null, user_id uuid not null references auth.users(id) on delete cascade, couple_id uuid, name text not null, plan_date date, stop_order text[] not null default '{}', disabled_defaults text[] not null default '{}', excluded_stops text[] not null default '{}', archived boolean not null default false, is_live boolean not null default false, copied_from text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index date_plans_user_id_id_key on date_plans (user_id, id);
create unique index date_plans_couple_id_id_key on date_plans (couple_id, id);
create table public.diary_entries (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, couple_id uuid references couples(id), entry_date date not null default current_date, title text, body text not null, mood text, photos text[] not null default '{}', design text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- Same tables as sql/diary-postcards/2026-12-27-diary-postcards.sql.
create table public.postcard_designs (id uuid primary key default gen_random_uuid(), created_by uuid not null references auth.users(id) on delete cascade, name text not null, shared boolean not null default false, width integer not null, height integer not null, front_path text, back_path text, layout jsonb not null default '{}', created_at timestamptz not null default now(), retired_at timestamptz, check (front_path is not null or back_path is not null), check ((front_path is null or split_part(front_path, '/', 1) = created_by::text) and (back_path is null or split_part(back_path, '/', 1) = created_by::text)));
create table public.postcard_hidden (user_id uuid not null references auth.users(id) on delete cascade, design text not null, created_at timestamptz not null default now(), primary key (user_id, design));
create table public.diary_reactions (entry_id uuid not null references diary_entries(id) on delete cascade, user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, emoji text not null, created_at timestamptz not null default now(), primary key (entry_id, user_id));
create table public.mystery_gifts (id uuid primary key default gen_random_uuid(), code text not null unique, payload jsonb not null, note text, created_by uuid not null constraint mystery_gifts_created_by_fkey references auth.users(id) on delete cascade, created_at timestamptz not null default now(), claimed_by uuid references auth.users(id) on delete set null, claimed_at timestamptz, print_hero text, print_mark text);
create table public.push_events (kind text not null, ref_id uuid not null, created_at timestamptz not null default now(), primary key (kind, ref_id));
create table public.push_subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, endpoint text not null, p256dh text not null, auth text not null, user_agent text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (user_id, endpoint));
create table public.site_lock (id text primary key default 'global', password_hash text, updated_at timestamptz not null default now(), updated_by uuid);
create table public.stamps_progress (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, stamp_key text not null, is_active boolean not null default false, is_past boolean not null default false, updated_at timestamptz not null default now(), checked_at timestamptz, image_url text, couple_id uuid references couples(id), unique (user_id, stamp_key));
create unique index stamps_progress_couple_unique on stamps_progress (couple_id, stamp_key);

create table public.couple_wrapped_copy (id text primary key, user_id uuid not null references auth.users(id) on delete cascade, couple_id uuid references couples(id) on delete cascade, content jsonb not null default '{}', updated_at timestamptz not null default now(),
  constraint couple_wrapped_copy_id_matches_scope check ((couple_id is not null and id = 'couple:' || couple_id::text) or (couple_id is null and id = 'user:' || user_id::text)));
create table public.places_usage (user_id uuid not null references auth.users(id) on delete cascade, day date not null, units integer not null default 0, primary key (user_id, day));

-- The per-couple shop, as sql/per-couple-shop/ leaves it (columns that matter here).
create table public.item_shop (owner_id uuid references auth.users(id) on delete cascade, slug text not null, price integer not null, name text, action text, created_by uuid references auth.users(id) on delete set null, edited_by uuid references auth.users(id) on delete set null, unique nulls not distinct (owner_id, slug));
create table public.shop_settings (id text not null default 'shop', open boolean not null default true, owner_id uuid references auth.users(id) on delete cascade, unique nulls not distinct (owner_id));

-- ---------- made-up people ----------
-- a + b: linked, a is the owner. c + d: another linked pair. s: on their own.
-- p: made an invite nobody used, then joined q's pair instead.
create function public.tu(p text) returns uuid language sql immutable as $$
  select (repeat(p, 8) || '-0000-4000-8000-' || repeat(p, 12))::uuid
$$;
-- 's','p','q' aren't hex, so they borrow digits.
create view public.people as
  select * from (values ('a', tu('a')), ('b', tu('b')), ('c', tu('c')), ('d', tu('d')), ('s', tu('5')), ('p', tu('7')), ('q', tu('9'))) v(name, id);
create function public.who(p text) returns uuid language sql stable as $$ select id from public.people where name = p $$;

insert into auth.users select id, name || '@example.test' from people;
insert into auth.sessions (user_id, ip, user_agent) select id, '192.0.2.1', 'test' from people;
insert into auth.identities (user_id, identity_data) select id, jsonb_build_object('email', name || '@example.test') from people;

insert into couples (id, owner_id, partner_id, invite_code, code_expires_at, linked_at) values
  (tu('1'), who('a'), who('b'), 'AAAAAA', now(), now()),
  (tu('2'), who('c'), who('d'), 'CCCCCC', now(), now()),
  (tu('3'), who('p'), null,     'PPPPPP', now(), null),
  (tu('4'), who('q'), who('p'), 'QQQQQQ', now(), now());

create function public.pair_of(p uuid) returns uuid language sql stable as $$
  select id from couples where (owner_id = p or partner_id = p) and partner_id is not null
$$;

insert into profiles (user_id, display_name, birthday, trainer_name, avatar_id, photo_url, couple_id, coins)
  select id, name, '2000-01-01', name, 'x', id || '/trainer/card.jpg', pair_of(id), 10 from people;

-- One of everything for everybody. Unique per couple, as the app keeps it.
insert into stamps_progress (user_id, stamp_key, is_past, checked_at, image_url, couple_id)
  select id, 'stop-' || name, true, '2026-01-01', id || '/stop/1.jpg', pair_of(id) from people;
insert into checkpoint_photos (user_id, photo_id, checkpoint_id, storage_url, caption, couple_id)
  select id, 'photo-' || name, 'stop-' || name, id || '/stop/1.jpg', 'caption by ' || name, pair_of(id) from people;
insert into custom_stamps (id, "time", title, description, sprite, user_id, couple_id)
  select 'cs-' || name, '9:00 AM', 'Stop by ' || name, 'd', 's', id, pair_of(id) from people;
insert into custom_coupons (id, user_id, title, description, emoji, color, couple_id)
  select 'cc-' || name, id, 'Coupon by ' || name, 'd', 'e', 'c', pair_of(id) from people;
insert into custom_wrapped_slides (id, user_id, eyebrow, heading, body, couple_id)
  select 'ws-' || name, id, 'e', 'h', 'Slide by ' || name, pair_of(id) from people;
insert into date_plans (id, user_id, couple_id, name, is_live)
  select 'plan-' || name, id, pair_of(id), 'Plan by ' || name, name in ('a', 'c', 's', 'q') from people;
insert into cafe_categories (id, name, slug, user_id, couple_id)
  select ('00000000-0000-4000-8000-' || right(id::text, 12))::uuid, 'List by ' || name, 'list-' || name, id, pair_of(id) from people;
insert into cafe_places (category_id, name, note, photo_url, rating_him, user_id, couple_id)
  select ('00000000-0000-4000-8000-' || right(id::text, 12))::uuid, 'Cafe by ' || name, 'note by ' || name, id || '/cafe/1.jpg', 4.5, id, pair_of(id) from people;
insert into diary_entries (id, user_id, couple_id, body, photos)
  select ('11111111-0000-4000-8000-' || right(id::text, 12))::uuid, id, pair_of(id), 'Entry by ' || name, array[id || '/diary/x/0.jpg'] from people;
-- A card each. a's has both sides, everyone else's just the writing side.
insert into postcard_designs (id, created_by, name, width, height, front_path, back_path)
  select ('33333333-0000-4000-8000-' || right(id::text, 12))::uuid, id, 'Card by ' || name, 900, 600, case when name = 'a' then id || '/k/front.jpg' end, id || '/k/back.jpg' from people;
-- b and a each sent an entry in the other's card.
update diary_entries set design = '33333333-0000-4000-8000-aaaaaaaaaaaa' where user_id = who('b');
update diary_entries set design = '33333333-0000-4000-8000-bbbbbbbbbbbb' where user_id = who('a');
-- a switched two built-in cards off, one of which b had switched off too.
insert into postcard_hidden (user_id, design) values (who('a'), 'seaside'), (who('a'), 'airmail'), (who('b'), 'airmail'), (who('c'), 'seaside');
insert into push_events (kind, ref_id) select 'diary_entry', id from diary_entries;
insert into push_subscriptions (user_id, endpoint, p256dh, auth) select id, 'https://push.example/' || name, 'k', 'a' from people;
insert into ai_usage (user_id, day, count) select id, '2026-01-01', 3 from people;
insert into places_usage (user_id, day, units) select id, '2026-01-01', 2 from people;
-- The pair's Wrapped words are one row, saved by whoever made the pair.
insert into couple_wrapped_copy (id, user_id, couple_id, content)
  select coalesce('couple:' || pair_of(id), 'user:' || id), id, pair_of(id), jsonb_build_object('words', 'Wrapped by ' || name) from people where name in ('a', 'c', 's', 'q');
-- b's own words from before linking, hidden while linked.
insert into couple_wrapped_copy (id, user_id, content) values ('user:' || who('b'), who('b'), '{"words":"b before linking"}');
-- Only one of a pair ever holds these two: the row is the couple's.
insert into admin_settings (user_id, use_custom_stamps, couple_id) select id, true, pair_of(id) from people where name in ('a', 'c', 's', 'q');
insert into coupon_achievements (user_id, redeemed_coupon_ids, couple_id) select id, '[1,2]', pair_of(id) from people where name in ('a', 'c', 's', 'q');

-- Things of b's that point at a's photos, and the other way round. Links come
-- in two shapes: a bare path, and the old full public address.
update stamps_progress set image_url = 'https://x.supabase.co/storage/v1/object/public/stamp-photos/' || who('a') || '/stop/9.jpg?v=1' where user_id = who('b');
insert into cafe_places (category_id, name, photo_url, user_id, couple_id)
  values ('00000000-0000-4000-8000-aaaaaaaaaaaa', 'Cafe by b in a''s list', who('a') || '/cafe/2.jpg', who('b'), tu('1')),
         ('00000000-0000-4000-8000-aaaaaaaaaaaa', 'Cafe by b with own photo', who('b') || '/cafe/3.jpg', who('b'), tu('1')),
         ('00000000-0000-4000-8000-aaaaaaaaaaaa', 'Cafe by a with b''s photo', who('b') || '/cafe/4.jpg', who('a'), tu('1'));
-- Old cafe rows can have no author, only a pair.
insert into cafe_places (category_id, name, user_id, couple_id) values ('00000000-0000-4000-8000-aaaaaaaaaaaa', 'Old cafe with no author', null, tu('1'));
update diary_entries set photos = array[who('b') || '/diary/x/0.jpg', who('a') || '/diary/x/1.jpg'] where user_id = who('b');
insert into diary_reactions (entry_id, user_id, emoji) values
  ('11111111-0000-4000-8000-bbbbbbbbbbbb', who('a'), 'heart'),
  ('11111111-0000-4000-8000-aaaaaaaaaaaa', who('b'), 'wow'),
  ('11111111-0000-4000-8000-cccccccccccc', who('d'), 'fire');

-- b's leftovers from before linking: hidden while linked, but still b's.
insert into cafe_categories (id, name, slug, user_id) values ('22222222-0000-4000-8000-bbbbbbbbbbbb', 'b''s old list', 'list-a', who('b'));
insert into cafe_places (category_id, name, user_id) values ('22222222-0000-4000-8000-bbbbbbbbbbbb', 'b''s old cafe', who('b'));
insert into date_plans (id, user_id, name, is_live) values ('plan-b-old', who('b'), 'b''s old plan', true);

insert into mystery_gifts (code, payload, note, created_by, claimed_by, claimed_at, print_hero) values
  ('GIFTABCLAIMED001', '{"title":"from a, opened by b"}', 'private note by a', who('a'), who('b'), now(), who('a') || '/gift-print/1-hero.jpg'),
  ('GIFTAUNOPENED001', '{"title":"from a, unopened"}', null, who('a'), null, null, null),
  ('GIFTBACLAIMED001', '{"title":"from b, opened by a"}', null, who('b'), who('a'), now(), null),
  ('GIFTCDCLAIMED001', '{"title":"from c, opened by d"}', 'c note', who('c'), who('d'), now(), null);
insert into coin_grants (granted_by, target_id, amount) values (who('a'), who('b'), 5), (who('c'), who('d'), 5);
insert into site_lock (id, updated_by) values ('global', who('a'));

-- The shop is filed under whoever made the pair. b also has an old one, from an
-- invite nobody used before linking with a.
insert into item_shop (owner_id, slug, price) values (null, 'potion', 6), (who('a'), 'potion', 7), (who('b'), 'potion', 99), (who('c'), 'potion', 8), (who('s'), 'potion', 5);
insert into item_shop (owner_id, slug, price, name, action, created_by, edited_by) values
  (who('a'), 'custom-a', 5, 'Made by a', 'x', who('a'), who('b')),
  (who('a'), 'custom-b', 5, 'Made by b', 'x', who('b'), who('a'));
insert into shop_settings (owner_id) values (null), (who('a')), (who('b')), (who('c')), (who('s'));
-- Coin amounts are filed the same way, as sql/per-couple-coins/ leaves them.
create table public.coin_rewards (owner_id uuid references auth.users(id) on delete cascade, key text not null, amount integer not null default 0, updated_at timestamptz not null default now(), unique nulls not distinct (owner_id, key));
insert into coin_rewards (owner_id, key, amount) values (null, 'level', 10), (who('a'), 'level', 17), (who('b'), 'level', 99), (who('c'), 'level', 18), (who('s'), 'level', 15);
-- Ranks and the like, filed the same way, as sql/per-couple-settings/ leaves them.
create table public.couple_settings (owner_id uuid primary key references auth.users(id) on delete cascade, trainer_config jsonb, trainer_card_enabled boolean, disabled_default_stamps text[], disabled_default_coupons integer[], updated_at timestamptz not null default now());
insert into couple_settings (owner_id, trainer_config, disabled_default_coupons) select id, jsonb_build_object('tiers', 'ranks by ' || name, 'stampXp', jsonb_build_object('9:00 AM-Place of ' || name, 2)), '{3}' from people where name in ('a', 'b', 'c', 's');
