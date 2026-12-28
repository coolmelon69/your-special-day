-- LOCAL ONLY. Never run this on Supabase. Loaded after the per-couple shop and
-- coin harnesses and migrations, it adds what a journey is built from: stops,
-- date plans and settings, with the columns, rules and grants read from the
-- live project on Dec 28 2026. record_drop is already here, word for word, from
-- sql/per-couple-coins/. People are the made-up ones from the shop.
create table custom_stamps (
  id text primary key, "time" text not null, title text not null, description text not null default '',
  sprite text not null default 'x', is_active boolean default false, is_past boolean default false,
  location jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
  user_id uuid not null references auth.users(id) on delete cascade, couple_id uuid references couples(id),
  hidden boolean not null default false
);
create table date_plans (
  row_id uuid primary key default gen_random_uuid(), id text not null,
  user_id uuid not null references auth.users(id) on delete cascade, couple_id uuid, name text not null default 'plan',
  plan_date date, stop_order text[] not null default '{}', disabled_defaults text[] not null default '{}',
  excluded_stops text[] not null default '{}', archived boolean not null default false,
  is_live boolean not null default false, copied_from text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table admin_settings (
  user_id uuid primary key references auth.users(id) on delete cascade, use_custom_stamps boolean, use_custom_coupons boolean,
  disabled_default_stamps text[], disabled_default_coupons integer[], last_modified timestamptz, updated_at timestamptz, couple_id uuid
);
create table global_admin_settings (id text primary key default 'global', disabled_default_stamps text[] default '{}');
insert into global_admin_settings default values;
grant all on custom_stamps, date_plans, admin_settings, global_admin_settings to anon, authenticated;
alter table custom_stamps enable row level security;
alter table date_plans enable row level security;
alter table admin_settings enable row level security;
create policy cs_own on custom_stamps for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy cs_couple on custom_stamps for all using (couple_id is not null and couple_id = current_couple_id())
  with check (couple_id is not null and couple_id = current_couple_id());
create policy dp_all on date_plans for all
  using (case when couple_id is null then user_id = auth.uid() else couple_id = current_couple_id() end)
  with check (case when couple_id is null then user_id = auth.uid() else couple_id = current_couple_id() end);
-- As live since the profile lock: nobody writes items or coins directly.
revoke all on profiles from anon, authenticated;
grant select on profiles to anon, authenticated;
