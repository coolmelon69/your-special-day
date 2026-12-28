-- Run on the real database right after the change. Everything is rolled back.
-- It acts as real accounts, so it returns yes or no, never who.
begin;
create temp table live_check (n serial, name text, ok boolean);
grant all on live_check, live_check_n_seq to authenticated;
do $$
declare
  v_partner uuid; v_solo uuid; v_offers jsonb; v_source text; v_got jsonb; v_ok boolean;
  v_items jsonb; v_coins int; v_bags text;
begin
  select partner_id into strict v_partner from couples where partner_id is not null;
  select u.id into v_solo from auth.users u join profiles p on p.user_id = u.id
   where p.couple_id is null and not exists (select 1 from couples c where u.id in (c.owner_id, c.partner_id)) limit 1;
  select md5(string_agg(user_id || items::text || coins, '' order by user_id)) into v_bags from profiles where user_id <> v_solo and user_id <> v_partner;
  insert into live_check (name, ok) values ('a test account with no partner was found', v_solo is not null);

  -- A stop of their own, so this doesn't depend on what is on the journey today.
  insert into custom_stamps (id, "time", title, description, sprite, user_id, location, hidden, created_at)
    values ('live-check-1', '1:00AM', 'Live check 1', 'x', 'x', v_solo, '{"latitude":3,"longitude":101,"radius":100}', false, '2000-01-01'),
           ('live-check-2', '2:00AM', 'Live check 2', 'x', 'x', v_solo, '{"latitude":3,"longitude":101,"radius":100}', false, '2000-01-02');
  update coin_rewards set amount = 0 where key = 'rare_chance';
  update profiles set items = '[]' where user_id = v_solo;
  select coins into v_coins from profiles where user_id = v_solo;

  perform set_config('request.jwt.claims', json_build_object('sub', v_solo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform record_drop('live check made up', 'master-ball', 'rare');
  perform record_drop('1:00AM-Live check 1', 'master-ball', 'rare');
  insert into live_check (name, ok) values
    ('a made-up stop gives nothing and a faked rare lands as a common',
      (select jsonb_array_length(items) = 1 and items -> 0 ->> 'rarity' = 'common' from profiles where user_id = v_solo)),
    ('the new call refuses a made-up stop', claim_drop('live check made up') is null);
  v_offers := my_drop_offers();
  v_got := claim_drop('2:00AM-Live check 2');
  insert into live_check (name, ok) values
    ('what the phone is told ahead is what lands', (v_got ->> 'new')::boolean and exists (select 1 from jsonb_array_elements(v_offers) o
       where o ->> 'source' = '2:00AM-Live check 2' and o ->> 'slug' = v_got ->> 'slug' and o ->> 'rarity' = v_got ->> 'rarity')),
    ('twice pays once', not (claim_drop('2:00AM-Live check 2') ->> 'new')::boolean);
  begin perform 1 from drop_offers; v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('the rolls cannot be read', v_ok);
  begin perform refresh_drop_offers(); v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('nor the inside steps called', v_ok);
  reset role;
  insert into live_check (name, ok) values ('it paid the two items, at the standard amounts',
    (select coins - v_coins = 50 from profiles where user_id = v_solo) or (select coins - v_coins = 80 from profiles where user_id = v_solo));

  -- The couple's partner, on the couple's real journey.
  select items into v_items from profiles where user_id = v_partner;
  perform set_config('request.jwt.claims', json_build_object('sub', v_partner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_offers := my_drop_offers();
  select o ->> 'source' into v_source from jsonb_array_elements(v_offers) o limit 1;
  insert into live_check (name, ok) values
    ('the partner is offered only stops they have not collected', not exists (
       select 1 from jsonb_array_elements(v_offers) o, jsonb_array_elements(v_items) e where e ->> 'source' = o ->> 'source')),
    ('and can collect one, if any is left', v_source is null or (claim_drop(v_source) ->> 'new')::boolean);
  reset role;
  insert into live_check (name, ok) values
    ('what the partner already had is still there', (select items @> v_items from profiles where user_id = v_partner)),
    ('nobody else''s bag moved', (select md5(string_agg(user_id || items::text || coins, '' order by user_id)) from profiles where user_id not in (v_solo, v_partner)) = v_bags),
    ('signed out, the calls are closed', not has_function_privilege('anon', 'public.claim_drop(text)', 'execute') and not has_function_privilege('anon', 'public.my_drop_offers()', 'execute') and not has_function_privilege('anon', 'public.record_drop(text, text, text)', 'execute'));
end $$;
select string_agg((case when ok then 'pass  ' else 'FAIL  ' end) || name, E'\n' order by n) as result from live_check;
rollback;
