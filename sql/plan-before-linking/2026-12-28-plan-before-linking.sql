-- Someone with no partner can set up their whole date, and it survives linking.
--
-- LIVE Dec 28 2026 (migration plan_before_linking), before the site. The site from before
-- keeps working: no answer, name or argument changes.
--
-- Before: a person with no couple couldn't start over their own stamps or
-- coupons. When a partner joined, the date plans and Wrapped words of whoever
-- made the invite disappeared from both screens, because linking never moved
-- them. An invite stayed usable after the person who made it had joined
-- someone else, so one person could end up in two couples, and two people
-- typing in each other's codes at once made two couples. And the partner could
-- change the couple's date plans, which belong to whoever set the couple up.
--
-- What linking deletes stays exactly as it was: the stops, coupons, photos,
-- cafes and slides of the person who types the code in. Their own date plans
-- and Wrapped words are kept and come back if the couple unlinks.
--
-- Run it in one transaction. Tests: bash sql/plan-before-linking/run-local.sh

-- Does the caller run the journey they see? With no couple it is their own.
-- An invite they once made doesn't count after they joined someone else's.
create or replace function public.runs_journey() returns boolean
language sql stable security definer set search_path = public as $$
  select current_couple_id() is null
      or exists (select 1 from couples c where c.owner_id = auth.uid() and c.id = current_couple_id());
$$;

-- Linking: both people see the journey of whoever made the invite.
create or replace function public.adopt_owner_journey(p_couple_id uuid, p_owner uuid, p_partner uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_table text;
begin
  if p_couple_id is null or p_owner is null or p_partner is null then
    raise exception 'adopt_owner_journey needs a couple and both user ids';
  end if;

  foreach v_table in array couple_shared_tables() loop
    if to_regclass('public.' || v_table) is null then continue; end if;
    execute format('delete from %I where user_id = $1 and couple_id is null', v_table) using p_partner;
    execute format('update %I set couple_id = $1 where user_id = $2 and couple_id is null', v_table) using p_couple_id, p_owner;
  end loop;

  -- Date plans and Wrapped words move across too. The other person's own are
  -- left where they are, out of sight.
  update date_plans set couple_id = p_couple_id where user_id = p_owner and couple_id is null;
  update couple_wrapped_copy set id = 'couple:' || p_couple_id, couple_id = p_couple_id where id = 'user:' || p_owner;
end $$;

create or replace function public.redeem_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  -- "abc-234" and "ABC 234" both work.
  v_code text := upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'));
  v_uid  uuid := auth.uid();
  v_row  couples%rowtype;
begin
  -- One link at a time for either person. Always locked in the same order, so
  -- two people typing in each other's codes take turns.
  perform 1 from profiles
    where user_id = v_uid or user_id = (select c.owner_id from couples c where c.invite_code = v_code)
    order by user_id for update;

  if exists (select 1 from profiles where user_id = v_uid and couple_id is not null) then
    return 'already_linked';
  end if;
  -- Both need a profiles row, because that is where couple_id goes.
  if not exists (select 1 from profiles where user_id = v_uid) then
    return 'no_profile';
  end if;

  select * into v_row from couples where invite_code = v_code for update;
  if not found then
    return 'not_found';
  end if;
  if not exists (select 1 from profiles where user_id = v_row.owner_id) then
    return 'no_profile';
  end if;
  if v_row.owner_id = v_uid then
    return 'own_code';
  end if;
  if v_row.code_expires_at < now() then
    return 'expired';
  end if;
  -- Used, or the person who made it has since joined someone else.
  if v_row.partner_id is not null
     or exists (select 1 from profiles where user_id = v_row.owner_id and couple_id is not null) then
    return 'already_used';
  end if;

  -- An invite of their own that nobody used stops working, so nobody is ever in
  -- two couples.
  delete from couples where owner_id = v_uid and partner_id is null;

  update couples set partner_id = v_uid, linked_at = now() where id = v_row.id;
  update profiles set couple_id = v_row.id where user_id in (v_row.owner_id, v_uid);
  perform adopt_owner_journey(v_row.id, v_row.owner_id, v_uid);
  return 'linked';
end $$;

create or replace function public.unlink_couple() returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_couple couples%rowtype;
  v_table  text;
begin
  select * into v_couple from couples where owner_id = auth.uid();
  if not found then
    raise exception 'only the pair owner can unlink';
  end if;

  foreach v_table in array couple_shared_tables() || array['date_plans'] loop
    if to_regclass('public.' || v_table) is null then continue; end if;
    execute format('update %I set couple_id = null where couple_id = $1', v_table) using v_couple.id;
  end loop;

  -- The Wrapped words go back to whoever wrote them, over any older ones of
  -- theirs. Before the couple is deleted, or they would go with it.
  if exists (select 1 from couple_wrapped_copy where couple_id = v_couple.id) then
    delete from couple_wrapped_copy o using couple_wrapped_copy s
     where s.couple_id = v_couple.id and o.id = 'user:' || s.user_id;
    update couple_wrapped_copy set id = 'user:' || user_id, couple_id = null where couple_id = v_couple.id;
  end if;

  update profiles set couple_id = null where couple_id = v_couple.id;
  delete from couples where id = v_couple.id;
  return true;
end $$;

-- Date plans: a couple's are changed by whoever set it up, and people with no
-- partner change their own, like stops and coupons. Reading stays as it was,
-- and nobody deletes one: plans are archived. Someone in a couple can't save one
-- outside it: a save that set off just before linking would pull the plan out.
drop policy "date_plans scoped insert" on public.date_plans;
drop policy "date_plans scoped update" on public.date_plans;
create policy date_plans_owner_insert on public.date_plans for insert to authenticated with check (
  user_id = (select auth.uid())
  and case when couple_id is null then (select current_couple_id()) is null else couple_id in (select c.id from public.couples c where c.owner_id = (select auth.uid())) end
);
create policy date_plans_owner_update on public.date_plans for update to authenticated
  using (case when couple_id is null then user_id = (select auth.uid()) else couple_id in (select c.id from public.couples c where c.owner_id = (select auth.uid())) end)
  with check (case when couple_id is null then user_id = (select auth.uid()) and (select current_couple_id()) is null else couple_id in (select c.id from public.couples c where c.owner_id = (select auth.uid())) end);

notify pgrst, 'reload schema';
