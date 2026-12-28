-- LOCAL ONLY. Never run this on Supabase. Loaded after the per-couple shop's
-- own harness and migration, it adds the coin parts of the live database as
-- read on Dec 28 2026: all six amounts, the read and write rules, and the two
-- functions that pay, word for word. People are the made-up ones from the shop.
alter table profiles add column awards jsonb not null default '[]';
delete from coin_rewards;
insert into coin_rewards (key, amount) values
  ('level', 10), ('photo', 3), ('stamp', 10), ('drop_common', 25), ('drop_rare', 55), ('rare_chance', 17);

create function public.award_coins(p_reason text) returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_kind   text := split_part(coalesce(p_reason, ''), ':', 1);
  v_detail text := split_part(coalesce(p_reason, ''), ':', 2);
  v_amount integer;
begin
  if v_kind = '' or v_detail = '' then
    return 0;
  end if;
  if v_kind not in ('level', 'photo', 'stamp') then
    return 0;
  end if;
  select amount into v_amount from coin_rewards where key = v_kind;
  if v_amount is null or v_amount <= 0 then
    return 0;
  end if;
  update profiles
     set coins  = coins + v_amount,
         awards = awards || to_jsonb(p_reason)
   where user_id = auth.uid()
     and not awards ? p_reason
     and jsonb_array_length(awards) < 100;
  return case when found then v_amount else 0 end;
end $function$;

create function public.record_drop(p_source text, p_slug text, p_rarity text) returns boolean
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_coins integer;
begin
  if p_rarity not in ('common', 'rare') then
    raise exception 'unknown rarity: %', p_rarity;
  end if;
  select coalesce(
           (select amount from coin_rewards
             where key = case p_rarity when 'rare' then 'drop_rare' else 'drop_common' end),
           case p_rarity when 'rare' then 55 else 25 end
         )
    into v_coins;
  update profiles
     set items = items || jsonb_build_object(
           'slug',   p_slug,
           'rarity', p_rarity,
           'source', p_source,
           'at',     to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
         ),
         coins = coins + v_coins
   where user_id = auth.uid()
     and not exists (
       select 1 from jsonb_array_elements(items) e where e ->> 'source' = p_source
     );
  return found;
end $function$;
revoke execute on function award_coins(text), record_drop(text, text, text) from public, anon;
grant execute on function award_coins(text), record_drop(text, text, text) to authenticated;
