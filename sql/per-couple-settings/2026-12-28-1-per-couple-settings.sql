-- Each couple's own ranks, stop XP, trainer card switch, and hidden built-in
-- stops and coupons. Step 1 of 2.
--
-- Run on special_day on 2026-12-28 (migration per_couple_settings), together
-- with the lines sql/2026-12-27-account-deletion.sql now has to hand these
-- over. The new site went live after it, then step 2.
--
-- Before: all of these were one set for the whole site, and only a site owner
-- could change them.
--
-- After: one row per couple, filed under the account that set the couple up,
-- like the main page's words (couple_hero_copy). Both partners read it. Only
-- whoever set the couple up changes it. An empty column means "not chosen":
-- standard ranks, card on, and the built-in stops and coupons hidden as they
-- are for everyone today.
--
-- This step only adds things, so the site that is live now keeps working.
-- Run it in one transaction. Tests: bash sql/per-couple-settings/run-local.sh

create table public.couple_settings (
  owner_id                 uuid primary key references auth.users(id) on delete cascade,
  trainer_config           jsonb,
  trainer_card_enabled     boolean,
  disabled_default_stamps  text[],
  disabled_default_coupons integer[],
  updated_at               timestamptz not null default now(),
  constraint couple_settings_config_shape check (
    trainer_config is null or (jsonb_typeof(trainer_config) = 'object' and length(trainer_config::text) <= 50000)
  ),
  constraint couple_settings_lists_short check (
    coalesce(cardinality(disabled_default_stamps), 0) <= 200 and coalesce(cardinality(disabled_default_coupons), 0) <= 200
  )
);
alter table public.couple_settings enable row level security;
revoke all on table public.couple_settings from public, anon, authenticated;
grant select, insert, update on table public.couple_settings to authenticated;

-- Read: your own row, or your partner's when they set up the couple.
create policy couple_settings_select on public.couple_settings
  for select to authenticated using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.couples c where c.owner_id = couple_settings.owner_id and c.partner_id = (select auth.uid()))
  );
-- Write: your own row only, and not while you're the partner who joined.
-- Being a site owner makes no difference here.
create policy couple_settings_insert on public.couple_settings
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and not exists (select 1 from public.couples c where c.partner_id = (select auth.uid()))
  );
create policy couple_settings_update on public.couple_settings
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and not exists (select 1 from public.couples c where c.partner_id = (select auth.uid()))
  );

-- The settings the signed-in account lives by: the couple's if they joined
-- one, otherwise their own. Null when nothing has been chosen. Runs with the
-- caller's own rights, so the rules above still decide what it can return.
create function public.my_couple_settings() returns jsonb
language sql stable security invoker set search_path = public as $$
  select to_jsonb(s) - 'owner_id' - 'updated_at'
    from public.couple_settings s
   where s.owner_id = coalesce(
     (select c.owner_id from public.couples c where c.partner_id = auth.uid() limit 1),
     auth.uid()
   );
$$;
revoke all on function public.my_couple_settings() from public, anon;
grant execute on function public.my_couple_settings() to authenticated;

-- ─── what the site uses today goes to the couple that chose it ───
do $$
declare v_owner uuid;
begin
  -- There is one linked couple. If that has changed, stop rather than guess.
  select owner_id into strict v_owner from public.couples where partner_id is not null;
  insert into public.couple_settings (owner_id, trainer_config, trainer_card_enabled, disabled_default_stamps, disabled_default_coupons)
    select v_owner,
           (select content from public.trainer_card_config where id = 'global'),
           g.trainer_card_enabled, g.disabled_default_stamps, g.disabled_default_coupons
      from public.global_admin_settings g where g.id = 'global';
exception
  when no_data_found or too_many_rows then
    raise exception 'expected exactly one linked couple; decide who keeps the current settings before running this';
end $$;

notify pgrst, 'reload schema';
