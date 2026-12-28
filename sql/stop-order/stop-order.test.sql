-- Tests for the order the database puts a journey's stops in. Written before
-- the change. Run by run-local.sh on a throwaway database, after the server-drops
-- harness. The site sorts the same way (src/utils/stopTime.ts), and the stop the
-- database thinks is last is the one that always gives a rare.
\set QUIET on
\pset format unaligned
\pset tuples_only on
\pset fieldsep ' '
begin;
create temp table results (n serial, ok boolean, name text, got text, wanted text);
create function pg_temp.is(p_name text, p_got text, p_want text) returns void language sql as $$
  insert into results (ok, name, got, wanted) values (p_got is not distinct from p_want, p_name, p_got, p_want);
$$;
create function pg_temp.minutes(p text) returns integer language plpgsql as $$
begin return stop_minutes(p); exception when undefined_function then return -999; end $$;

-- The same list as src/utils/stopTime.check.ts.
create temp table times (said text, minutes integer);
insert into times values
  ('9:00 AM', 540),
  ('10:30 am', 630),
  ('1:15PM', 795),
  ('7:50pm', 1190),
  ('12:30PM', 750),
  ('8PM+', 1200),
  ('8.45 p.m.', 1245),
  ('19:30', 1170),
  ('12:00AM', 1440),
  ('1:30 AM', 1530),
  ('4:59 AM', 1739),
  ('5:00 AM', 300),
  ('2:00PM - 4:00PM', 840),
  ('9:00 PM', 1260),
  ('9:00 PM', 1260),
  ('8PM晚上', 1200),
  ('8PMé', 1200),
  ('13:00 PM', null),
  ('8 pmx', null),
  ('25:00', null),
  ('10:75', null),
  ('7', null),
  ('After Dinner', null),
  ('(Optional)', null),
  ('???', null),
  ('OR', null),
  ('', null);
select pg_temp.is('reads ' || said, pg_temp.minutes(said)::text, minutes::text) from times;

-- The harness's person with no partner, and no order chosen.
update global_admin_settings set disabled_default_stamps = '{}';
create function pg_temp.stop(p_n int, p_time text, p_hidden boolean default false) returns void language sql as $$
  insert into custom_stamps (id, "time", title, user_id, location, hidden, created_at)
  values ('so' || p_n, p_time, 'Own ' || p_n, 'ffffffff-0000-0000-0000-000000000000', '{"latitude":3,"longitude":101,"radius":100}', p_hidden, '2026-01-01'::timestamptz + p_n * interval '1 minute');
$$;
create function pg_temp.journey() returns text language plpgsql as $$
declare v text; begin
  perform set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000000","role":"authenticated"}', true);
  select string_agg(split_part(source, '-', 1), ' | ' order by idx) || ' / ' || string_agg(title, '') filter (where is_last) into v from my_drop_stops();
  return v;
end $$;

select pg_temp.is('the built-in stops alone are as they were', pg_temp.journey(), '9:00 AM | 11:00 AM | 1:00 PM | 3:30 PM | 6:00 PM | 9:00 PM / Starlight Banquet');
select pg_temp.stop(0, '4:30PM');
select pg_temp.stop(1, 'OR');
select pg_temp.stop(2, '3:00PM');
select pg_temp.stop(3, 'AFTER EAT');
select pg_temp.stop(4, '8PM+');
select pg_temp.stop(5, 'After Dinner');
select pg_temp.is('their own stops go in by time, and untimed ones stay behind the one before', pg_temp.journey(),
  '9:00 AM | 11:00 AM | 1:00 PM | 3:00PM | AFTER EAT | 3:30 PM | 4:30PM | OR | 6:00 PM | 8PM+ | After Dinner | 9:00 PM / Starlight Banquet');
select pg_temp.stop(6, '12:00AM');
select pg_temp.is('midnight is the end of the date, so it is the rare', pg_temp.journey(),
  '9:00 AM | 11:00 AM | 1:00 PM | 3:00PM | AFTER EAT | 3:30 PM | 4:30PM | OR | 6:00 PM | 8PM+ | After Dinner | 9:00 PM | 12:00AM / Own 6');
update custom_stamps set hidden = true where id in ('so6', 'so2');
select pg_temp.is('a hidden stop leaves no gap', pg_temp.journey(),
  '9:00 AM | 11:00 AM | 1:00 PM | 3:30 PM | 4:30PM | OR | AFTER EAT | 6:00 PM | 8PM+ | After Dinner | 9:00 PM / Starlight Banquet');
insert into date_plans (id, user_id, is_live, stop_order, disabled_defaults) values ('mine', 'ffffffff-0000-0000-0000-000000000000', true,
  array['custom:so4', 'default:Starlight Banquet', 'custom:so0'], array['Breakfast Quest', 'Flower Gathering', 'Feast Time', 'Memory Capture']);
select pg_temp.is('an order the owner chose is kept, and later stops go last', (select string_agg(title, ' | ' order by idx) from (select * from my_drop_stops()) s),
  'Own 4 | Starlight Banquet | Own 0 | Melody Hour | Own 1 | Own 3 | Own 5');
select pg_temp.is('nobody can call the inside steps', (has_function_privilege('authenticated', 'public.my_drop_stops()', 'execute')
  or coalesce((select has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute') from pg_proc p where p.proname = 'stop_minutes'), true))::text, 'false');

select case when ok then 'pass' else 'FAIL' end, name || case when ok then '' else ': got ' || coalesce(got, 'nothing') || ', wanted ' || coalesce(wanted, 'nothing') end from results order by n;
select count(*) filter (where ok), count(*) filter (where not ok) from results;
rollback;
