-- LOCAL ONLY. Run between the two steps: the site that is live before this
-- change, and a phone still holding a stamp from it, have to keep working.
begin;
\ir helpers.sql
select pg_temp.stop('f1', '1:00PM', 'Solo cafe', 'f', null, 1);
select pg_temp.stop('s1', '10:30AM', 'Skytrex', 'a', pg_temp.pair(), 1);
select pg_temp.coupon('q1', 'f', null, 1);

select pg_temp.is('the old site still saves a stamp', pg_temp.touched('b', format('insert into stamps_progress (user_id, couple_id, stamp_key, is_past, is_active, checked_at, image_url, updated_at) values (%L, %L, ''10:30AM-Skytrex'', true, false, now(), null, now()) on conflict (couple_id, stamp_key) do update set is_past = excluded.is_past, user_id = excluded.user_id', pg_temp.id('b'), pg_temp.pair()))::text, '1');
select pg_temp.is('and still resets one', pg_temp.touched('a', 'update stamps_progress set is_past = false')::text, '1');
select pg_temp.is('and still redeems a coupon', (pg_temp.collect('f', '1:00PM-Solo cafe') || pg_temp.redeem('f', 'custom:q1', 1)), 'collectedredeemed');
select pg_temp.is('and still un-spends one', pg_temp.touched('f', 'update coupon_achievements set redeemed_coupon_ids = ''[]''')::text, '1');
select pg_temp.is('a stamp queued by the old site, with no place, still lands on the new one', pg_temp.collect('b', '10:30AM-Skytrex', null, null, clock_timestamp()), 'collected');
select pg_temp.is('but one from too far away does not', pg_temp.collect('b', '10:30AM-Skytrex', 4, 102), 'too_far');

select case when ok then 'pass  ' else 'FAIL  ' end || name || case when ok then '' else '   (got ' || coalesce(left(got, 150), 'nothing') || ')' end as "check" from results order by n;
select count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail from results;
rollback;
