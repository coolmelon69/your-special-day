-- LOCAL ONLY. Stand-in for the live tables, functions and roles this migration
-- touches, copied from the live project on 2026-12-27, with made-up people.
-- Never run this on Supabase.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth, public, storage to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
alter table storage.objects enable row level security;
grant all on storage.objects to anon, authenticated;
insert into storage.buckets values ('stamp-photos', 'stamp-photos', false, 5242880, null);

create table couples (id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade, partner_id uuid references auth.users(id) on delete cascade);
create table profiles (user_id uuid primary key references auth.users(id) on delete cascade, display_name text not null, couple_id uuid references couples(id) on delete set null);
alter table profiles enable row level security;
create policy profiles_select on profiles for select using (auth.uid() = user_id);

create function current_couple_id() returns uuid language sql stable security definer set search_path = public as $$ select couple_id from profiles where user_id = auth.uid() $$;
create function is_pair_owner() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from couples where owner_id = auth.uid()) $$;
create function is_site_owner() returns boolean language sql stable set search_path = public as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'site_role', '') = 'owner' $$;
create function can_manage_photo_folder(folder text) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (folder = auth.uid()::text or exists (
    select 1 from profiles mine join profiles theirs on theirs.couple_id = mine.couple_id
    where mine.user_id = auth.uid() and mine.couple_id is not null and theirs.user_id::text = folder)) $$;
revoke all on function can_manage_photo_folder(text) from public, anon;
create policy "stamp-photos select own or partner" on storage.objects for select to authenticated
  using (bucket_id = 'stamp-photos' and public.can_manage_photo_folder((storage.foldername(name))[1]));

create table diary_entries (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, couple_id uuid references couples(id) on delete set null, entry_date date not null default current_date, title text, body text not null, mood text, photos text[] not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
revoke all on diary_entries from anon, authenticated;
grant select, insert, update, delete on diary_entries to authenticated;
alter table diary_entries enable row level security;
create policy diary_entries_read on diary_entries for select to authenticated using ((couple_id is not null and couple_id = current_couple_id()) or (couple_id is null and user_id = auth.uid()));
create policy diary_entries_insert on diary_entries for insert to authenticated with check (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id()));
create policy diary_entries_update on diary_entries for update to authenticated using (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id())) with check (user_id = auth.uid() and (couple_id is null or couple_id = current_couple_id()));

create table people (name text primary key, id uuid default gen_random_uuid());
insert into people (name) values ('a'), ('b'), ('c'), ('d'), ('s'), ('o');
create function who(p text) returns uuid language sql stable security definer set search_path = public as $$ select id from people where name = p $$;
insert into auth.users select id from people;
insert into couples (owner_id, partner_id) values (who('a'), who('b')), (who('c'), who('d'));
insert into profiles select id, name, (select c.id from couples c where p.id in (c.owner_id, c.partner_id)) from people p;
insert into diary_entries (user_id, couple_id, body) select id, (select couple_id from profiles where user_id = p.id), 'Entry by ' || name from people p;
insert into storage.objects (bucket_id, name) values ('stamp-photos', who('a') || '/diary/1/0.jpg');
