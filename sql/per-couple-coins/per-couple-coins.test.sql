-- LOCAL ONLY. Test cases for coin amounts per couple, written before the change.
-- Run through run-local.sh. Everything happens as the signed-in person, through
-- the same row level security and functions the app uses, and is rolled back.
--
-- a set up couple 1, b is their partner. e made an invite nobody has used, which
-- is all it took to change everyone's amounts. f has no partner. c and d become
-- couple 2 below.
begin;
create temp table results (n serial, name text, ok boolean, got text);

create function pg_temp.run(p_who text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', case when p_who is null then '{}' else
    json_build_object('sub', repeat(p_who, 8) || '-0000-0000-0000-000000000000')::text end, true);
  perform set_config('role', case when p_who is null then 'anon' else 'authenticated' end, true);
  begin
    execute p_sql into v;
  exception when others then
    v := 'ERROR ' || sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
create function pg_temp.is(p_name text, p_got text, p_want text) returns void language sql as $$
  insert into results (name, ok, got) values (p_name, p_got is not distinct from p_want, p_got);
$$;
create function pg_temp.refused(p_name text, p_got text) returns void language sql as $$
  insert into results (name, ok, got) values (p_name, p_got = '0' or p_got like 'ERROR%', p_got);
$$;
-- What the app reads: every row it is given, no couple named.
create function pg_temp.sees(p_who text) returns text language sql as $$
  select pg_temp.run(p_who, 'select string_agg(key || '' '' || amount, '', '' order by key) from coin_rewards');
$$;
-- The same update the app sends: by key only, no couple named.
create function pg_temp.edit(p_who text, p_key text, p_amount int) returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (update coin_rewards set amount = %s, updated_at = now() where key = %L returning 1) select count(*) from u', p_amount, p_key));
$$;
create function pg_temp.count_of(p_who text, p_sql text) returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (%s returning 1) select count(*) from u', p_sql));
$$;
create function pg_temp.award(p_who text, p_reason text) returns text language sql as $$
  select pg_temp.run(p_who, format('select award_coins(%L)', p_reason));
$$;
-- Coins gained by one drop.
create function pg_temp.drop_pays(p_who text, p_source text, p_rarity text) returns text language plpgsql as $$
declare v_before int; v_ok text;
begin
  v_before := pg_temp.run(p_who, 'select coins from profiles')::int;
  v_ok := pg_temp.run(p_who, format('select record_drop(%L, ''potion'', %L)', p_source, p_rarity));
  if v_ok <> 'true' then return v_ok; end if;
  return (pg_temp.run(p_who, 'select coins from profiles')::int - v_before)::text;
end $$;

-- ─── carry over ───
select pg_temp.is('couple 1 keeps every amount they have today', pg_temp.sees('a'), 'drop_common 25, drop_rare 55, level 10, photo 3, rare_chance 17, stamp 10');
select pg_temp.is('their partner sees the same amounts', pg_temp.sees('b'), pg_temp.sees('a'));

-- ─── the hole: an account with nothing but an unused invite ───
select pg_temp.edit('e', k, 99) from unnest(array['level', 'photo', 'stamp', 'drop_common', 'drop_rare', 'rare_chance']) k;
select pg_temp.is('a stranger with an unused invite cannot change couple 1''s amounts', pg_temp.sees('a'), 'drop_common 25, drop_rare 55, level 10, photo 3, rare_chance 17, stamp 10');
select pg_temp.is('couple 1 is still paid 10 for a level', pg_temp.award('b', 'level:2'), '10');
select pg_temp.is('couple 1 is still paid 25 for a common drop', pg_temp.drop_pays('b', 'stop-1', 'common'), '25');
select pg_temp.is('couple 1 is still paid 55 for a rare drop', pg_temp.drop_pays('b', 'stop-2', 'rare'), '55');
select pg_temp.is('someone with no partner is not affected either', pg_temp.sees('f'), 'drop_common 25, drop_rare 55, level 10, photo 3, rare_chance 15, stamp 10');
select pg_temp.count_of('e', 'update coin_rewards set amount = 0');
select pg_temp.is('switching everything to 0 does not reach couple 1', pg_temp.award('a', 'photo:x'), '3');

-- ─── a second couple signs up the way real people do ───
do $$ declare v text; begin
  v := pg_temp.run('c', 'select create_invite()');
  perform pg_temp.is('a second couple can link up', pg_temp.run('d', format('select redeem_invite(%L)', v)), 'linked');
end $$;
select pg_temp.is('they start at the standard amounts', pg_temp.sees('c'), 'drop_common 25, drop_rare 55, level 10, photo 3, rare_chance 15, stamp 10');
select pg_temp.is('so does their partner', pg_temp.sees('d'), pg_temp.sees('c'));
select pg_temp.is('whoever set the couple up can change an amount', pg_temp.edit('c', 'level', 40), '1');
select pg_temp.is('and the odds', pg_temp.edit('c', 'rare_chance', 80), '1');
select pg_temp.is('and a drop', pg_temp.edit('c', 'drop_common', 5), '1');
select pg_temp.is('both of them see it', pg_temp.sees('d'), 'drop_common 5, drop_rare 55, level 40, photo 3, rare_chance 80, stamp 10');
select pg_temp.is('both of them are paid it', pg_temp.award('c', 'level:3') || ' ' || pg_temp.award('d', 'level:3'), '40 40');
select pg_temp.is('for drops too', pg_temp.drop_pays('d', 'stop-1', 'common'), '5');
select pg_temp.is('couple 1 does not see any of it', pg_temp.sees('a'), 'drop_common 25, drop_rare 55, level 10, photo 3, rare_chance 17, stamp 10');
select pg_temp.is('couple 1 is paid their own amount', pg_temp.award('a', 'level:3'), '10');
select pg_temp.is('couple 1 can still change theirs', pg_temp.edit('a', 'stamp', 12), '1');
select pg_temp.is('and is paid the new amount', pg_temp.award('b', 'stamp:x'), '12');
select pg_temp.is('couple 2 is not', pg_temp.award('d', 'stamp:x'), '10');

-- ─── who may not change anything ───
select pg_temp.refused('the other partner still cannot change the amounts', pg_temp.edit('d', 'level', 100));
select pg_temp.refused('someone with no partner cannot', pg_temp.edit('f', 'level', 100));
select pg_temp.refused('signed out, nobody can', pg_temp.edit(null, 'level', 100));
select pg_temp.is('signed out, there is nothing to read', pg_temp.run(null, 'select count(*) from coin_rewards'), '0');
select pg_temp.refused('amounts cannot be handed to another couple', pg_temp.count_of('c', 'update coin_rewards set owner_id = ''aaaaaaaa-0000-0000-0000-000000000000'''));
select pg_temp.refused('nor renamed', pg_temp.count_of('c', 'update coin_rewards set key = ''made-up'' where key = ''level'''));
select pg_temp.refused('nor added by hand', pg_temp.count_of('c', 'insert into coin_rewards (key, amount) values (''made-up'', 1)'));
select pg_temp.refused('nor deleted', pg_temp.count_of('c', 'delete from coin_rewards'));
select pg_temp.refused('nothing pays more than 100', pg_temp.edit('c', 'level', 101));

-- ─── paying works as before ───
select pg_temp.is('someone with no partner is paid the standard amount', pg_temp.award('f', 'level:2'), '10');
select pg_temp.is('and for a rare drop', pg_temp.drop_pays('f', 'stop-1', 'rare'), '55');
select pg_temp.is('the same thing never pays twice', pg_temp.award('f', 'level:2'), '0');
select pg_temp.is('nor does the same drop', pg_temp.drop_pays('f', 'stop-1', 'rare'), 'false');
select pg_temp.is('the odds and drop rows cannot be claimed as coins', pg_temp.award('f', 'rare_chance:x') || pg_temp.award('f', 'drop_rare:x'), '00');
select pg_temp.edit('c', 'photo', 0);
select pg_temp.is('0 switches one off for that couple', pg_temp.award('d', 'photo:x'), '0');
select pg_temp.is('and not for couple 1', pg_temp.award('b', 'photo:x'), '3');

-- ─── linking, unlinking, deleting an account ───
do $$ declare v text; begin
  v := pg_temp.run('f', 'select create_invite()');
  perform pg_temp.edit('f', 'level', 21);
  perform pg_temp.run('e', format('select redeem_invite(%L)', v));
  perform pg_temp.is('someone who joins a couple uses that couple''s amounts, not their own old ones', pg_temp.award('e', 'level:9'), '21');
  perform pg_temp.refused('and cannot change them', pg_temp.edit('e', 'level', 100));
  perform pg_temp.run('c', 'select unlink_couple()');
  perform pg_temp.is('after unlinking, whoever set it up keeps the amounts', pg_temp.award('c', 'level:9'), '40');
  perform pg_temp.is('and the ex partner is back on the standard ones', pg_temp.award('d', 'level:9'), '10');
  v := pg_temp.run('c', 'select create_invite()');
  perform pg_temp.is('linking again brings them back', pg_temp.run('d', format('select redeem_invite(%L)', v)) || ' ' || pg_temp.award('d', 'level:10'), 'linked 40');
end $$;
do $$ begin
  perform pg_temp.run('1', 'select create_invite()');
  perform pg_temp.edit('1', 'level', 77);
end $$;
delete from auth.users where id::text like '1111%';
select pg_temp.is('deleting an account deletes its amounts', (select count(*)::text from coin_rewards where amount = 77), '0');
select pg_temp.is('deleting an account leaves couple 1 alone', pg_temp.sees('a'), 'drop_common 25, drop_rare 55, level 10, photo 3, rare_chance 17, stamp 12');

-- ─── the shop next to it still works ───
select pg_temp.is('couple 1''s shop is untouched', pg_temp.run('a', 'select count(*) || '' '' || max(price) from item_shop'), '36 10');
select pg_temp.is('couple 2 still got a full shop', pg_temp.run('c', 'select count(*) from item_shop'), '36');

select case when ok then 'pass  ' else 'FAIL  ' end || name || case when ok then '' else '   (got ' || coalesce(left(got, 110), 'nothing') || ')' end as "check" from results order by n;
select count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail from results;
rollback;
