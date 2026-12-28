-- LOCAL ONLY. Stand-in tables, roles and storage for the couple audio bucket.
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
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text,
  metadata jsonb default '{}'::jsonb
);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated;
insert into storage.buckets values ('stamp-photos', 'stamp-photos', false, 5242880, null);

create table couples (id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade, partner_id uuid references auth.users(id) on delete cascade);
create table profiles (user_id uuid primary key references auth.users(id) on delete cascade, display_name text not null, couple_id uuid references couples(id) on delete set null);

create table people (name text primary key, id uuid default gen_random_uuid());
insert into people (name) values ('a'), ('b'), ('c'), ('s');
create function who(p text) returns uuid language sql stable security definer set search_path = public as $$ select id from people where name = p $$;
insert into auth.users select id from people;
insert into couples (owner_id, partner_id) values (who('a'), who('b'));
insert into profiles select id, name, (select c.id from couples c where p.id in (c.owner_id, c.partner_id)) from people p;
