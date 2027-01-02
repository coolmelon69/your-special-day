-- Tests for sql/diary-gifts/2027-01-02-diary-gifts.sql, written before it.
-- LOCAL ONLY: run through sql/diary-gifts/run-local.sh, which loads made-up
-- people first and runs these before and after the change.
--
-- Goals:
--   1. A page and its gift are saved and paid for together, or not at all.
--   2. Nobody can spend someone else's coins, pay twice, or name their own price.
--   3. Only the partner can open a gift, and it stays a secret until they do.
--   4. Unopened gifts give the coins back. Opened ones stay with whoever got them.
--   5. The first page of a day pays, once, at the couple's own amount.
\set QUIET on
set client_min_messages = error;
create temp table r (n serial, name text, got text, want text);
grant select on people to public; grant all on r to public; grant usage on sequence r_n_seq to public;
-- Runs one query as a made-up person. An error comes back as 'refused'.
create function pg_temp.run(p_who text, p_sql text) returns text language plpgsql as $$
declare v text; v_id uuid := case when p_who is null then null else who(p_who) end;
begin
  perform set_config('request.jwt.claims', case when v_id is null then '' else json_build_object('sub', v_id)::text end, true);
  execute 'set local role ' || case when p_who is null then 'anon' else 'authenticated' end;
  begin execute p_sql into v; exception when others then v := 'refused'; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function pg_temp.is(p_name text, p_got text, p_want text) returns void language sql as $$ insert into r (name, got, want) values (p_name, p_got, p_want) $$;
create function pg_temp.page(p text) returns uuid language sql as $$ select ('77777777-0000-4000-8000-' || lpad(p, 12, '0'))::uuid $$;
create function pg_temp.coins(p text) returns text language sql as $$ select coins::text from profiles where user_id = who(p) $$;
create function pg_temp.set_coins(p text, n int) returns void language plpgsql as $$ begin update profiles set coins = n where user_id = who(p); end $$;
-- Sends a page with a gift and gives back the answer's status.
create function pg_temp.send(p_who text, p_page text, p_gift text, p_price int, p_body text default 'hello') returns text language sql as $$
  select pg_temp.run(p_who, format('select send_gift_page(%L, current_date, null, %L, null, null, %L, %s) ->> ''status''', pg_temp.page(p_page), p_body, p_gift, p_price)) $$;
create function pg_temp.gift_of(p_page text, p_col text) returns text language plpgsql as $$
declare v text; begin execute format('select %I::text from diary_gifts where entry_id = %L', p_col, pg_temp.page(p_page)) into v; return v; exception when undefined_table then return 'no table'; end $$;
create function pg_temp.q(p_sql text) returns text language plpgsql as $$ declare v text; begin execute p_sql into v; return v; exception when others then return 'error: ' || sqlerrm; end $$;
-- Nobody in the first parts is paid for writing, so the sums stay plain.
update profiles set coins = 50;
do $$ begin execute 'update profiles set page_paid_on = ''2100-01-01'''; exception when undefined_column then null; end $$;

-- ─── 1. sending ───
select pg_temp.is('1.1 a rose goes with a page', pg_temp.send('a', '1', 'rose', 8), 'sent');
select pg_temp.is('1.2 it costs the sender 8', pg_temp.coins('a'), '42');
select pg_temp.is('1.3 and the partner nothing', pg_temp.coins('b'), '50');
select pg_temp.is('1.4 the page is in the shared diary, in the sender''s name', pg_temp.run('b', format('select (user_id = who(''a''))::text || '' '' || body from diary_entries where id = %L', pg_temp.page('1'))), 'true hello');
select pg_temp.is('1.5 the gift is for the partner', pg_temp.q(format('select (to_user = who(''b'') and from_user = who(''a''))::text from diary_gifts where entry_id = %L', pg_temp.page('1'))), 'true');
select pg_temp.is('1.6 the same send again answers the same', pg_temp.send('a', '1', 'rose', 8), 'sent');
select pg_temp.is('1.7 and takes nothing more', pg_temp.coins('a'), '42');
select pg_temp.is('1.8 and makes no second gift', pg_temp.q('select count(*) from diary_gifts'), '1');
select pg_temp.is('1.9 it works the other way round too', pg_temp.send('b', '2', 'daisy', 4) || ' ' || pg_temp.coins('b'), 'sent 46');
select pg_temp.is('1.10 the answer carries the page and the coins left', pg_temp.run('b', format('select (a -> ''entry'' ->> ''id'') || '' '' || (a ->> ''coins'') from (select send_gift_page(%L, current_date, ''T'', ''x'', ''happy'', ''seaside'', ''daisy'', 4) a) q', pg_temp.page('3'))), pg_temp.page('3') || ' 42');
select pg_temp.is('1.11 title, mood, card and day are kept', pg_temp.q(format('select title || mood || design || (entry_date = current_date) from diary_entries where id = %L', pg_temp.page('3'))), 'Thappyseasidetrue');

-- ─── 2. what is refused ───
select pg_temp.set_coins('a', 39);
select pg_temp.is('2.1 one coin short is not enough', pg_temp.send('a', '20', 'globe', 40), 'short');
select pg_temp.is('2.2 no page is saved then', pg_temp.q(format('select count(*) from diary_entries where id = %L', pg_temp.page('20'))), '0');
select pg_temp.is('2.3 and no coins are taken', pg_temp.coins('a'), '39');
select pg_temp.set_coins('a', 40);
select pg_temp.is('2.4 exactly enough is enough', pg_temp.send('a', '20', 'globe', 40) || ' ' || pg_temp.coins('a'), 'sent 0');
select pg_temp.set_coins('a', 50);
select pg_temp.is('2.5 a price the phone made up is refused', pg_temp.send('a', '21', 'globe', 1), 'price');
select pg_temp.is('2.6 a gift that does not exist is refused', pg_temp.send('a', '21', 'yacht', 1), 'refused');
select pg_temp.is('2.7 an empty page is refused', pg_temp.send('a', '21', 'rose', 8, '   '), 'refused');
select pg_temp.is('2.8 none of those took a coin or left a page', pg_temp.coins('a') || ' ' || pg_temp.q(format('select count(*) from diary_entries where id = %L', pg_temp.page('21'))), '50 0');
select pg_temp.is('2.9 without a partner nothing can be sent', pg_temp.send('s', '22', 'rose', 8) || ' ' || pg_temp.coins('s'), 'no_partner 50');
select pg_temp.is('2.10 signed out, nothing can be sent', pg_temp.send(null, '23', 'rose', 8), 'refused');
select pg_temp.is('2.11 someone else''s page id cannot be reused', pg_temp.send('c', '1', 'rose', 8) || ' ' || pg_temp.coins('c'), 'refused 50');
select pg_temp.is('2.12 nor your own plain page''s', pg_temp.run('a', 'select send_gift_page((select id from diary_entries where body = ''Entry by a''), current_date, null, ''x'', null, null, ''rose'', 8) ->> ''status''') || ' ' || pg_temp.coins('a'), 'refused 50');
select pg_temp.is('2.13 the table cannot be read directly', pg_temp.run('a', 'select count(*) from diary_gifts'), 'refused');
select pg_temp.is('2.14 or written to', pg_temp.run('b', 'with u as (insert into diary_gifts (to_user, gift, price, opened_at) values (who(''b''), ''globe'', 0, now()) returning 1) select count(*) from u'), 'refused');
select pg_temp.is('2.15 coins still cannot be set by hand', pg_temp.run('a', 'with u as (update profiles set coins = 999 returning 1) select count(*) from u'), 'refused');
select pg_temp.is('2.16 nor the day that stops a second payout', pg_temp.run('a', 'with u as (update profiles set page_paid_on = null returning 1) select count(*) from u'), 'refused');

-- ─── 3. seeing and opening ───
create function pg_temp.sees(p_who text, p_page text) returns text language sql as $$
  select pg_temp.run(p_who, format('select coalesce(gift, ''wrapped'') || '' '' || coalesce(price::text, ''-'') || '' '' || mine || '' '' || (opened_at is not null) from my_diary_gifts() where entry_id = %L', pg_temp.page(p_page))) $$;
create function pg_temp.open(p_who text, p_page text) returns text language sql as $$
  select pg_temp.run(p_who, format('select open_diary_gift(%L)', pg_temp.gift_of(p_page, 'id'))) $$;
select pg_temp.is('3.1 the sender sees what they sent', pg_temp.sees('a', '1'), 'rose 8 true false');
select pg_temp.is('3.2 the partner sees only a parcel, with no price', pg_temp.sees('b', '1'), 'wrapped - false false');
select pg_temp.is('3.3 nobody else sees it', coalesce(pg_temp.sees('c', '1'), 'nothing'), 'nothing');
select pg_temp.is('3.4 the sender cannot open it', coalesce(pg_temp.open('a', '1'), 'nothing') || ' ' || coalesce(pg_temp.gift_of('1', 'opened_at'), 'shut'), 'nothing shut');
select pg_temp.is('3.5 nor can a stranger', coalesce(pg_temp.open('c', '1'), 'nothing') || ' ' || coalesce(pg_temp.gift_of('1', 'opened_at'), 'shut'), 'nothing shut');
select pg_temp.is('3.6 the partner can', pg_temp.open('b', '1'), 'rose');
select pg_temp.is('3.7 then they see it', pg_temp.sees('b', '1'), 'rose 8 false true');
select pg_temp.is('3.8 and the sender sees it was opened', pg_temp.sees('a', '1'), 'rose 8 true true');
do $$ begin execute 'update diary_gifts set opened_at = ''2026-12-01'' where opened_at is not null'; exception when undefined_table then null; end $$;
select pg_temp.is('3.9 opening it again keeps the first time', pg_temp.open('b', '1') || ' ' || left(pg_temp.gift_of('1', 'opened_at'), 10), 'rose 2026-12-01');
select pg_temp.is('3.10 signed out, there is nothing to see or open', pg_temp.run(null, 'select count(*) from my_diary_gifts()') || ' ' || pg_temp.open(null, '2'), 'refused refused');

-- ─── 4. changing and deleting a page ───
select pg_temp.is('4.1 rewriting the page leaves the gift', pg_temp.run('a', format('with u as (update diary_entries set body = ''new words'' where id = %L returning 1) select count(*) from u', pg_temp.page('20'))) || ' ' || pg_temp.sees('a', '20'), '1 globe 40 true false');
select pg_temp.set_coins('a', 5);
select pg_temp.is('4.2 the partner cannot delete the page', pg_temp.run('b', format('with u as (delete from diary_entries where id = %L returning 1) select count(*) from u', pg_temp.page('20'))), '0');
select pg_temp.is('4.3 deleting it unopened', pg_temp.run('a', format('with u as (delete from diary_entries where id = %L returning 1) select count(*) from u', pg_temp.page('20'))), '1');
select pg_temp.is('4.4 gives the coins back', pg_temp.coins('a'), '45');
select pg_temp.is('4.5 and the gift is gone', pg_temp.q('select count(*) from diary_gifts where gift = ''globe'''), '0');
select pg_temp.is('4.6 deleting it after it was opened', pg_temp.run('a', format('with u as (delete from diary_entries where id = %L returning 1) select count(*) from u', pg_temp.page('1'))), '1');
select pg_temp.is('4.7 gives no coins back', pg_temp.coins('a'), '45');
select pg_temp.is('4.8 and the partner keeps the gift', pg_temp.run('b', 'select gift || '' '' || (entry_id is null) from my_diary_gifts() where not mine and opened_at is not null'), 'rose true');

-- ─── 5. a coin for the day's first page ───
create function pg_temp.write(p_who text, p_body text default 'plain') returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (insert into diary_entries (user_id, couple_id, body) values (auth.uid(), current_couple_id(), %L) returning 1) select count(*) from u', p_body)) $$;
do $$ begin execute 'update profiles set page_paid_on = null'; exception when undefined_column then null; end $$;
update profiles set coins = 10;
select pg_temp.is('5.1 the first page of the day pays 3', pg_temp.write('c') || ' ' || pg_temp.coins('c'), '1 13');
select pg_temp.is('5.2 the second pays nothing', pg_temp.write('c') || ' ' || pg_temp.coins('c'), '1 13');
select pg_temp.is('5.3 deleting and writing again pays nothing', pg_temp.run('c', 'with u as (delete from diary_entries where body = ''plain'' returning 1) select count(*) from u') || pg_temp.write('c') || ' ' || pg_temp.coins('c'), '21 13');
select pg_temp.is('5.4 the other one still gets theirs', pg_temp.write('d') || ' ' || pg_temp.coins('d'), '1 13');
do $$ begin execute 'update profiles set page_paid_on = page_paid_on - 1'; exception when undefined_column then null; end $$;
select pg_temp.is('5.5 the next day pays again', pg_temp.write('c') || ' ' || pg_temp.coins('c'), '1 16');
select pg_temp.is('5.6 someone with no partner is paid too', pg_temp.write('s') || ' ' || pg_temp.coins('s'), '1 13');
update coin_rewards set amount = 0 where key = 'page' and owner_id = who('a');
select pg_temp.is('5.7 a couple can switch it off', pg_temp.write('a') || ' ' || pg_temp.coins('a'), '1 10');
update coin_rewards set amount = 5 where key = 'page' and owner_id = who('a');
select pg_temp.is('5.8 or change it, and it starts that day', pg_temp.write('b') || ' ' || pg_temp.coins('b'), '1 15');
select pg_temp.is('5.9 a page with a gift pays as well: 10 + 5 - 4', pg_temp.send('a', '50', 'daisy', 4) || ' ' || pg_temp.coins('a'), 'sent 11');
select pg_temp.is('5.10 rewriting a page pays nothing', pg_temp.run('s', 'with u as (update diary_entries set body = ''again'' returning 1) select (count(*) > 0)::text from u') || ' ' || pg_temp.coins('s'), 'true 13');
select pg_temp.is('5.11 every shop has the amount, and the standard one is 3', pg_temp.q('select (select count(*) from coin_rewards where key = ''page'') = (select count(distinct coalesce(owner_id::text, ''-'')) from coin_rewards) and (select amount from coin_rewards where key = ''page'' and owner_id is null) = 3'), 'true');

-- ─── 6. unlinking: c sent d two, d opened one; d sent c one, still wrapped ───
update profiles set coins = 50;
do $$ begin execute 'update profiles set page_paid_on = ''2100-01-01'''; exception when undefined_column then null; end $$;
select pg_temp.is('6.1 three gifts go out', pg_temp.send('c', '60', 'bear', 25) || pg_temp.send('c', '61', 'cake', 12) || pg_temp.send('d', '62', 'bouquet', 30), 'sentsentsent');
select pg_temp.is('6.2 one is opened', pg_temp.open('d', '60'), 'bear');
select pg_temp.is('6.3 unlinking works', pg_temp.run('c', 'select unlink_couple()'), 'true');
select pg_temp.is('6.4 coins come back for the wrapped ones only', pg_temp.coins('c') || ' ' || pg_temp.coins('d'), '25 50');
select pg_temp.is('6.5 the opened one stays with whoever got it', pg_temp.run('d', 'select string_agg(gift || '' '' || mine, '','') from my_diary_gifts()'), 'bear false');
select pg_temp.is('6.6 and nothing can be sent any more', pg_temp.send('c', '63', 'daisy', 4), 'no_partner');

-- ─── 7. deleting an account ───
update profiles set coins = 50;
select pg_temp.send('a', '70', 'balloon', 6), pg_temp.send('a', '71', 'chocolates', 15), pg_temp.send('b', '72', 'rose', 8), pg_temp.open('b', '70') \g /dev/null
select pg_temp.is('7.1 b has paid for one', pg_temp.coins('b'), '42');
select pg_temp.is('7.2 deleting a''s account works', pg_temp.q('select delete_account_data(who(''a''), ''handover'')'), '');
select pg_temp.is('7.3 b keeps the gifts they opened, with no name on them', pg_temp.q('select string_agg(gift, '','' order by gift) || '' '' || bool_and(from_user is null) from diary_gifts where to_user = who(''b'')'), 'balloon,rose true');
select pg_temp.is('7.4 b gets the coins back for the ones a never opened: this rose and two daisies', pg_temp.coins('b'), '58');
select pg_temp.is('7.5 nothing of a''s is left', pg_temp.q('select count(*) from diary_gifts where from_user is not null and to_user is distinct from who(''d'') and from_user is distinct from who(''b'')'), '0');

select case when got is not distinct from want then 'pass ' || name else 'FAIL ' || name || ' -> got ' || coalesce(got, 'null') || ', want ' || want end from r order by n;
select count(*) filter (where got is not distinct from want) || ' ' || count(*) filter (where got is distinct from want) from r;
