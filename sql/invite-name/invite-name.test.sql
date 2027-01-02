-- LOCAL ONLY. Written before the change. Run through run-local.sh; everything
-- happens as the signed-in person and is rolled back. a and b are a couple, a
-- set it up. c, d and f have no partner.
begin;
\ir ../server-stamps/helpers.sql
create function pg_temp.from_(p_who text, p_code text) returns text language sql as $$
  select coalesce(pg_temp.run(p_who, format('select invite_from(%L)', p_code)), 'nobody');
$$;
update profiles set display_name = '  Aina   binti Rahman ' where user_id = pg_temp.id('c');
create temp table codes as select pg_temp.run('c', 'select create_invite()') as c;

select pg_temp.is('whoever holds the code sees the first name, and only that', pg_temp.from_('d', (select c from codes)), 'Aina');
select pg_temp.is('typed with a dash, in small letters', pg_temp.from_('d', (select lower(left(c, 3) || '-' || right(c, 3)) from codes)), 'Aina');
select pg_temp.is('signed out, refused', pg_temp.from_(null, (select c from codes)), 'ERROR permission denied for function invite_from');
select pg_temp.is('a code that isn''t one, nothing', pg_temp.from_('d', 'ZZZ999'), 'nobody');
select pg_temp.is('no code, nothing', pg_temp.from_('d', null) || pg_temp.from_('d', '') || pg_temp.from_('d', '%'), 'nobodynobodynobody');
select pg_temp.is('their own code, nothing', pg_temp.from_('c', (select c from codes)), 'nobody');
select pg_temp.is('a code already used, nothing', pg_temp.from_('d', 'COUPL1'), 'nobody');
select pg_temp.is('looking links nobody', (select count(*)::text from couples where partner_id = pg_temp.id('d')), '0');
update couples set code_expires_at = now() - interval '1 second' where owner_id = pg_temp.id('c');
select pg_temp.is('an expired code, nothing', pg_temp.from_('d', (select c from codes)), 'nobody');
update couples set code_expires_at = now() + interval '1 day' where owner_id = pg_temp.id('c');
update profiles set couple_id = pg_temp.pair() where user_id = pg_temp.id('c');
select pg_temp.is('someone who has joined another couple since, nothing', pg_temp.from_('d', (select c from codes)), 'nobody');
update profiles set couple_id = null where user_id = pg_temp.id('c');
select pg_temp.is('the code still links them afterwards', pg_temp.run('d', format('select redeem_invite(%L)', (select c from codes))), 'linked');

select case when ok then 'pass' else 'FAIL' end, name, case when ok then '' else '-> ' || coalesce(got, 'null') end from results order by n;
select count(*) filter (where ok), count(*) filter (where not ok) from results;
rollback;
