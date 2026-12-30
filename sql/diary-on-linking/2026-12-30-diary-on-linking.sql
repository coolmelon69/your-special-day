-- NOT APPLIED YET. Run it on special_day only with the owner's yes.
--
-- A diary page written before linking disappeared for both people: linking moves
-- the inviter's rows into the couple (adopt_owner_journey) but never their diary,
-- so the page kept couple_id null and every couple read filtered it out. Nothing
-- was deleted.
--
-- diary_entries is deliberately NOT added to couple_shared_tables(): linking
-- deletes the joining person's rows in those tables. Their diary pages must stay.
-- Test cases are still to be written. Run it in one transaction.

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

  -- Date plans, Wrapped words and diary pages move across too. The other
  -- person's own are left where they are, out of sight.
  update date_plans set couple_id = p_couple_id where user_id = p_owner and couple_id is null;
  update couple_wrapped_copy set id = 'couple:' || p_couple_id, couple_id = p_couple_id where id = 'user:' || p_owner;
  update diary_entries set couple_id = p_couple_id where user_id = p_owner and couple_id is null;
end $$;

-- Unlinking: every page goes back to whoever wrote it. Without this a couple
-- with diary pages could not be deleted (diary_entries.couple_id points at it).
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

  foreach v_table in array couple_shared_tables() || array['date_plans', 'diary_entries'] loop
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

-- OPTIONAL, ask separately: couples already linked. Brings the inviter's pages
-- from before the link into the shared diary (it changes existing rows).
-- update public.diary_entries d set couple_id = c.id
--   from public.couples c
--  where c.partner_id is not null and d.user_id = c.owner_id and d.couple_id is null
--    and d.created_at < c.linked_at;
