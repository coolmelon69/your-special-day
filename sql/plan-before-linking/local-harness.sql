-- LOCAL ONLY. Never run this on Supabase. Loaded after the shop, coin, drop and
-- stamp harnesses and migrations and live-pairing.sql, it adds the last tables
-- that linking touches, with the columns, keys and rules read from the live
-- project on Dec 28 2026. date_plans gets its real rules back from
-- sql/2026-12-19-date-plans.sql.
drop policy dp_all on date_plans;
create table cafe_categories (id uuid primary key default gen_random_uuid(), name text not null, slug text not null, user_id uuid, couple_id uuid references couples(id));
create unique index cafe_categories_user_slug on cafe_categories (user_id, slug);
create unique index cafe_categories_couple_slug on cafe_categories (couple_id, slug);
create table cafe_places (id uuid primary key default gen_random_uuid(), category_id uuid not null references cafe_categories(id) on delete cascade, name text not null, user_id uuid references auth.users(id), couple_id uuid references couples(id));
create table custom_wrapped_slides (id text primary key, user_id uuid not null, heading text not null, couple_id uuid references couples(id));
create table checkpoint_photos (user_id uuid not null, photo_id text not null, couple_id uuid references couples(id), primary key (user_id, photo_id));
create unique index checkpoint_photos_couple_unique on checkpoint_photos (couple_id, photo_id);
create table couple_wrapped_copy (
  id text primary key, user_id uuid not null references auth.users(id) on delete cascade,
  couple_id uuid references couples(id) on delete cascade, content jsonb not null default '{}', updated_at timestamptz not null default now(),
  constraint couple_wrapped_copy_id_matches_scope check (
    (couple_id is not null and id = 'couple:' || couple_id::text) or (couple_id is null and id = 'user:' || user_id::text))
);
grant all on cafe_categories, cafe_places, custom_wrapped_slides, checkpoint_photos to authenticated;
alter table custom_wrapped_slides enable row level security;
create policy custom_wrapped_slides_write on custom_wrapped_slides for all using (user_id = auth.uid()) with check (user_id = auth.uid());
