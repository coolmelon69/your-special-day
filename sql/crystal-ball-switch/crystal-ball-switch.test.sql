-- LOCAL ONLY. Test cases for the crystal ball switch, written before the change:
--   it starts on, everyone can read it, and only a site owner can change it.
-- Run through run-local.sh. Everything happens as the signed-in person, through
-- the same rules the app meets, and is rolled back.
--
-- a set up couple 1, b is their partner. c has no partner. e made an invite
-- nobody used, which any new account can do.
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
create temp table was as select site_lock_enabled, trainer_card_enabled, disabled_default_stamps, disabled_default_coupons, hero_copy from global_admin_settings;

-- ─── 1. nothing changes on the day it goes in ───
select pg_temp.is('1.1 it starts on, for a visitor', pg_temp.run(null, 'select crystal_ball_enabled from global_admin_settings'), 'true');
select pg_temp.is('1.2 and for someone signed in', pg_temp.run('b', 'select crystal_ball_enabled from global_admin_settings'), 'true');

-- ─── 2. a site owner works it ───
select pg_temp.is('2.1 a site owner in no couple turns it off', pg_temp.rows_of('1+', 'update global_admin_settings set crystal_ball_enabled = false, last_modified = now(), updated_at = now()'), '1');
select pg_temp.is('2.2 a visitor sees that it is off', pg_temp.run(null, 'select crystal_ball_enabled from global_admin_settings'), 'false');
select pg_temp.is('2.3 so does a partner', pg_temp.run('b', 'select crystal_ball_enabled from global_admin_settings'), 'false');
select pg_temp.is('2.4 a site owner who also set up a couple turns it on', pg_temp.rows_of('a+', 'update global_admin_settings set crystal_ball_enabled = true'), '1');
select pg_temp.is('2.5 it is on again', pg_temp.run(null, 'select crystal_ball_enabled from global_admin_settings'), 'true');

-- ─── 3. nobody else does ───
select pg_temp.refused('3.1 not whoever set up a couple', pg_temp.rows_of('a', 'update global_admin_settings set crystal_ball_enabled = false'));
select pg_temp.refused('3.2 nor their partner', pg_temp.rows_of('b', 'update global_admin_settings set crystal_ball_enabled = false'));
select pg_temp.refused('3.3 nor someone with no partner', pg_temp.rows_of('c', 'update global_admin_settings set crystal_ball_enabled = false'));
do $$ begin perform pg_temp.run('e', 'select create_invite()'); end $$;
select pg_temp.refused('3.4 nor a new account with an invite', pg_temp.rows_of('e', 'update global_admin_settings set crystal_ball_enabled = false'));
select pg_temp.refused('3.5 nor a visitor', pg_temp.rows_of(null, 'update global_admin_settings set crystal_ball_enabled = false'));
select pg_temp.is('3.6 it is still on', pg_temp.run('b', 'select crystal_ball_enabled from global_admin_settings'), 'true');

-- ─── 4. always yes or no, and nothing else in the row opened up ───
select pg_temp.refused('4.1 it can''t be left blank', pg_temp.rows_of('1+', 'update global_admin_settings set crystal_ball_enabled = null'));
select pg_temp.is('4.2 the lock still works', pg_temp.rows_of('1+', 'update global_admin_settings set site_lock_enabled = site_lock_enabled'), '1');
select pg_temp.refused('4.3 a site owner still can''t hide stops for everyone', pg_temp.rows_of('1+', $q$update global_admin_settings set disabled_default_stamps = '{}'$q$));
select pg_temp.refused('4.4 nor switch every trainer card', pg_temp.rows_of('1+', 'update global_admin_settings set trainer_card_enabled = false'));
select pg_temp.refused('4.5 nor delete the row', pg_temp.rows_of('1+', 'delete from global_admin_settings'));
select pg_temp.refused('4.6 nor add another', pg_temp.rows_of('1+', $q$insert into global_admin_settings (id) values ('two')$q$));
select pg_temp.is('4.7 everything else in the row is as it was',
  (select ((g.site_lock_enabled, g.trainer_card_enabled, g.disabled_default_stamps, g.disabled_default_coupons, g.hero_copy) is not distinct from (w.site_lock_enabled, w.trainer_card_enabled, w.disabled_default_stamps, w.disabled_default_coupons, w.hero_copy))::text from global_admin_settings g, was w), 'true');

select case when ok then 'pass' else 'FAIL' end, name, case when ok then '' else coalesce('got ' || got, 'got nothing') end from results order by n;
select count(*) filter (where ok), count(*) filter (where not ok) from results;
rollback;
