-- LOCAL ONLY. Written before the change. Run through run-local.sh; everything
-- happens as the signed-in person, through what the site can call, and is
-- rolled back.
begin;
\ir helpers.sql

update global_admin_settings set disabled_default_stamps = '{}';
insert into couple_settings (owner_id, disabled_default_stamps, disabled_default_coupons) values
  (pg_temp.id('a'), array['Breakfast Quest','Flower Gathering','Feast Time','Memory Capture','Melody Hour','Starlight Banquet'], '{1,2,3}');
select pg_temp.stop('s1', '10:30AM', 'Skytrex', 'a', pg_temp.pair(), 1);
select pg_temp.stop('s2', '12:30PM', 'River', 'a', pg_temp.pair(), 2);
select pg_temp.stop('s3', '2:00PM', 'Prayer', 'a', pg_temp.pair(), 3, false);
select pg_temp.stop('s4', '3:00PM', 'Pulled', 'a', pg_temp.pair(), 4, true, true);
select pg_temp.stop('s5', '7:00PM', 'Barbecue', 'a', pg_temp.pair(), 5);
select pg_temp.stop('s6', '8:00PM', 'Walk', 'b', pg_temp.pair(), 6);
select pg_temp.stop('f1', '1:00PM', 'Solo cafe', 'f', null, 1);
select pg_temp.stop('f2', '2:00PM', 'Solo park', 'f', null, 2);
select pg_temp.stop('e1', '1:00PM', 'Waiting cafe', 'e', null, 1);
select pg_temp.coupon('k1', 'a', pg_temp.pair(), 1);
select pg_temp.coupon('k2', 'a', pg_temp.pair(), 2, 100);
select pg_temp.coupon('kh', 'a', pg_temp.pair(), 0, 0, true);
select pg_temp.coupon('q1', 'f', null, 1);
select pg_temp.coupon('q2', 'f', null, 2);
-- As it is live: b once made an invite of their own that nobody used, and then joined a.
insert into couples (owner_id, invite_code, code_expires_at) values (pg_temp.id('b'), 'UNUSED', now());
insert into stamps_progress (user_id, couple_id, stamp_key, is_past, updated_at) values
  (pg_temp.id('f'), null, '1:00PM-Solo cafe', false, '2026-01-01'), (pg_temp.id('a'), pg_temp.pair(), '10:30AM-Skytrex', false, '2026-01-01');
insert into coupon_achievements (user_id, couple_id, redeemed_coupon_ids) values (pg_temp.id('1'), null, '[1]'), (pg_temp.id('c'), null, '[1]');

-- ─── 1. nobody marks a stamp by writing to the table ───
select pg_temp.touched('f', 'update stamps_progress set is_past = true, checked_at = now() where stamp_key = ''1:00PM-Solo cafe''');
select pg_temp.is('the tester''s PATCH no longer collects a stamp', pg_temp.see('f', '1:00PM-Solo cafe'), 'open');
select pg_temp.touched('f', format('insert into stamps_progress (user_id, stamp_key, is_past) values (%L, ''2:00PM-Solo park'', true)', pg_temp.id('f')));
select pg_temp.is('nor does adding a collected row', pg_temp.see('f', '2:00PM-Solo park'), 'none');
select pg_temp.touched('b', 'update stamps_progress set is_past = true where stamp_key = ''10:30AM-Skytrex''');
select pg_temp.is('a partner can''t either', pg_temp.see('b', '10:30AM-Skytrex'), 'open');
select pg_temp.is('nor the owner', pg_temp.touched('a', 'update stamps_progress set is_past = true')::text, '0');
select pg_temp.is('nobody deletes stamps directly', (pg_temp.touched('f', 'delete from stamps_progress') + pg_temp.touched('b', 'delete from stamps_progress'))::text, '0');
select pg_temp.touched('f', format('insert into stamps_progress (user_id, couple_id, stamp_key) values (%L, %L, ''planted'')', pg_temp.id('f'), pg_temp.pair()));
select pg_temp.is('a stranger can''t plant a row in a couple''s journey', pg_temp.see('a', 'planted'), 'none');

-- ─── 2. collecting, at the place ───
select pg_temp.is('at the stop, it is collected', pg_temp.collect('b', '10:30AM-Skytrex'), 'collected');
select pg_temp.is('and the other partner sees it', pg_temp.see('a', '10:30AM-Skytrex'), 'collected');
select pg_temp.is('from home, it isn''t', pg_temp.collect('b', '12:30PM-River', 3.2, 101.5) || ' ' || pg_temp.see('b', '12:30PM-River'), 'too_far none');
select pg_temp.is('90 m away is inside the 100 m circle', pg_temp.collect('b', '12:30PM-River', 3.00081, 101), 'collected');
select pg_temp.is('130 m away is outside it', pg_temp.collect('b', '7:00PM-Barbecue', 3.00117, 101), 'too_far');
select pg_temp.is('without a place, it isn''t collected', pg_temp.collect('b', '7:00PM-Barbecue', null, null) || pg_temp.collect('b', '7:00PM-Barbecue', 3, null), 'no_placeno_place');
select pg_temp.is('nonsense numbers don''t get round it', pg_temp.collect('b', '7:00PM-Barbecue', 'NaN', 'NaN'), 'too_far');
select pg_temp.is('a stop with no set place needs none', pg_temp.collect('a', '2:00PM-Prayer', null, null), 'collected');
select pg_temp.is('a made-up stop is refused', pg_temp.collect('b', 'made up') || pg_temp.collect('b', '') || pg_temp.collect('b', null), 'unknown_stopunknown_stopunknown_stop');
select pg_temp.is('so is another couple''s stop', pg_temp.collect('f', '10:30AM-Skytrex'), 'unknown_stop');
select pg_temp.is('someone with no partner collects their own', pg_temp.collect('f', '1:00PM-Solo cafe') || ' ' || pg_temp.see('f', '1:00PM-Solo cafe'), 'collected collected');
select pg_temp.is('a built-in stop has its own place', pg_temp.collect('f', '9:00 AM-Breakfast Quest', 3.12643, 101.46812) || ' ' || pg_temp.collect('f', '11:00 AM-Flower Gathering'), 'collected too_far');
delete from profiles where user_id = pg_temp.id('d');
select pg_temp.is('so does someone with no trainer card yet', pg_temp.collect('d', '9:00 AM-Breakfast Quest', 3.12643, 101.46812), 'collected');
select pg_temp.ok('the place is not kept anywhere', not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('stamps_progress', 'profiles') and column_name ~ 'lat|lng|long|place'));

-- ─── 3. two phones, and a phone that was offline ───
update stamps_progress set checked_at = '2026-05-01 10:00+00', image_url = 'a/one.jpg' where stamp_key = '10:30AM-Skytrex';
select pg_temp.collect('b', '10:30AM-Skytrex', p_at => '2026-05-01 11:00+00', p_image => 'b/two.jpg');
select pg_temp.is('collected twice, the first time and photo stay', (select checked_at = '2026-05-01 10:00+00' and image_url = 'a/one.jpg' from stamps_progress where stamp_key = '10:30AM-Skytrex')::text, 'true');
select pg_temp.collect('b', '10:30AM-Skytrex', p_at => '2026-05-01 09:00+00');
select pg_temp.is('an earlier time from an offline phone wins', (select checked_at = '2026-05-01 09:00+00' from stamps_progress where stamp_key = '10:30AM-Skytrex')::text, 'true');
select pg_temp.collect('b', '12:30PM-River', p_image => 'b/two.jpg');
select pg_temp.is('a photo is added where there was none', (select image_url from stamps_progress where stamp_key = '12:30PM-River'), 'b/two.jpg');
select pg_temp.collect('b', '7:00PM-Barbecue', p_at => now() + interval '3 years');
select pg_temp.is('a time in the future becomes now', (select checked_at <= now() from stamps_progress where stamp_key = '7:00PM-Barbecue')::text, 'true');
select pg_temp.collect('a', '7:00PM-Barbecue', p_next => '8:00PM-Walk');
select pg_temp.is('the next stop lights up, uncollected', (select is_active::text || is_past from stamps_progress where stamp_key = '8:00PM-Walk'), 'truefalse');
select pg_temp.is('and one collected there earlier while offline still counts', pg_temp.collect('b', '8:00PM-Walk', p_at => now() - interval '2 hours'), 'collected');
select pg_temp.collect('a', '7:00PM-Barbecue', p_next => '8:00PM-Walk');
select pg_temp.is('lighting up never un-collects', pg_temp.see('a', '8:00PM-Walk'), 'collected');
select pg_temp.collect('a', '7:00PM-Barbecue', p_next => 'made up');
select pg_temp.is('a made-up next stop leaves no row', pg_temp.see('a', 'made up'), 'none');

-- ─── 4. date plans ───
insert into date_plans (id, user_id, couple_id, is_live) values ('plan-one', pg_temp.id('a'), pg_temp.pair(), true), ('plan-two', pg_temp.id('a'), pg_temp.pair(), false);
select pg_temp.is('a stop in the live plan', pg_temp.collect('b', 'plan-one:12:30PM-River'), 'collected');
select pg_temp.is('a stop collected before the plan was switched still lands', pg_temp.collect('b', 'plan-two:12:30PM-River'), 'collected');
select pg_temp.is('and still needs the place', pg_temp.collect('b', 'plan-two:10:30AM-Skytrex', 4, 102), 'too_far');
select pg_temp.is('another couple''s plan is refused', pg_temp.collect('f', 'plan-one:1:00PM-Solo cafe'), 'unknown_stop');
delete from date_plans;

-- ─── 5. photos ───
select pg_temp.run('f', 'select set_stamp_photo(''2:00PM-Solo park'', ''f/p.jpg'', true)');
select pg_temp.is('a photo before collecting is kept, and collects nothing', pg_temp.see('f', '2:00PM-Solo park') || ' ' || (select image_url || is_active from stamps_progress where stamp_key = '2:00PM-Solo park'), 'open f/p.jpgtrue');
select pg_temp.is('and doesn''t block an earlier offline stamp', pg_temp.collect('f', '2:00PM-Solo park', p_at => now() - interval '1 hour'), 'collected');
select pg_temp.run('f', 'select set_stamp_photo(''2:00PM-Solo park'', ''f/other.jpg'')');
select pg_temp.is('the first photo stays', (select image_url from stamps_progress where stamp_key = '2:00PM-Solo park'), 'f/p.jpg');
select pg_temp.is('a made-up stop gets no photo', pg_temp.run('f', 'select set_stamp_photo(''made up'', ''f/p.jpg'')') || pg_temp.see('f', 'made up'), 'falsenone');

-- ─── 6. coupons ───
select pg_temp.touched('1', 'update coupon_achievements set redeemed_coupon_ids = ''[]''');
select pg_temp.is('the tester''s PATCH no longer un-spends a coupon', pg_temp.spent('1'), '[1]');
select pg_temp.is('nobody writes the coupon list directly', (pg_temp.touched('1', 'delete from coupon_achievements') + pg_temp.touched('a', format('insert into coupon_achievements (user_id, couple_id, redeemed_coupon_ids) values (%L, %L, ''[9]'')', pg_temp.id('a'), pg_temp.pair())))::text, '0');
select pg_temp.is('a stranger can''t move their list into a couple', pg_temp.touched('c', format('update coupon_achievements set couple_id = %L', pg_temp.pair()))::text, '0');
update stamps_progress set is_past = false where couple_id = pg_temp.pair() and stamp_key <> '10:30AM-Skytrex';
select pg_temp.is('a coupon that needs more stamps is refused', pg_temp.redeem('b', 'custom:k2'), 'not_enough_stamps');
select pg_temp.is('and costs nothing', (select coins::text from profiles where user_id = pg_temp.id('b')), '500');
select pg_temp.is('one with enough stamps is spent, whoever collected them', pg_temp.redeem('b', 'custom:k1', 1), 'redeemed');
select pg_temp.is('a total made up by the browser earns no badge', (select (achievements_unlocked ? 'coupon-master')::text from coupon_achievements where couple_id = pg_temp.pair()), 'false');
update stamps_progress set is_past = true, checked_at = now() where stamp_key = '3:00PM-Pulled' or stamp_key = 'made up';
insert into stamps_progress (user_id, couple_id, stamp_key, is_past) values (pg_temp.id('a'), pg_temp.pair(), '3:00PM-Pulled', true), (pg_temp.id('a'), pg_temp.pair(), 'old-plan:12:30PM-River', true);
select pg_temp.is('stamps off today''s journey don''t count', pg_temp.redeem('b', 'custom:k2'), 'not_enough_stamps');
select pg_temp.collect('a', '12:30PM-River', p_at => now());
select pg_temp.is('with the second stamp it is spent', pg_temp.redeem('b', 'custom:k2'), 'redeemed');
select pg_temp.is('and its coins are taken', (select coins::text from profiles where user_id = pg_temp.id('b')), '400');
select pg_temp.is('trying again says so', pg_temp.redeem('b', 'custom:k2'), 'already');
select pg_temp.is('and takes nothing more', (select coins::text from profiles where user_id = pg_temp.id('b')), '400');
select pg_temp.is('every coupon in the book spent earns the badge', (select (achievements_unlocked ? 'coupon-master')::text from coupon_achievements where couple_id = pg_temp.pair()), 'true');
select pg_temp.is('a hidden coupon isn''t in the book', pg_temp.redeem('b', 'custom:kh') || pg_temp.redeem('b', 'default:1'), 'unknown_couponunknown_coupon');
select pg_temp.is('a built-in one that is showing works', pg_temp.redeem('f', 'default:1') || pg_temp.redeem('f', 'default:2'), 'redeemedunknown_coupon');
select pg_temp.is('and still needs its stamp', pg_temp.redeem('c', 'custom:q1') || pg_temp.redeem('e', 'default:1'), 'unknown_couponnot_enough_stamps');
select pg_temp.is('the site may leave the total out', pg_temp.j(pg_temp.run('f', 'select redeem_coupon(''custom:q1'')')) ->> 'status', 'redeemed');

-- ─── 7. starting over is the owner's ───
select pg_temp.is('a partner can''t reset stamps', pg_temp.run('b', 'select reset_stamps(array[''10:30AM-Skytrex''])') || pg_temp.see('b', '10:30AM-Skytrex'), 'falsecollected');
select pg_temp.is('nor un-spend coupons', coalesce(pg_temp.run('b', 'select reset_coupons()'), 'no'), 'no');
select pg_temp.is('someone who never set up a couple can''t un-spend theirs', coalesce(pg_temp.run('1', 'select reset_coupons()'), 'no') || pg_temp.spent('1'), 'no[1]');
select pg_temp.is('nor reset stamps', pg_temp.run('f', 'select reset_stamps(array[''1:00PM-Solo cafe''])') || pg_temp.see('f', '1:00PM-Solo cafe'), 'falsecollected');
select pg_temp.is('the owner un-spends one coupon', (pg_temp.j(pg_temp.run('a', 'select reset_coupons(array[coupon_number(''k1'')])')) -> 'redeemedCouponIds' = jsonb_build_array(coupon_number('k2')))::text, 'true');
select pg_temp.is('and the badges stay', (select jsonb_array_length(achievements_unlocked)::text from coupon_achievements where couple_id = pg_temp.pair()), '2');
select pg_temp.is('or all of them, badges too', pg_temp.j(pg_temp.run('a', 'select reset_coupons(null, true)'))::text, '{"redeemedCouponIds": [], "achievementsUnlocked": [], "achievementTimestamps": {}}');
select pg_temp.is('only their own', pg_temp.spent('1'), '[1]');
select pg_temp.run('a', 'select reset_stamps(array[''10:30AM-Skytrex'', ''12:30PM-River''], ''12:30PM-River'')');
select pg_temp.is('the owner resets stamps and says which is next', (select string_agg(stamp_key || is_past || is_active || (checked_at is null) || (image_url is null), ' ' order by stamp_key) from stamps_progress where stamp_key in ('10:30AM-Skytrex', '12:30PM-River')), '10:30AM-Skytrexfalsefalsetruetrue 12:30PM-Riverfalsetruetruetrue');
select pg_temp.is('a stamp collected offline before the reset stays reset', pg_temp.collect('b', '10:30AM-Skytrex', p_at => now() - interval '1 hour') || pg_temp.see('b', '10:30AM-Skytrex'), 'resetopen');
select pg_temp.is('one collected after it counts', pg_temp.collect('b', '10:30AM-Skytrex', p_at => clock_timestamp()), 'collected');
select pg_temp.is('resets stay inside the couple', pg_temp.run('a', 'select reset_stamps(array[''1:00PM-Solo cafe''])') || pg_temp.see('f', '1:00PM-Solo cafe'), 'truecollected');
select pg_temp.collect('e', '1:00PM-Waiting cafe');
select pg_temp.is('whoever made an invite can, before anyone joins', pg_temp.run('e', 'select reset_stamps(array[''1:00PM-Waiting cafe''])') || pg_temp.see('e', '1:00PM-Waiting cafe'), 'trueopen');

-- ─── 8. the stops, coupons and settings are the owner's ───
select pg_temp.is('a partner can''t change a stop', pg_temp.touched('b', 'update custom_stamps set location = null')::text, '0');
select pg_temp.is('not even one they once added', pg_temp.touched('b', 'update custom_stamps set title = ''x'' where id = ''s6''')::text, '0');
select pg_temp.is('nor add one', pg_temp.touched('b', format('insert into custom_stamps (id, "time", title, user_id, couple_id) values (''n1'', ''1'', ''n'', %L, %L)', pg_temp.id('b'), pg_temp.pair()))::text, '0');
select pg_temp.is('nor delete one', pg_temp.touched('b', 'delete from custom_stamps')::text, '0');
select pg_temp.is('a partner can''t make a coupon free, add or delete one', (pg_temp.touched('b', 'update custom_coupons set price_coins = 0') + pg_temp.touched('b', 'delete from custom_coupons') + pg_temp.touched('b', format('insert into custom_coupons (id, title, user_id, couple_id) values (''n1'', ''n'', %L, %L)', pg_temp.id('b'), pg_temp.pair())))::text, '0');
select pg_temp.is('nor write the couple''s settings', pg_temp.touched('b', format('insert into admin_settings (user_id, couple_id) values (%L, %L)', pg_temp.id('b'), pg_temp.pair()))::text, '0');
select pg_temp.is('a partner still reads all three', pg_temp.run('b', 'select (select count(*) from custom_stamps) || '' '' || (select count(*) from custom_coupons)'), '6 3');
-- The upsert the admin page sends: every column, over a stop the partner once added too.
select pg_temp.is('the owner changes and adds stops', pg_temp.touched('a', format('insert into custom_stamps (id, "time", title, description, sprite, user_id, couple_id) values (''s6'', ''8:00PM'', ''Walk'', ''new'', ''x'', %1$L, %2$L), (''s7'', ''9:00PM'', ''Home'', ''x'', ''x'', %1$L, %2$L) on conflict (couple_id, id) do update set description = excluded.description, user_id = excluded.user_id, couple_id = excluded.couple_id', pg_temp.id('a'), pg_temp.pair()))::text, '2');
select pg_temp.is('and coupons and settings', (pg_temp.touched('a', 'update custom_coupons set price_coins = 5 where id = ''k2''') + pg_temp.touched('a', format('insert into admin_settings (user_id, couple_id) values (%L, %L)', pg_temp.id('a'), pg_temp.pair())) + pg_temp.touched('a', 'delete from custom_stamps where id = ''s7'''))::text, '3');
select pg_temp.is('people with no partner keep their own', (pg_temp.touched('f', 'update custom_stamps set title = ''Solo cafe 2'' where id = ''f1''') + pg_temp.touched('f', format('insert into custom_coupons (id, title, user_id) values (''q3'', ''n'', %L)', pg_temp.id('f'))) + pg_temp.touched('f', format('insert into admin_settings (user_id) values (%L)', pg_temp.id('f'))) + pg_temp.touched('f', 'delete from custom_coupons where id = ''q3'''))::text, '4');
select pg_temp.is('but can''t give a row to a couple they aren''t in', (pg_temp.touched('f', format('update custom_stamps set couple_id = %L', pg_temp.pair())) + pg_temp.touched('f', format('update custom_coupons set couple_id = %L', pg_temp.pair())) + pg_temp.touched('f', format('update admin_settings set couple_id = %L', pg_temp.pair())) + pg_temp.touched('f', format('insert into custom_stamps (id, "time", title, user_id, couple_id) values (''p1'', ''1'', ''n'', %L, %L)', pg_temp.id('f'), pg_temp.pair())))::text, '0');
select pg_temp.is('nor write one in someone else''s name', pg_temp.touched('a', format('insert into custom_stamps (id, "time", title, user_id, couple_id) values (''p2'', ''1'', ''n'', %L, %L)', pg_temp.id('f'), pg_temp.pair()))::text, '0');

-- ─── 9. the rest still works, and nobody gets round it ───
select pg_temp.is('a stop still gives its item', pg_temp.j(pg_temp.run('b', 'select claim_drop(''12:30PM-River'')')) ->> 'new', 'true');
select pg_temp.ok('the inside steps can''t be called', bool_and(pg_temp.run('f', q) like 'ERROR permission denied%'), string_agg(pg_temp.run('f', q), ' | '))
  from unnest(array['select count(*) from my_stop_places(''x'')', 'select my_stamp_count()', 'select runs_journey()']) q;
select pg_temp.ok('signed out, nothing can', bool_and(pg_temp.run(null, q) like 'ERROR permission denied%'), string_agg(pg_temp.run(null, q), ' | '))
  from unnest(array['select collect_stamp(''x'', now(), 1, 1, null, null)', 'select set_stamp_photo(''x'', ''y'')', 'select reset_stamps(array[''x''])', 'select reset_coupons()', 'select redeem_coupon(''default:1'')']) q;

select case when ok then 'pass  ' else 'FAIL  ' end || name || case when ok then '' else '   (got ' || coalesce(left(got, 150), 'nothing') || ')' end as "check" from results order by n;
select count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail from results;
rollback;
