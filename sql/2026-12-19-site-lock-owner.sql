-- Critical issue #2: only the site owner changes whole-site settings.
-- Plan: docs/per-couple-wrapped-text.md
-- Test (read only): sql/2026-12-19-site-lock-owner.test.sql
--
-- NOT RUN. Run in the Supabase SQL editor (project special_day), before
-- sql/2026-12-19-per-couple-wrapped-text.sql. Put your sign-in email in step 1
-- first.
--
-- Where live stands (checked Dec 27): global_admin_settings, the site lock
-- password functions, trainer_card_config and wrapped_template_copy are
-- writable by is_pair_owner(), which is true for any account with a couples
-- row as owner. create_invite() makes that row for any signed-in account,
-- anonymous ones included, before a partner ever joins. With one couple
-- that is only you; with more couples, every couple's setter could switch the
-- site lock, change its password or rewrite the starting Wrapped text for
-- everyone. This narrows all of them to one site owner.
--
-- Who is the site owner: the account whose auth app_metadata has
-- "site_role": "owner". app_metadata is set only from the dashboard or the
-- service role, never by the user, so nobody can grant it to themselves. The
-- app reads the same claim (isSiteOwnerMetadata in src/utils/siteAccess.ts)
-- to decide whether admin shows the site lock, its password and the trainer
-- card switch.

begin;

-- 1. Give your account the role. Replace the email, then check the result says
--    UPDATE 1. Afterwards sign out of the app and back in once, so your token
--    carries the role.
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"site_role": "owner"}'::jsonb
where email = '<your sign-in email>';

-- 2. One place that answers "is this the site owner?", from the token.
create or replace function public.is_site_owner()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'site_role', '') = 'owner';
$$;

revoke all on function public.is_site_owner() from public;
grant execute on function public.is_site_owner() to anon, authenticated;

-- 3. global_admin_settings (site lock switch, trainer card switch, hidden
--    default stamps and coupons): pair owner -> site owner. Reads stay open
--    ("Anyone can read global settings" is unchanged).
drop policy if exists "Pair owner can insert global settings" on public.global_admin_settings;
drop policy if exists "Pair owner can update global settings" on public.global_admin_settings;
drop policy if exists "Pair owner can delete global settings" on public.global_admin_settings;

create policy "Site owner can insert global settings"
  on public.global_admin_settings for insert to authenticated
  with check (public.is_site_owner());
create policy "Site owner can update global settings"
  on public.global_admin_settings for update to authenticated
  using (public.is_site_owner())
  with check (public.is_site_owner());
create policy "Site owner can delete global settings"
  on public.global_admin_settings for delete to authenticated
  using (public.is_site_owner());

-- 4. Site lock password: pair owner -> site owner. Same bodies as
--    sql/2026-12-20-site-lock-password.sql, only the check changes.
create or replace function public.set_site_lock_password(p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_site_owner() then
    raise exception 'only the site owner can set the site lock password';
  end if;
  if p_password is null or length(p_password) < 4 then
    raise exception 'site lock password must be at least 4 characters';
  end if;
  insert into public.site_lock (id, password_hash, updated_at, updated_by)
    values ('global', extensions.crypt(p_password, extensions.gen_salt('bf')), now(), auth.uid())
  on conflict (id) do update
    set password_hash = excluded.password_hash,
        updated_at = now(),
        updated_by = auth.uid();
end;
$$;

create or replace function public.clear_site_lock_password()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_site_owner() then
    raise exception 'only the site owner can clear the site lock password';
  end if;
  update public.site_lock set password_hash = null, updated_at = now(), updated_by = auth.uid()
   where id = 'global';
end;
$$;

-- 5. wrapped_template_copy is now only the starting text a couple sees before
--    its setter saves its own (couple_wrapped_copy). Pair owner -> site owner.
drop policy if exists "wrapped_template_copy_write" on public.wrapped_template_copy;
create policy "wrapped_template_copy_write" on public.wrapped_template_copy
  for all to authenticated
  using (public.is_site_owner())
  with check (public.is_site_owner());

-- 6. trainer_card_config (XP weights, rank ladder and per-stamp XP for the
--    whole site): pair owner -> site owner. Admin hides the Trainer tab and the
--    stamp XP boxes from everyone else.
drop policy if exists "trainer_card_config_write" on public.trainer_card_config;
create policy "trainer_card_config_write" on public.trainer_card_config
  for all to authenticated
  using (public.is_site_owner())
  with check (public.is_site_owner());

-- Left out on purpose (Dec 27): item_shop, shop_settings and coin_rewards are
-- moving to per couple in their own task, so their rules change there.

commit;

-- To hand the role to someone else later, or take it away:
-- update auth.users
-- set raw_app_meta_data = raw_app_meta_data - 'site_role'
-- where email = '<email>';
