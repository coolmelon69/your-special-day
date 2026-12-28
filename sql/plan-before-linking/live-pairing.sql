-- LOCAL ONLY. The pairing functions exactly as they were on the live database
-- on Dec 28 2026, before this change (their originals aren't in this repo).
-- run-local.sh loads them over the trimmed ones from the shop harness.
create or replace function public.couple_shared_tables() returns text[]
 language sql immutable set search_path to 'public'
as $function$
  select array[
    'stamps_progress',
    'checkpoint_photos',
    'coupon_achievements',
    'custom_stamps',
    'custom_coupons',
    'custom_wrapped_slides',
    'admin_settings',
    'cafe_categories',
    'cafe_places'
  ]::text[];
$function$;

create or replace function public.adopt_owner_journey(p_couple_id uuid, p_owner uuid, p_partner uuid) returns void
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_table   text;
  v_deleted integer;
  v_adopted integer;
begin
  if p_couple_id is null or p_owner is null or p_partner is null then
    raise exception 'adopt_owner_journey needs a couple and both user ids';
  end if;

  foreach v_table in array couple_shared_tables() loop
    if to_regclass('public.' || v_table) is null then
      raise notice 'skipping %: table does not exist in this database', v_table;
      continue;
    end if;

    execute format(
      'delete from %I where user_id = $1 and couple_id is null', v_table)
      using p_partner;
    get diagnostics v_deleted = row_count;

    execute format(
      'update %I set couple_id = $1 where user_id = $2 and couple_id is null', v_table)
      using p_couple_id, p_owner;
    get diagnostics v_adopted = row_count;

    raise notice 'adopt %: % owner rows adopted, % redeemer rows deleted',
      v_table, v_adopted, v_deleted;
  end loop;
end $function$;

drop function if exists public.create_invite();
create function public.create_invite() returns text
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_alphabet   text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no O/0/I/1: read aloud, retyped on a phone
  v_code        text;
  v_existing    text;
  v_still_valid boolean;
  v_attempt     int;
begin
  if exists (select 1 from profiles where user_id = auth.uid() and couple_id is not null) then
    raise exception 'you already belong to a couple';
  end if;

  -- An owner gets at most one couples row, ever (couples_owner_unique). So a
  -- row that already exists is either still good — hand back the same code, a
  -- refresh must not orphan invites — or expired, in which case it has to be
  -- REFRESHED IN PLACE. Inserting a replacement would hit the owner unique
  -- index and, because that surfaces as unique_violation, would be swallowed
  -- by the retry loop below and exhaust it: an expired invite would lock the
  -- owner out of ever making another one.
  select invite_code, code_expires_at > now()
    into v_existing, v_still_valid
    from couples
   where owner_id = auth.uid()
     and partner_id is null;

  if v_existing is not null and v_still_valid then
    return v_existing;
  end if;

  for v_attempt in 1..10 loop
    v_code := (
      select string_agg(substr(v_alphabet, (floor(random() * length(v_alphabet)) + 1)::int, 1), '')
        from generate_series(1, 6)
    );

    begin
      if v_existing is not null then
        update couples
           set invite_code     = v_code,
               code_expires_at = now() + interval '7 days',
               created_at      = now()
         where owner_id = auth.uid()
           and partner_id is null;
      else
        insert into couples (owner_id, invite_code, code_expires_at)
        values (auth.uid(), v_code, now() + interval '7 days');
      end if;
      return v_code;
    exception when unique_violation then
      -- Collision on invite_code — loop and try again with a fresh one. The
      -- owner unique index can no longer land here: an existing row is
      -- updated in place rather than re-inserted.
      continue;
    end;
  end loop;

  raise exception 'could not generate a unique invite code, please try again';
end $function$;

create or replace function public.redeem_invite(p_code text) returns text
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_code   text;
  v_row    couples%rowtype;
  v_linked_id uuid;
begin
  -- Normalise: uppercase, strip anything that isn't a letter or digit, so
  -- "abc-234" and "ABC 234" both work.
  v_code := upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'));

  if exists (select 1 from profiles where user_id = auth.uid() and couple_id is not null) then
    return 'already_linked';
  end if;

  -- Both halves need a profiles row before the claim, because that is where
  -- couple_id gets stamped.
  if not exists (select 1 from profiles where user_id = auth.uid()) then
    return 'no_profile';
  end if;

  select * into v_row from couples where invite_code = v_code;

  if not found then
    return 'not_found';
  end if;

  if not exists (select 1 from profiles where user_id = v_row.owner_id) then
    return 'no_profile';
  end if;

  if v_row.owner_id = auth.uid() then
    return 'own_code';
  end if;

  if v_row.code_expires_at < now() then
    return 'expired';
  end if;

  if v_row.partner_id is not null then
    return 'already_used';
  end if;

  update couples
     set partner_id = auth.uid(),
         linked_at  = now()
   where id = v_row.id
     and partner_id is null
  returning id into v_linked_id;

  if v_linked_id is null then
    -- Lost the race against another redeemer between the check above and
    -- this update.
    return 'already_used';
  end if;

  update profiles set couple_id = v_row.id where user_id in (v_row.owner_id, auth.uid());

  -- The pair adopts the owner's journey. Without this the link succeeds and
  -- both partners see an empty world.
  perform adopt_owner_journey(v_row.id, v_row.owner_id, auth.uid());

  return 'linked';
end $function$;

create or replace function public.unlink_couple() returns boolean
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_couple  couples%rowtype;
  v_table   text;
  v_freed   integer;
begin
  select * into v_couple from couples where owner_id = auth.uid();

  if not found then
    raise exception 'only the pair owner can unlink';
  end if;

  foreach v_table in array couple_shared_tables() loop
    if to_regclass('public.' || v_table) is null then
      raise notice 'skipping %: table does not exist in this database', v_table;
      continue;
    end if;

    execute format(
      'update %I set couple_id = null where couple_id = $1', v_table)
      using v_couple.id;
    get diagnostics v_freed = row_count;

    raise notice 'unlink %: % rows returned to their author', v_table, v_freed;
  end loop;

  update profiles set couple_id = null where couple_id = v_couple.id;

  delete from couples where id = v_couple.id;

  return true;
end $function$;

create or replace function public.can_admin_shop() returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select is_pair_owner()
      or not exists (
        select 1 from couples
         where owner_id = auth.uid() or partner_id = auth.uid()
      );
$function$;

revoke all on function public.couple_shared_tables(), public.adopt_owner_journey(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.create_invite() from public, anon;
grant execute on function public.create_invite(), public.redeem_invite(text), public.unlink_couple(), public.can_admin_shop() to authenticated;
