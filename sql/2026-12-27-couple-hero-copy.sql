-- The main page header, one per couple. Plan: his ask, Dec 27 2026: whoever
-- owns the couple changes it, and no other couple is affected.
-- Test (read only): sql/2026-12-27-couple-hero-copy.test.sql
--
-- NOT RUN YET. Run on the special_day project only on your yes, before the
-- app code goes live. Only adds a table and a function.
--
-- Replaces global_admin_settings.hero_copy (one header for the whole site,
-- still empty). That column is left alone here.
--
-- One row per setter: the account that set up the couple (couples.owner_id),
-- or an account with no partner yet. Keyed on the account, not the couple, so
-- words written before the partner joins are still there afterwards.

begin;

create table if not exists public.couple_hero_copy (
  owner_id    uuid primary key references auth.users(id) on delete cascade,
  -- null = the original words
  content     jsonb,
  updated_at  timestamptz not null default now(),
  constraint couple_hero_copy_shape check (
    content is null
    or (jsonb_typeof(content) = 'object' and length(content::text) <= 4000)
  )
);

alter table public.couple_hero_copy enable row level security;

revoke all on table public.couple_hero_copy from public, anon, authenticated;
grant select, insert, update on table public.couple_hero_copy to authenticated;

-- Read: your own row, or your partner's when they set up the couple.
drop policy if exists couple_hero_copy_select on public.couple_hero_copy;
create policy couple_hero_copy_select on public.couple_hero_copy
  for select to authenticated using (
    owner_id = auth.uid()
    or exists (
      select 1 from public.couples c
      where c.owner_id = couple_hero_copy.owner_id and c.partner_id = auth.uid()
    )
  );

-- Write: your own row only, and not while you're the partner who joined.
drop policy if exists couple_hero_copy_insert on public.couple_hero_copy;
create policy couple_hero_copy_insert on public.couple_hero_copy
  for insert to authenticated with check (
    owner_id = auth.uid()
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

drop policy if exists couple_hero_copy_update on public.couple_hero_copy;
create policy couple_hero_copy_update on public.couple_hero_copy
  for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and not exists (select 1 from public.couples c where c.partner_id = auth.uid())
  );

-- The header the signed-in account should see: the couple's if they joined
-- one, otherwise their own. Runs with the caller's own rights, so the rules
-- above still decide what it can return.
create or replace function public.my_hero_copy()
returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select h.content
  from public.couple_hero_copy h
  where h.owner_id = coalesce(
    (select c.owner_id from public.couples c where c.partner_id = auth.uid() limit 1),
    auth.uid()
  );
$$;

revoke all on function public.my_hero_copy() from public, anon;
grant execute on function public.my_hero_copy() to authenticated;

commit;

-- Let the API see them straight away.
notify pgrst, 'reload schema';
