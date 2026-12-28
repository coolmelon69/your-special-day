-- LOCAL ONLY. Test cases for his rule of Dec 28 2026, written before the change:
--   whoever set a couple up controls that couple's things, and no other
--   couple's; a site owner controls the site lock on top, and nothing else.
-- Run through run-local.sh. Everything happens as the signed-in person, through
-- the same rules the app meets, and is rolled back.
--
-- a set up couple 1, b is their partner. c and d link up below. e made an
-- invite nobody used, which any new account can do. f has no partner.
-- a+ is a, signed in with the site owner role. 1+ is a site owner in no couple.
begin;
create temp table results (n serial, name text, ok boolean, got text);

create function pg_temp.run(p_who text, p_sql text) returns text language plpgsql as $$
declare v text; v_who text := left(p_who, 1);
begin
  perform set_config('request.jwt.claims', case when p_who is null then '{}' else
    json_build_object('sub', repeat(v_who, 8) || '-0000-0000-0000-000000000000', 'app_metadata',
      case when p_who like '%+' then '{"site_role":"owner"}'::json else '{"provider":"email"}'::json end)::text end, true);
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
  insert into results (name, ok, got) values (p_name, p_got is not distinct from p_want and coalesce(p_got, '') not like 'ERROR%', p_got);
$$;
-- A table that isn't there yet doesn't count as refusing.
create function pg_temp.refused(p_name text, p_got text) returns void language sql as $$
  insert into results (name, ok, got) values (p_name, p_got = '0' or (p_got like 'ERROR%' and p_got not like '%does not exist'), p_got);
$$;
create function pg_temp.id(p text) returns text language sql as $$ select repeat(left(p, 1), 8) || '-0000-0000-0000-000000000000' $$;
create function pg_temp.rows_of(p_who text, p_sql text) returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (%s returning 1) select count(*) from u', p_sql));
$$;
-- What the app sends: only the columns being changed, filed under yourself.
create function pg_temp.save(p_who text, p_col text, p_value text, p_owner text default null) returns text language sql as $$
  select pg_temp.rows_of(p_who, format('insert into couple_settings (owner_id, %I) values (%L, %s) on conflict (owner_id) do update set %I = excluded.%I',
    p_col, pg_temp.id(coalesce(p_owner, p_who)), p_value, p_col, p_col));
$$;
-- What the app reads.
create function pg_temp.sees(p_who text, p_key text) returns text language sql as $$
  select pg_temp.run(p_who, format('select my_couple_settings() ->> %L', p_key));
$$;
create function pg_temp.global_now() returns text language sql as $$
  select md5((select string_agg(g::text, '') from (select disabled_default_stamps, disabled_default_coupons, trainer_card_enabled, hero_copy from global_admin_settings) g)
    || (select string_agg(content::text, '') from trainer_card_config) || (select string_agg(content::text, '') from wrapped_template_copy));
$$;
create temp table was as select pg_temp.global_now() g;

-- ─── 1. couple 1 keeps exactly what it has today ───
select pg_temp.is('1.1 their ranks, XP and stop XP carry over unchanged', pg_temp.sees('a', 'trainer_config'), (select content::text from trainer_card_config));
select pg_temp.is('1.2 so does the trainer card switch', pg_temp.sees('a', 'trainer_card_enabled'), 'true');
select pg_temp.is('1.3 the built-in stops they hide', pg_temp.sees('a', 'disabled_default_stamps'), '["Feast Time", "Melody Hour"]');
select pg_temp.is('1.4 and the built-in coupons they hide', pg_temp.sees('a', 'disabled_default_coupons'), '[3, 2]');
select pg_temp.is('1.5 their partner sees the same', pg_temp.run('b', 'select my_couple_settings()::text'), pg_temp.run('a', 'select my_couple_settings()::text'));

-- ─── 2. whoever set up a couple controls it, without being a site owner ───
do $$ declare v text; begin
  v := pg_temp.run('c', 'select create_invite()');
  perform pg_temp.is('2.0 a second couple links up', pg_temp.run('d', format('select redeem_invite(%L)', v)), 'linked');
end $$;
select pg_temp.is('2.1 they start with nothing of couple 1''s', pg_temp.run('c', 'select my_couple_settings()::text'), null);
select pg_temp.is('2.2 the setter saves their own ranks', pg_temp.save('c', 'trainer_config', $q$'{"tiers":[{"name":"Seed","minXp":0}]}'$q$), '1');
select pg_temp.is('2.3 switches their own trainer card off', pg_temp.save('c', 'trainer_card_enabled', 'false'), '1');
select pg_temp.is('2.4 hides a built-in stop', pg_temp.save('c', 'disabled_default_stamps', $q$array['Breakfast Quest']$q$), '1');
select pg_temp.is('2.5 hides a built-in coupon', pg_temp.save('c', 'disabled_default_coupons', 'array[1]'), '1');
select pg_temp.is('2.6 saving one thing leaves the others', pg_temp.sees('c', 'trainer_card_enabled') || pg_temp.sees('c', 'disabled_default_coupons'), 'false[1]');
select pg_temp.is('2.7 their partner sees their ranks', pg_temp.sees('d', 'trainer_config'), '{"tiers": [{"name": "Seed", "minXp": 0}]}');
select pg_temp.is('2.8 couple 1 sees no difference', pg_temp.sees('a', 'disabled_default_coupons') || pg_temp.sees('b', 'trainer_card_enabled'), '[3, 2]true');
select pg_temp.is('2.9 couple 1''s setter can change couple 1''s', pg_temp.save('a', 'disabled_default_coupons', 'array[4]'), '1');
select pg_temp.is('2.10 and couple 2 sees no difference', pg_temp.sees('d', 'disabled_default_coupons'), '[1]');
select pg_temp.is('2.11 someone with no partner has their own too', pg_temp.save('f', 'trainer_card_enabled', 'true'), '1');

-- ─── 3. nobody reaches another couple's ───
select pg_temp.refused('3.1 the partner cannot change the couple''s settings', pg_temp.rows_of('b', 'update couple_settings set trainer_card_enabled = false'));
select pg_temp.refused('3.2 nor file a row of their own', pg_temp.save('b', 'trainer_card_enabled', 'false'));
select pg_temp.refused('3.3 a stranger with an unused invite cannot save over couple 1', pg_temp.save('e', 'trainer_card_enabled', 'false', 'a'));
select pg_temp.refused('3.4 nor change every row at once', pg_temp.rows_of('e', 'update couple_settings set trainer_card_enabled = false'));
select pg_temp.is('3.5 nor read any of them', pg_temp.run('e', 'select count(*) from couple_settings'), '0');
select pg_temp.refused('3.6 one setter cannot save over another', pg_temp.save('c', 'trainer_card_enabled', 'false', 'a'));
select pg_temp.refused('3.7 nor hand their row to another couple', pg_temp.rows_of('c', format('update couple_settings set owner_id = %L', pg_temp.id('f'))));
select pg_temp.refused('3.8 a site owner cannot change a couple''s settings either', pg_temp.save('1+', 'trainer_card_enabled', 'false', 'a'));
select pg_temp.is('3.9 nor read them', pg_temp.run('1+', 'select count(*) from couple_settings'), '0');
select pg_temp.refused('3.10 a visitor reads nothing', pg_temp.run(null, 'select count(*) from couple_settings'));
select pg_temp.refused('3.11 a row cannot be deleted from the app', pg_temp.rows_of('a', 'delete from couple_settings'));
select pg_temp.refused('3.12 junk is refused', pg_temp.save('f', 'trainer_config', $q$'[1]'$q$));

-- ─── 4. the site lock: site owners, and only them ───
select pg_temp.is('4.1 a site owner in no couple turns it on', pg_temp.rows_of('1+', 'update global_admin_settings set site_lock_enabled = true, last_modified = now(), updated_at = now()'), '1');
select pg_temp.is('4.2 everyone can see that it is on', pg_temp.run(null, 'select site_lock_enabled from global_admin_settings'), 'true');
select pg_temp.is('4.3 a site owner who also set up a couple turns it off', pg_temp.rows_of('a+', 'update global_admin_settings set site_lock_enabled = false'), '1');
select pg_temp.refused('4.4 setting up a couple does not reach it: couple 2''s setter', pg_temp.rows_of('c', 'update global_admin_settings set site_lock_enabled = true'));
select pg_temp.refused('4.5 nor a brand new account with an invite', pg_temp.rows_of('e', 'update global_admin_settings set site_lock_enabled = true'));
select pg_temp.refused('4.6 nor couple 1''s own account without the role', pg_temp.rows_of('a', 'update global_admin_settings set site_lock_enabled = true'));
select pg_temp.refused('4.7 nor a partner', pg_temp.rows_of('b', 'update global_admin_settings set site_lock_enabled = true'));
select pg_temp.refused('4.8 nor a visitor', pg_temp.rows_of(null, 'update global_admin_settings set site_lock_enabled = true'));
select pg_temp.is('4.9 it is still off', (select site_lock_enabled::text from global_admin_settings), 'false');

-- ─── 5. and nothing but the lock ───
select pg_temp.refused('5.1 a site owner cannot hide stops for everyone', pg_temp.rows_of('1+', $q$update global_admin_settings set disabled_default_stamps = '{}'$q$));
select pg_temp.refused('5.2 nor coupons', pg_temp.rows_of('a+', $q$update global_admin_settings set disabled_default_coupons = '{1,2,3}'$q$));
select pg_temp.refused('5.3 nor switch the trainer card for everyone', pg_temp.rows_of('1+', 'update global_admin_settings set trainer_card_enabled = false'));
select pg_temp.refused('5.4 nor delete the site''s settings', pg_temp.rows_of('1+', 'delete from global_admin_settings'));
select pg_temp.refused('5.5 nor add another set', pg_temp.rows_of('1+', $q$insert into global_admin_settings (id) values ('two')$q$));
select pg_temp.refused('5.6 nor change ranks for everyone', pg_temp.rows_of('a+', $q$update trainer_card_config set content = '{}'$q$));
select pg_temp.refused('5.7 nor the starting Wrapped words', pg_temp.rows_of('1+', $q$update wrapped_template_copy set content = '{}'$q$));
select pg_temp.refused('5.8 nor put a diary card in front of every couple', pg_temp.rows_of('a+', format('insert into postcard_designs (created_by, name, shared) values (%L, ''x'', true)', pg_temp.id('a'))));
select pg_temp.is('5.9 a couple still adds a card of its own', pg_temp.rows_of('c', format('insert into postcard_designs (created_by, name) values (%L, ''x'')', pg_temp.id('c'))), '1');
select pg_temp.is('5.10 the starting Wrapped words can still be read', pg_temp.run(null, 'select count(*) from wrapped_template_copy'), '1');
select pg_temp.refused('5.11 the old shared ranks, with couple 1''s places in them, are no longer public', pg_temp.run(null, 'select count(*) from trainer_card_config'));
select pg_temp.is('5.12 nothing shared has changed', pg_temp.global_now(), (select g from was));

-- ─── 6. unlinking ───
select pg_temp.run('c', 'select unlink_couple()');
select pg_temp.is('6.1 the setter keeps their settings', pg_temp.sees('c', 'disabled_default_coupons'), '[1]');
select pg_temp.is('6.2 the other goes back to the standard ones', pg_temp.run('d', 'select my_couple_settings()::text'), null);

select case when ok then 'pass' else 'FAIL' end, name, case when ok then '' else '(got ' || coalesce(got, 'nothing') || ')' end from results order by n;
select count(*) filter (where ok), count(*) filter (where not ok) from results;
rollback;
