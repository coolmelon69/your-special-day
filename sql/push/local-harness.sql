-- LOCAL ONLY. A tiny stand-in for the Supabase pieces the push migration
-- touches, so the migration and its tests run on a throwaway Postgres.
-- Never run this on Supabase: it creates its own auth schema and tables.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create table public.couples (id uuid primary key, owner_id uuid, partner_id uuid);
create table public.profiles (user_id uuid primary key, couple_id uuid, display_name text);
create function public.current_couple_id() returns uuid language sql stable security definer as $$
  select couple_id from public.profiles where user_id = auth.uid()
$$;
grant execute on function public.current_couple_id() to authenticated;

insert into auth.users values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002'),
  ('cccccccc-0000-0000-0000-000000000003');
insert into public.couples values
  ('c0c0c0c0-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.profiles values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-000000000001', 'A'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'c0c0c0c0-0000-0000-0000-000000000001', 'B'),
  ('cccccccc-0000-0000-0000-000000000003', null, 'C');
