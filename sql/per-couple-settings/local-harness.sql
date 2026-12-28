-- LOCAL ONLY. Never run this on Supabase. Loaded after the per-couple shop's
-- harness (sql/per-couple-shop/local-harness.sql), it adds the whole-site
-- tables this change is about: columns, policies, grants and functions as read
-- from the live project on Dec 28 2026. The names and numbers are made up.
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
create function is_site_owner() returns boolean language sql stable set search_path to 'public' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'site_role', '') = 'owner';
$$;

create table global_admin_settings (
  id text primary key default 'global',
  disabled_default_stamps text[] default '{}',
  disabled_default_coupons integer[] default '{}',
  last_modified timestamptz default now(),
  updated_at timestamptz default now(),
  trainer_card_enabled boolean not null default true,
  site_lock_enabled boolean not null default true,
  hero_copy jsonb
);
create table trainer_card_config (id text primary key default 'global', content jsonb not null default '{}', updated_at timestamptz not null default now());
create table wrapped_template_copy (id text primary key default 'global', content jsonb not null default '{}', updated_at timestamptz not null default now());
grant all on global_admin_settings, trainer_card_config, wrapped_template_copy to anon, authenticated;
alter table global_admin_settings enable row level security;
alter table trainer_card_config enable row level security;
alter table wrapped_template_copy enable row level security;
create policy "Anyone can read global settings" on global_admin_settings for select using (true);
create policy "Site owner can insert global settings" on global_admin_settings for insert to authenticated with check (is_site_owner());
create policy "Site owner can update global settings" on global_admin_settings for update to authenticated using (is_site_owner()) with check (is_site_owner());
create policy "Site owner can delete global settings" on global_admin_settings for delete to authenticated using (is_site_owner());
create policy trainer_card_config_select on trainer_card_config for select using (true);
create policy trainer_card_config_write on trainer_card_config for all to authenticated using (is_site_owner()) with check (is_site_owner());
create policy wrapped_template_copy_select on wrapped_template_copy for select using (true);
create policy wrapped_template_copy_write on wrapped_template_copy for all to authenticated using (is_site_owner()) with check (is_site_owner());

create table postcard_designs (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  name text not null, shared boolean not null default false, retired_at timestamptz
);
alter table postcard_designs enable row level security;
grant select, insert on postcard_designs to authenticated;
grant update (name, retired_at) on postcard_designs to authenticated;
create policy postcard_designs_insert on postcard_designs for insert to authenticated
  with check (created_by = (select auth.uid()) and ((not shared) or is_site_owner()));
create policy postcard_designs_read on postcard_designs for select to authenticated using (shared or created_by = (select auth.uid()));
create policy postcard_designs_update on postcard_designs for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

-- What couple 1 uses today, saved for the whole site.
insert into global_admin_settings (site_lock_enabled, trainer_card_enabled, disabled_default_stamps, disabled_default_coupons)
  values (false, true, array['Feast Time', 'Melody Hour'], array[3, 2]);
insert into trainer_card_config (content) values
  ('{"tiers":[{"name":"Egg","minXp":0,"icon":"o","color":"muted"},{"name":"Dragon","minXp":70,"icon":"d","color":"rose"}],"weights":{"badge":5,"stamp":4,"visit":3,"rareItem":10},"stampXp":{"9:00 AM-Pier":2}}');
insert into wrapped_template_copy (content) values ('{"slides":[]}');
