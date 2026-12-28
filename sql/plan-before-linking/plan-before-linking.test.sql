-- LOCAL ONLY. Written before the change. Run through run-local.sh; everything
-- happens as the signed-in person and is rolled back. a and b are a couple, a
-- set it up. e has an open invite. c, d, f and 1 have no partner.
begin;
\ir ../server-stamps/helpers.sql
create function pg_temp.plan(p_who text, p_id text, p_live boolean default false, p_couple uuid default null) returns text language sql as $$
  select pg_temp.run(p_who, format('insert into date_plans (id, user_id, couple_id, name, stop_order, is_live) values (%L, %L, %L, %L, %L, %L) returning id',
    p_id, pg_temp.id(p_who), p_couple, p_id || ' by ' || p_who, array['custom:s-' || p_who], p_live));
$$;
-- The plans on someone's screen, read as the site reads them.
create function pg_temp.plans(p_who text) returns text language sql as $$
  select coalesce(pg_temp.run(p_who, 'select string_agg(name || case when is_live then ''*'' else '''' end, '', '' order by name) from date_plans where case when current_couple_id() is null then couple_id is null and user_id = auth.uid() else couple_id = current_couple_id() end'), 'none');
$$;
create function pg_temp.stops(p_who text) returns text language sql as $$
  select coalesce(pg_temp.run(p_who, 'select string_agg(title, '', '' order by title) from custom_stamps where case when current_couple_id() is null then couple_id is null and user_id = auth.uid() else couple_id = current_couple_id() end'), 'none');
$$;
create function pg_temp.words(p_who text) returns text language sql as $$
  select coalesce(pg_temp.run(p_who, 'select content ->> ''t'' from couple_wrapped_copy where id = coalesce(''couple:'' || current_couple_id(), ''user:'' || auth.uid())'), 'none');
$$;
create function pg_temp.invite(p_who text) returns text language sql as $$ select pg_temp.run(p_who, 'select create_invite()') $$;
create function pg_temp.join_(p_who text, p_code text) returns text language sql as $$ select pg_temp.run(p_who, format('select redeem_invite(%L)', p_code)) $$;
-- The site's own save: its keys, and whose row it is, depend on being linked.
create function pg_temp.stop_by(p_who text, p_id text, p_title text) returns text language sql as $$
  select pg_temp.run(p_who, format('insert into custom_stamps (id, "time", title, user_id, location) values (%L, ''1:00PM'', %L, %L, ''{"latitude":3,"longitude":101,"radius":100}'') returning id', p_id, p_title, pg_temp.id(p_who)));
$$;
create function pg_temp.couples_of(p_who text) returns text language sql as $$
  select count(*)::text from couples where pg_temp.id(p_who) in (owner_id, partner_id);
$$;
update global_admin_settings set disabled_default_stamps = '{}';

-- ─── 1. planning with no partner ───
select pg_temp.stop_by('c', 's-c', 'C cafe');
select pg_temp.plan('c', 'original'), pg_temp.plan('c', 'plan-c', true);
select pg_temp.run('c', format('insert into couple_wrapped_copy (id, user_id, content) values (%L, %L, ''{"t":"C words"}'') returning id', 'user:' || pg_temp.id('c'), pg_temp.id('c')));
select pg_temp.run('c', format('insert into custom_coupons (id, title, user_id, required_stamps) values (''k-c'', ''C coupon'', %L, 1) returning id', pg_temp.id('c')));
select pg_temp.run('c', format('insert into custom_wrapped_slides (id, user_id, heading) values (''w-c'', %L, ''C slide'') returning id', pg_temp.id('c')));
select pg_temp.is('someone with no partner has their own stops', pg_temp.stops('c'), 'C cafe');
select pg_temp.is('and their own date plans', pg_temp.plans('c'), 'original by c, plan-c by c*');
select pg_temp.is('and can rename one', pg_temp.touched('c', 'update date_plans set name = ''original by c'' where id = ''original''')::text, '1');
select pg_temp.is('they collect a stop', pg_temp.collect('c', 'plan-c:1:00PM-C cafe'), 'collected');
select pg_temp.is('they can start it over', pg_temp.run('c', 'select reset_stamps(array[''plan-c:1:00PM-C cafe''])') || ' ' || pg_temp.see('c', 'plan-c:1:00PM-C cafe'), 'true open');
select pg_temp.collect('c', '1:00PM-C cafe', p_at => now()), pg_temp.collect('c', 'plan-c:1:00PM-C cafe', p_at => now());
select pg_temp.is('they spend a coupon', pg_temp.redeem('c', 'custom:k-c'), 'redeemed');
select pg_temp.is('and can un-spend it', pg_temp.j(pg_temp.run('c', 'select reset_coupons()')) ->> 'redeemedCouponIds', '[]');
select pg_temp.collect('f', '9:00 AM-Breakfast Quest', 3.12643, 101.46812);
select pg_temp.run('c', 'select reset_stamps(array[''9:00 AM-Breakfast Quest''])');
select pg_temp.is('starting over touches nobody else', pg_temp.see('f', '9:00 AM-Breakfast Quest'), 'collected');
select pg_temp.is('no one signed out can start over', left(pg_temp.run(null, 'select reset_stamps(array[''x''])'), 5), 'ERROR');
select pg_temp.is('nobody else sees their plans', pg_temp.plans('f') || pg_temp.plans('a'), 'nonenone');

-- ─── 2. the couple's partner still can't ───
select pg_temp.plan('a', 'pair-plan', true, pg_temp.pair());
select pg_temp.is('the partner reads the couple''s plan', pg_temp.plans('b'), 'pair-plan by a*');
select pg_temp.is('but can''t rename it', pg_temp.touched('b', 'update date_plans set name = ''x''')::text, '0');
select pg_temp.is('or add one', left(pg_temp.plan('b', 'sneaky', true, pg_temp.pair()), 5) || ' ' || pg_temp.plans('a'), 'ERROR pair-plan by a*');
select pg_temp.is('or pull it out of the couple', pg_temp.touched('b', 'update date_plans set couple_id = null') || ' ' || pg_temp.touched('b', format('update date_plans set user_id = %L', pg_temp.id('b'))), '0 0');
select pg_temp.is('or start over', pg_temp.run('b', 'select reset_stamps(array[''x''])') || coalesce(pg_temp.run('b', 'select reset_coupons()'), ' no'), 'false no');
select pg_temp.is('the owner can change it', pg_temp.touched('a', 'update date_plans set plan_date = ''2027-02-14''')::text, '1');
select pg_temp.is('and start over', pg_temp.run('a', 'select reset_stamps(array[''x''])'), 'true');
select pg_temp.is('a stranger can''t plant a plan in the couple', left(pg_temp.plan('f', 'planted', true, pg_temp.pair()), 5), 'ERROR');
select pg_temp.is('signed out, no plans', pg_temp.run(null, 'select count(*) from date_plans'), '0');

-- ─── 3. c plans, invites, and d (who planned too) joins ───
select pg_temp.stop_by('d', 's-d', 'D park');
select pg_temp.plan('d', 'original'), pg_temp.plan('d', 'plan-d', true);
insert into cafe_categories (name, slug, user_id) values ('C list', 'cafes', pg_temp.id('c')), ('D list', 'cafes', pg_temp.id('d'));
insert into cafe_places (category_id, name, user_id) select id, name || ' cafe', user_id from cafe_categories;
create temp table codes as select pg_temp.invite('c') as c, pg_temp.invite('d') as d, pg_temp.invite('e') as e;
select pg_temp.is('making a code changes nothing about their plan', pg_temp.plans('c') || ' / ' || pg_temp.stops('c'), 'original by c, plan-c by c* / C cafe');
select pg_temp.is('and they can still start over', pg_temp.run('c', 'select reset_stamps(array[''x''])'), 'true');
select pg_temp.is('d joins c', pg_temp.join_('d', (select c from codes)), 'linked');
select pg_temp.is('c still sees their plans, the same one live', pg_temp.plans('c'), 'original by c, plan-c by c*');
select pg_temp.is('d now sees them too', pg_temp.plans('d'), 'original by c, plan-c by c*');
select pg_temp.is('both see c''s stops', pg_temp.stops('c') || ' / ' || pg_temp.stops('d'), 'C cafe / C cafe');
select pg_temp.is('both see what c collected', pg_temp.see('c', 'plan-c:1:00PM-C cafe') || ' ' || pg_temp.see('d', 'plan-c:1:00PM-C cafe'), 'collected collected');
select pg_temp.is('both see c''s Wrapped words', pg_temp.words('c') || ' / ' || pg_temp.words('d'), 'C words / C words');
select pg_temp.is('and c''s coupon, slide and cafes came along', (select count(*)::text from custom_coupons where couple_id is not null and user_id = pg_temp.id('c')) || (select count(*) from custom_wrapped_slides where couple_id is not null and user_id = pg_temp.id('c')) || (select count(*) from cafe_places where couple_id is not null and user_id = pg_temp.id('c')), '111');
select pg_temp.is('c saves a plan from before, as the site does', pg_temp.touched('c', format(
  'insert into date_plans (id, user_id, couple_id, name, is_live) values (''plan-c'', %L, current_couple_id(), ''plan-c by c'', true) on conflict (couple_id, id) do update set name = excluded.name, user_id = excluded.user_id', pg_temp.id('c')))::text, '1');
select pg_temp.is('d collects at a stop c planned', pg_temp.collect('d', '1:00PM-C cafe'), 'collected');
select pg_temp.touched('c', format(
  'insert into date_plans (id, user_id, couple_id, name) values (''plan-c'', %L, null, ''late'') on conflict (user_id, id) do update set couple_id = excluded.couple_id, name = excluded.name', pg_temp.id('c')));
select pg_temp.is('a save that set off just before linking can''t pull the plan back out', pg_temp.plans('d'), 'original by c, plan-c by c*');
select pg_temp.is('d can''t change the plan', pg_temp.touched('d', 'update date_plans set name = ''x'' where couple_id is not null')::text, '0');
select pg_temp.is('d''s own plans are kept, out of sight', (select string_agg(name, ', ' order by name) from date_plans where user_id = pg_temp.id('d') and couple_id is null), 'original by d, plan-d by d');
select pg_temp.is('d''s own stops are gone, as before', (select count(*)::text from custom_stamps where user_id = pg_temp.id('d')), '0');

-- ─── 4. nobody ends up in two couples ───
select pg_temp.is('d''s own unused invite is gone', pg_temp.couples_of('d') || pg_temp.join_('1', (select d from codes)), '1not_found');
select pg_temp.is('d doesn''t count as someone who set a couple up', pg_temp.run('d', 'select is_pair_owner()'), 'false');
select pg_temp.is('and can''t give themselves coins', left(pg_temp.run('d', 'select grant_coins(5)'), 5), 'ERROR');
insert into couples (owner_id, invite_code, code_expires_at) values (pg_temp.id('b'), 'OLDONE', now() + interval '1 day');
select pg_temp.is('an old invite of someone already linked is refused', pg_temp.join_('1', 'OLDONE') || ' ' || (select couple_id = pg_temp.pair() from profiles where user_id = pg_temp.id('b')), 'already_used true');
select pg_temp.is('and the couple''s partner with an old invite still can''t start over', pg_temp.run('b', 'select reset_stamps(array[''x''])'), 'false');
select pg_temp.is('the other answers are the same', concat_ws(' ', pg_temp.join_('1', 'NOPE'), pg_temp.join_('e', (select e from codes)), pg_temp.join_('d', (select e from codes)), pg_temp.join_('1', (select c from codes))), 'not_found own_code already_linked already_used');
update couples set code_expires_at = now() - interval '1 minute' where owner_id = pg_temp.id('e');
select pg_temp.is('and so is expired', pg_temp.join_('1', (select e from codes)), 'expired');
delete from profiles where user_id = pg_temp.id('1');
select pg_temp.is('and no trainer card yet', pg_temp.join_('1', (select e from codes)), 'no_profile');
select pg_temp.is('typed loosely, a code still works', pg_temp.join_('f', lower(left(pg_temp.invite('e'), 3)) || '-' || substr(pg_temp.invite('e'), 4)), 'linked');

-- ─── 5. unlinking gives it all back ───
insert into couple_wrapped_copy (id, user_id, content) values ('user:' || pg_temp.id('c'), pg_temp.id('c'), '{"t":"left over"}') on conflict (id) do update set content = excluded.content;
select pg_temp.is('d can''t unlink', left(pg_temp.run('d', 'select unlink_couple()'), 5), 'ERROR');
select pg_temp.is('c unlinks', pg_temp.run('c', 'select unlink_couple()'), 'true');
select pg_temp.is('c has their plans back', pg_temp.plans('c') || ' / ' || pg_temp.stops('c'), 'original by c, plan-c by c* / C cafe');
select pg_temp.is('and their Wrapped words, the newest', pg_temp.words('c'), 'C words');
select pg_temp.is('d has their own plans', pg_temp.plans('d'), 'original by d, plan-d by d*');
select pg_temp.is('and c''s words don''t stay with d', pg_temp.words('d'), 'none');
select pg_temp.is('no plan is left pointing at a couple that is gone', (select count(*)::text from date_plans p where couple_id is not null and not exists (select 1 from couples c where c.id = p.couple_id)), '0');
select pg_temp.is('they can link again', pg_temp.join_('d', pg_temp.invite('c')) || ' ' || pg_temp.plans('d'), 'linked original by c, plan-c by c*');
select pg_temp.is('the first couple never moved', pg_temp.plans('b'), 'pair-plan by a*');
select pg_temp.is('the inside steps stay closed', concat_ws(' ', left(pg_temp.run('f', 'select runs_journey()'), 5), left(pg_temp.run('f', format('select adopt_owner_journey(%L, %L, %L)', pg_temp.pair(), pg_temp.id('f'), pg_temp.id('a'))), 5)), 'ERROR ERROR');

select case when ok then 'pass' else 'FAIL' end, name, case when ok then '' else '-> ' || coalesce(got, 'null') end from results order by n;
select count(*) filter (where ok), count(*) filter (where not ok) from results;
rollback;
