-- LOCAL ONLY. Test cases for "only the server decides what a stop drops",
-- written before the change. Run through run-local.sh. Everything happens as
-- the signed-in person, through the calls the site makes, and is rolled back.
--
-- a set up couple 1 and b is their partner; the built-in stops are hidden for
-- them. f has no partner and uses the built-in stops. e is another stranger.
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
-- An error is not an answer: it reads as nothing.
create function pg_temp.j(p text) returns jsonb language sql as $$ select case when p not like 'ERROR%' then p::jsonb end $$;
create function pg_temp.is(p_name text, p_got boolean, p_want boolean) returns void language sql as $$ select pg_temp.is(p_name, p_got::text, p_want::text) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select (repeat(p, 8) || '-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.pair() returns uuid language sql as $$ select id from couples where invite_code = 'COUPL1' $$;
create function pg_temp.bag(p_who text) returns text language sql as $$
  select coalesce(string_agg(e ->> 'source' || '=' || (e ->> 'rarity'), ', ' order by ord), 'empty')
    from profiles, jsonb_array_elements(items) with ordinality t(e, ord) where user_id = pg_temp.id(p_who);
$$;
create function pg_temp.coins(p_who text) returns int language sql as $$ select coins from profiles where user_id = pg_temp.id(p_who) $$;
-- What the site that is live today sends, and what a faker would send with it.
create function pg_temp.old(p_who text, p_source text, p_slug text, p_rarity text) returns text language sql as $$
  select pg_temp.run(p_who, format('select record_drop(%L, %L, %L)', p_source, p_slug, p_rarity));
$$;
-- What the new site sends: which stop, and nothing else.
create function pg_temp.claim(p_who text, p_source text) returns text language sql as $$
  select pg_temp.run(p_who, format('select claim_drop(%L)', p_source));
$$;
create function pg_temp.offers(p_who text) returns text language sql as $$ select pg_temp.run(p_who, 'select my_drop_offers()') $$;
create function pg_temp.offer(p_who text, p_source text) returns text language plpgsql as $$
declare v text := pg_temp.offers(p_who);
begin
  if v like 'ERROR%' then return v; end if;
  return (select (o ->> 'slug') || ' ' || (o ->> 'rarity') from jsonb_array_elements(v::jsonb) o where o ->> 'source' = p_source);
end $$;
create function pg_temp.sources(p_who text) returns text language plpgsql as $$
declare v text := pg_temp.offers(p_who);
begin
  if v like 'ERROR%' then return v; end if;
  return (select string_agg(o ->> 'source', ', ' order by o ->> 'source') from jsonb_array_elements(v::jsonb) o);
end $$;
create function pg_temp.stop(p_id text, p_time text, p_title text, p_who text, p_pair uuid, p_n int, p_located boolean default true, p_hidden boolean default false) returns void language sql as $$
  insert into custom_stamps (id, "time", title, user_id, couple_id, location, hidden, created_at)
  values (p_id, p_time, p_title, pg_temp.id(p_who), p_pair, case when p_located then '{"latitude":3,"longitude":101,"radius":100}'::jsonb end, p_hidden, '2026-01-01'::timestamptz + p_n * interval '1 minute');
$$;
create function pg_temp.odds(p int) returns void language sql as $$
  update coin_rewards set amount = p where key = 'rare_chance' and (owner_id = pg_temp.id('a') or owner_id is null);
$$;

update global_admin_settings set disabled_default_stamps = array['Breakfast Quest','Flower Gathering','Feast Time','Memory Capture','Melody Hour','Starlight Banquet'];
select pg_temp.stop('s1', '10:30AM', 'Skytrex', 'a', pg_temp.pair(), 1);
select pg_temp.stop('s2', '12:30PM', 'River', 'a', pg_temp.pair(), 2);
select pg_temp.stop('s3', '2:00PM', 'Prayer stop', 'a', pg_temp.pair(), 3, false);
select pg_temp.stop('s4', '3:00PM', 'Pulled stop', 'a', pg_temp.pair(), 4, true, true);
select pg_temp.stop('s5', '7:00PM', 'Barbecue', 'a', pg_temp.pair(), 5);
select pg_temp.stop('e1', '1:00PM', 'Stranger cafe', 'e', null, 1);
select pg_temp.stop('e2', '2:00PM', 'Stranger park', 'e', null, 2);
select pg_temp.odds(0);
update profiles set items = '[{"at":"2026-08-30T06:01:08Z","slug":"shiny-charm","rarity":"rare","source":"an old stop"}]' where user_id = pg_temp.id('b');

-- ─── the hole, through the call that is open today ───
select pg_temp.old('b', '10:30AM-Skytrex', 'master-ball', 'rare');
select pg_temp.is('a faked rare is not what lands in the bag', pg_temp.bag('b'), 'an old stop=rare, 10:30AM-Skytrex=common');
select pg_temp.is('it pays a common, not a rare', pg_temp.coins('b')::text, '525');
select pg_temp.is('and it is the item that stop gives', (select items -> 1 ->> 'slug' from profiles where user_id = pg_temp.id('b')), 'oran-berry');
select pg_temp.old('b', 'made up ' || g, 'master-ball', 'rare') from generate_series(1, 5) g;
select pg_temp.is('made-up stops give nothing', pg_temp.bag('b'), 'an old stop=rare, 10:30AM-Skytrex=common');
select pg_temp.is('and pay nothing', pg_temp.coins('b')::text, '525');
select pg_temp.is('a made-up shop item is refused', pg_temp.old('b', 'shop:potion', 'master-ball', 'rare') || ' ' || pg_temp.bag('b'), 'false an old stop=rare, 10:30AM-Skytrex=common');
select pg_temp.is('another couple''s stop is refused', pg_temp.old('b', '1:00PM-Stranger cafe', 'potion', 'common'), 'false');
select pg_temp.is('a stop with no place to go to has no item', pg_temp.old('b', '2:00PM-Prayer stop', 'potion', 'common'), 'false');
select pg_temp.is('a stop pulled from the journey has none', pg_temp.old('b', '3:00PM-Pulled stop', 'potion', 'common'), 'false');
select pg_temp.is('nor has a hidden built-in stop', pg_temp.old('b', '9:00 AM-Breakfast Quest', 'potion', 'common'), 'false');
select pg_temp.is('what people already have stays', (select items -> 0 ->> 'slug' from profiles where user_id = pg_temp.id('b')), 'shiny-charm');

-- ─── the new call ───
select pg_temp.is('the server says what was won', pg_temp.j(pg_temp.claim('a', '10:30AM-Skytrex'))::text, '{"new": true, "slug": "oran-berry", "coins": 25, "rarity": "common"}');
select pg_temp.is('asking again gives the same item', pg_temp.j(pg_temp.claim('a', '10:30AM-Skytrex'))::text, '{"new": false, "slug": "oran-berry", "coins": 25, "rarity": "common"}');
select pg_temp.is('and pays once', pg_temp.coins('a')::text, '525');
select pg_temp.is('the call open tabs still use says so too', pg_temp.old('a', '10:30AM-Skytrex', 'potion', 'common'), 'false');
select pg_temp.is('a made-up stop gets no answer', pg_temp.claim('a', 'made up'), null);
select pg_temp.is('nor does an empty one', coalesce(pg_temp.claim('a', ''), 'none') || coalesce(pg_temp.claim('a', null), 'none'), 'nonenone');
select pg_temp.is('the last stop is always a rare', (pg_temp.j(pg_temp.claim('a', '7:00PM-Barbecue')) ->> 'rarity') || pg_temp.coins('a'), 'rare580');
select pg_temp.is('a drop waiting on a phone from the old site still lands', pg_temp.old('b', '12:30PM-River', 'sun-stone', 'common') || ' ' || pg_temp.coins('b'), 'true 550');

-- ─── weak signal: the phone holds what it will win before the signal goes ───
select pg_temp.stop('g' || g, g || ':00PM', 'Stop ' || g, 'f', null, g) from generate_series(1, 9) g;
select pg_temp.odds(50);
create temp table asked as select pg_temp.offers('f') as o from generate_series(1, 15);
select pg_temp.is('asking again and again never changes the roll', (select count(distinct o)::text from asked), '1');
select pg_temp.is('one for each stop with a place', (select coalesce(jsonb_array_length(pg_temp.j(o)), -1)::text from asked limit 1), '9');
do $$ declare v_said text; v_got text; v_bad int := 0; begin
  for g in 1..8 loop
    v_said := pg_temp.offer('f', g || ':00PM-Stop ' || g);
    v_got := pg_temp.claim('f', g || ':00PM-Stop ' || g);
    if v_got like 'ERROR%' or v_said is distinct from (v_got::jsonb ->> 'slug') || ' ' || (v_got::jsonb ->> 'rarity') then v_bad := v_bad + 1; end if;
  end loop;
  perform pg_temp.is('what the phone showed is what lands', v_bad::text, '0');
end $$;
select pg_temp.is('a stop already collected is not offered again', pg_temp.sources('f'), '9:00PM-Stop 9');
select pg_temp.odds(0);
select pg_temp.is('the last stop is offered as a rare', split_part(pg_temp.offer('f', '9:00PM-Stop 9'), ' ', 2), 'rare');
select pg_temp.stop('g10', '10:00PM', 'Stop 10', 'f', null, 10);
select pg_temp.is('until there is a later one', split_part(pg_temp.offer('f', '9:00PM-Stop 9'), ' ', 2) || ' ' || split_part(pg_temp.offer('f', '10:00PM-Stop 10'), ' ', 2), 'common rare');
update custom_stamps set title = 'Renamed' where id = 'g9';
delete from custom_stamps where id = 'g10';
select pg_temp.is('a stop renamed while the phone was offline still lands', pg_temp.j(pg_temp.claim('f', '9:00PM-Stop 9')) ->> 'new', 'true');
select pg_temp.is('so does one that was deleted', pg_temp.j(pg_temp.claim('f', '10:00PM-Stop 10')) ->> 'new', 'true');

-- ─── a journey of nothing but made-up stops ───
select pg_temp.stop('z' || g, 'z', 'Fake ' || g, 'e', null, 100 + g) from generate_series(1, 40) g;
select pg_temp.old('e', 'z-Fake ' || g, 'master-ball', 'rare') from generate_series(1, 40) g;
select pg_temp.is('no more than 20 items in a day', (select jsonb_array_length(items)::text from profiles where user_id = pg_temp.id('e')), '20');
update profiles set items = (select jsonb_agg(e || '{"at":"2026-08-30T06:01:08Z"}') from jsonb_array_elements(items) e) where user_id = pg_temp.id('e');
select pg_temp.is('the next day works again', pg_temp.j(pg_temp.claim('e', 'z-Fake 30')) ->> 'new', 'true');
update profiles set items = (select jsonb_agg(jsonb_build_object('source', 'shop:' || g, 'slug', 'potion', 'rarity', 'common', 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) from generate_series(1, 30) g) where user_id = pg_temp.id('e');
select pg_temp.is('things bought in the shop do not count', pg_temp.j(pg_temp.claim('e', 'z-Fake 31')) ->> 'new', 'true');

-- ─── odds and coins are the couple's own ───
select pg_temp.stop('s6', '8:00PM', 'Walk', 'a', pg_temp.pair(), 6);
select pg_temp.stop('s7', '9:00PM', 'Home', 'a', pg_temp.pair(), 7);
select pg_temp.odds(100);
update coin_rewards set amount = 41 where key = 'drop_rare' and owner_id = pg_temp.id('a');
select pg_temp.is('at 100% every stop is a rare, paid at the couple''s amount', (pg_temp.j(pg_temp.claim('a', '8:00PM-Walk')) - 'slug')::text, '{"new": true, "coins": 41, "rarity": "rare"}');
select pg_temp.is('each partner wins their own', pg_temp.j(pg_temp.claim('b', '8:00PM-Walk')) ->> 'new', 'true');
select pg_temp.odds(0);

-- ─── the built-in stops ───
select pg_temp.is('hidden built-in stops are not offered', (pg_temp.sources('1') is null)::text, 'true');
update global_admin_settings set disabled_default_stamps = '{}';
select pg_temp.is('someone new gets the six built-in ones', (select count(*)::text from jsonb_array_elements(pg_temp.j(pg_temp.offers('1')))), '6');
select pg_temp.is('the first gives its own item', pg_temp.offer('1', '9:00 AM-Breakfast Quest'), 'oran-berry common');
select pg_temp.is('and the banquet is the rare', split_part(pg_temp.offer('1', '9:00 PM-Starlight Banquet'), ' ', 2), 'rare');
-- The change that gives each couple its own hidden list, if it goes live first.
create table couple_settings (owner_id uuid primary key, disabled_default_stamps text[]);
insert into couple_settings values (pg_temp.id('1'), array['Breakfast Quest', 'Starlight Banquet']);
select pg_temp.is('a person''s own hidden list is followed once there is one', split_part(pg_temp.offer('1', '6:00 PM-Melody Hour'), ' ', 2), 'rare');
drop table couple_settings;

-- ─── date plans ───
delete from custom_stamps where user_id = pg_temp.id('f');
select pg_temp.stop('p' || g, g || ':15PM', 'Plan ' || g, 'f', null, g) from generate_series(1, 3) g;
insert into date_plans (id, user_id, is_live, stop_order, disabled_defaults, excluded_stops)
  values ('plan-one', pg_temp.id('f'), true, array['custom:p3', 'default:Feast Time', 'custom:p1'], array['Breakfast Quest','Flower Gathering','Memory Capture','Melody Hour','Starlight Banquet'], array['custom:p2']);
select pg_temp.is('a live date plan has its own stops, order and keys', pg_temp.offer('f', 'plan-one:3:15PM-Plan 3') || ', ' || pg_temp.offer('f', 'plan-one:1:00 PM-Feast Time'), 'oran-berry common, sitrus-berry common');
select pg_temp.is('its last stop is the rare', split_part(pg_temp.offer('f', 'plan-one:1:15PM-Plan 1'), ' ', 2), 'rare');
select pg_temp.is('a stop it leaves out has no item', pg_temp.claim('f', 'plan-one:2:15PM-Plan 2'), null);
select pg_temp.is('a stop of a plan that isn''t theirs has none', pg_temp.claim('e', 'plan-one:3:15PM-Plan 3'), null);
update date_plans set is_live = false;
select pg_temp.is('back on the original plan, its stops are back', pg_temp.j(pg_temp.claim('f', '2:15PM-Plan 2')) ->> 'new', 'true');

insert into date_plans (id, user_id, excluded_stops) values ('original', pg_temp.id('f'), array['custom:p3']);
select pg_temp.is('a stop left out of the original plan stays out', pg_temp.sources('f') not like '%Plan 3%' and pg_temp.sources('f') like '%Plan 1%', true);
update date_plans set archived = true where id = 'original';
select pg_temp.is('with the original put away, the open plan is the live one', pg_temp.sources('f') like 'plan-one:%', true);
delete from date_plans;
alter table admin_settings add column stamp_order text[];
insert into admin_settings (user_id, stamp_order) values (pg_temp.id('f'), array['custom:p2', 'custom:p3', 'default:Starlight Banquet']);
select pg_temp.is('a saved order moves the last stop', split_part(pg_temp.offer('f', '9:00 PM-Starlight Banquet'), ' ', 2) || ' ' || split_part(pg_temp.offer('f', '1:15PM-Plan 1'), ' ', 2), 'common rare');
alter table admin_settings drop column stamp_order;

-- ─── nobody gets round it ───
select pg_temp.is('the rolls cannot be read', (pg_temp.run('f', 'select count(*) from drop_offers') like 'ERROR permission denied%')::text, 'true');
select pg_temp.is('nor written', (pg_temp.run('f', 'with u as (update drop_offers set rarity = ''rare'' returning 1) select count(*) from u') like 'ERROR permission denied%')::text, 'true');
select pg_temp.is('the inside steps cannot be called', (pg_temp.run('f', 'select refresh_drop_offers()') like 'ERROR permission denied%' and pg_temp.run('f', 'select count(*) from my_drop_stops()') like 'ERROR permission denied%')::text, 'true');
select pg_temp.is('signed out, nothing can', (pg_temp.claim(null, 'x') like 'ERROR permission denied%' and pg_temp.offers(null) like 'ERROR permission denied%' and pg_temp.old(null, 'x', 'potion', 'rare') like 'ERROR permission denied%')::text, 'true');
delete from profiles where user_id = pg_temp.id('d');
select pg_temp.is('an account with no trainer card yet gets nothing, and no error', coalesce(pg_temp.claim('d', '9:00 AM-Breakfast Quest'), 'none') || ' ' || pg_temp.offers('d'), 'none []');
delete from custom_stamps where user_id = pg_temp.id('f');
delete from auth.users where id = pg_temp.id('f');
do $$ declare v int := -1; begin
  begin execute 'select count(*) from drop_offers where user_id = pg_temp.id(''f'')' into v; exception when others then null; end;
  perform pg_temp.is('deleting an account deletes its rolls', v::text, '0');
end $$;

select case when ok then 'pass  ' else 'FAIL  ' end || name || case when ok then '' else '   (got ' || coalesce(left(got, 110), 'nothing') || ')' end as "check" from results order by n;
select count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail from results;
rollback;
