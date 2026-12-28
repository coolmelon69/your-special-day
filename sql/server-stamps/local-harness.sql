-- LOCAL ONLY. Never run this on Supabase. Loaded after the shop, coin and drop
-- harnesses and migrations, it adds stamps, coupons and settings with the
-- columns, indexes, rules and grants read from the live project on Dec 28 2026.
-- People are the made-up ones from the shop: a set up couple 1 and b is their
-- partner, e has made an invite nobody used, f has no partner.
create table stamps_progress (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  stamp_key text not null, is_active boolean not null default false, is_past boolean not null default false,
  updated_at timestamptz not null default now(), checked_at timestamptz, image_url text, couple_id uuid references couples(id),
  unique (user_id, stamp_key)
);
create unique index stamps_progress_couple_unique on stamps_progress (couple_id, stamp_key);
create table coupon_achievements (
  id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
  redeemed_coupon_ids jsonb not null default '[]', achievements_unlocked jsonb not null default '[]',
  achievement_timestamps jsonb not null default '{}', updated_at timestamptz not null default now(), couple_id uuid references couples(id)
);
create unique index coupon_achievements_couple_unique on coupon_achievements (couple_id);
create table custom_coupons (
  id text not null, user_id uuid not null references auth.users(id) on delete cascade, title text not null, description text not null default '',
  emoji text not null default 'x', color text not null default 'x', required_stamps integer not null default 1, category text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), couple_id uuid references couples(id),
  hidden boolean not null default false, primary key (user_id, id)
);
create unique index custom_coupons_couple_unique on custom_coupons (couple_id, id);
create unique index custom_stamps_user_id_id_key on custom_stamps (user_id, id);
create unique index custom_stamps_couple_unique on custom_stamps (couple_id, id);
create unique index admin_settings_couple_unique on admin_settings (couple_id);
alter table admin_settings add foreign key (couple_id) references couples(id);
create table couple_settings (owner_id uuid primary key references auth.users(id), disabled_default_stamps text[], disabled_default_coupons integer[]);
alter table global_admin_settings add column disabled_default_coupons integer[] default '{2,3}';
grant all on stamps_progress, coupon_achievements, custom_coupons, couple_settings to anon, authenticated;

alter table stamps_progress enable row level security;
alter table coupon_achievements enable row level security;
alter table custom_coupons enable row level security;
drop policy cs_own on custom_stamps;
drop policy cs_couple on custom_stamps;
do $$ declare t text; w text; begin
  foreach t in array array['stamps_progress', 'coupon_achievements', 'custom_stamps', 'custom_coupons', 'admin_settings'] loop
    execute format('create policy %I on %I for select using (couple_id is not null and couple_id = current_couple_id())', t || '_couple_select', t);
    execute format('create policy %I on %I for all using (couple_id is not null and couple_id = current_couple_id()) with check (couple_id is not null and couple_id = current_couple_id())', t || '_couple_write', t);
    continue when t = 'admin_settings';
    w := case t when 'stamps_progress' then 'stamps' else replace(t, '_', ' ') end;
    execute format('create policy %I on %I for select using (user_id = auth.uid())', 'Users can view their own ' || w, t);
    execute format('create policy %I on %I for insert with check (user_id = auth.uid())', 'Users can insert their own ' || w, t);
    execute format('create policy %I on %I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', 'Users can update their own ' || w, t);
    execute format('create policy %I on %I for delete using (user_id = auth.uid())', 'Users can delete their own ' || w, t);
  end loop;
end $$;
create policy admin_settings_own_solo on admin_settings for all to authenticated
  using (couple_id is null and user_id = auth.uid()) with check (couple_id is null and user_id = auth.uid());
