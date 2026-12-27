-- LOCAL ONLY. Test cases for the per-couple shop, written before the change.
-- Run through run-local.sh. Everything happens as the signed-in person, through
-- the same row level security and functions the app uses, and is rolled back.
begin;
set local client_min_messages = notice;
create temp table results (n serial, name text, ok boolean, got text);

-- Run one statement as a person and hand back its first value as text, or the
-- error. p_who is the repeated character of their id; null is signed out.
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
create function pg_temp.price(p_who text, p_slug text) returns text language sql as $$
  select pg_temp.run(p_who, format('select string_agg(price::text, '','') from item_shop where slug = %L', p_slug));
$$;
-- The same update the app sends: by slug only, no couple named.
create function pg_temp.edit(p_who text, p_slug text, p_set text) returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (update item_shop set %s, updated_at = now() where slug = %L returning 1) select count(*) from u', p_set, p_slug));
$$;

-- ─── carry over ───
grant select on before_shop to authenticated;
select pg_temp.is('couple 1 keeps every price, stock, promise and hidden item', pg_temp.run('a',
  'select count(*) from item_shop s join before_shop b using (slug) where (s.price, s.stock, s.action, s.hidden) is not distinct from (b.price, b.stock, b.action, b.hidden)'), '36');
select pg_temp.is('both partners see the same shop', pg_temp.run('b', 'select string_agg(slug || price || coalesce(action, ''''), '','' order by slug) from item_shop'),
                                                     pg_temp.run('a', 'select string_agg(slug || price || coalesce(action, ''''), '','' order by slug) from item_shop'));

-- ─── a second couple signs up the way real people do ───
do $$ declare v text; begin
  v := pg_temp.run('c', 'select create_invite()');
  perform pg_temp.is('a second couple can link up', pg_temp.run('d', format('select redeem_invite(%L)', v)), 'linked');
end $$;
select pg_temp.is('the new couple gets a full shop', pg_temp.run('c', 'select count(*) from item_shop'), '36');
select pg_temp.is('their partner gets the same full shop', pg_temp.run('d', 'select count(*) from item_shop'), '36');
select pg_temp.is('the new couple starts at the standard price', pg_temp.price('c', 'potion'), '6');
select pg_temp.is('someone with no partner gets a full shop', pg_temp.run('f', 'select count(*) from item_shop'), '36');
select pg_temp.is('someone with an unused invite gets a full shop', pg_temp.run('e', 'select count(*) from item_shop'), '36');

-- ─── private promises stay in the couple ───
select pg_temp.is('another couple cannot read couple 1''s promises', pg_temp.run('c', 'select count(*) from item_shop where action like ''%private%'''), '0');
select pg_temp.is('someone with no partner cannot read them', pg_temp.run('f', 'select count(*) from item_shop where action like ''%private%'''), '0');
select pg_temp.is('someone with an unused invite cannot read them', pg_temp.run('e', 'select count(*) from item_shop where action like ''%private%'''), '0');
select pg_temp.is('signed out, nothing can be read', pg_temp.run(null, 'select count(*) from item_shop'), '0');

-- ─── either partner edits, only their own couple sees it ───
select pg_temp.is('the partner who set up the couple can reprice', pg_temp.edit('c', 'potion', 'price = 41'), '1');
select pg_temp.is('the other partner can edit too', pg_temp.edit('d', 'potion', 'action = ''couple two promise'''), '1');
select pg_temp.is('both partners see both edits', pg_temp.run('c', 'select price || action from item_shop where slug = ''potion'''), '41couple two promise');
select pg_temp.is('the other partner sees them as well', pg_temp.run('d', 'select price || action from item_shop where slug = ''potion'''), '41couple two promise');
select pg_temp.is('couple 1 does not see couple 2''s price', pg_temp.price('a', 'potion'), '7');
select pg_temp.is('couple 1''s partner does not either', pg_temp.price('b', 'potion'), '7');
select pg_temp.is('someone with no partner does not either', pg_temp.price('f', 'potion'), '6');
select pg_temp.is('couple 1''s other partner can edit', pg_temp.edit('b', 'revive', 'price = 33'), '1');
select pg_temp.is('couple 2 does not see couple 1''s edit', pg_temp.price('c', 'revive'), '16');
select pg_temp.is('an edit with no filter touches one couple only', pg_temp.run('c', 'with u as (update item_shop set stock = 50 returning 1) select count(*) from u'), '36');
select pg_temp.is('couple 1''s stock is untouched by it', pg_temp.run('a', 'select stock from item_shop where slug = ''honey'''), '3');

-- ─── strangers ───
select pg_temp.refused('someone with no partner cannot edit any shop', pg_temp.edit('f', 'potion', 'price = 1'));
select pg_temp.refused('signed out, nothing can be edited', pg_temp.edit(null, 'potion', 'price = 1'));
select pg_temp.is('someone with an unused invite edits only their own shop', pg_temp.edit('e', 'potion', 'price = 99'), '1');
select pg_temp.is('couple 1 is unchanged after all of that', pg_temp.price('a', 'potion'), '7');
select pg_temp.is('couple 2 is unchanged after all of that', pg_temp.price('c', 'potion'), '41');
select pg_temp.is('the standard shop is unchanged after all of that', pg_temp.price('f', 'potion'), '6');
select pg_temp.refused('a row cannot be handed to another couple', pg_temp.run('c', 'with u as (update item_shop set owner_id = ''aaaaaaaa-0000-0000-0000-000000000000'' returning 1) select count(*) from u'));
select pg_temp.refused('rows cannot be added by hand', pg_temp.run('c', 'with u as (insert into item_shop (slug, price) values (''made-up'', 1) returning 1) select count(*) from u'));
select pg_temp.refused('standard items cannot be deleted', pg_temp.run('c', 'with u as (delete from item_shop returning 1) select count(*) from u'));

-- ─── buying: own price, own stock, decided on the server ───
select pg_temp.edit('c', 'honey', 'stock = 2, price = 11');
select pg_temp.is('couple 2 can buy', pg_temp.run('d', 'select buy_item(''honey'', 2)'), 'true');
select pg_temp.is('the buyer paid their own couple''s price', pg_temp.run('d', 'select coins from profiles'), '478');
select pg_temp.is('their own stock ran out', pg_temp.run('c', 'select stock from item_shop where slug = ''honey'''), '0');
select pg_temp.is('sold out means no sale', pg_temp.run('c', 'select buy_item(''honey'', 1)'), 'false');
select pg_temp.is('couple 1 still has all of theirs', pg_temp.run('a', 'select stock from item_shop where slug = ''honey'''), '3');
select pg_temp.is('couple 1 can still buy it', pg_temp.run('b', 'select buy_item(''honey'', 1)'), 'true');
select pg_temp.is('at couple 1''s price', pg_temp.run('b', 'select coins from profiles'), '490');
select pg_temp.is('someone with no partner can buy', pg_temp.run('f', 'select buy_item(''potion'', 1)'), 'true');
select pg_temp.is('at the standard price', pg_temp.run('f', 'select coins from profiles'), '494');

-- ─── hiding and closing ───
select pg_temp.run('c', 'select buy_item(''potion'', 1)'), pg_temp.run('a', 'select buy_item(''potion'', 1)');
select pg_temp.edit('d', 'potion', 'hidden = true');
select pg_temp.is('a hidden item cannot be bought by that couple', pg_temp.run('c', 'select buy_item(''potion'', 1)'), 'false');
select pg_temp.is('or used by them', pg_temp.run('c', 'select redeem_item(''shop:potion'')'), 'false');
select pg_temp.is('couple 1 can still buy it while couple 2 hides it', pg_temp.run('a', 'select buy_item(''potion'', 1)'), 'true');
select pg_temp.is('and still use it', pg_temp.run('a', 'select redeem_item(''shop:potion'')'), 'true');
select pg_temp.is('either partner can close their shop', pg_temp.run('d', 'with u as (update shop_settings set open = false where id = ''shop'' returning 1) select count(*) from u'), '1');
select pg_temp.is('a closed shop sells nothing to that couple', pg_temp.run('c', 'select buy_item(''revive'', 1)'), 'false');
select pg_temp.is('couple 1''s shop stays open', pg_temp.run('a', 'select string_agg(open::text, '','') from shop_settings where id = ''shop'''), 'true');
select pg_temp.is('and still sells', pg_temp.run('a', 'select buy_item(''revive'', 1)'), 'true');
select pg_temp.is('the standard shop stays open too', pg_temp.run('f', 'select string_agg(open::text, '','') from shop_settings where id = ''shop'''), 'true');
select pg_temp.refused('someone with no partner cannot close it', pg_temp.run('f', 'with u as (update shop_settings set open = false returning 1) select count(*) from u'));

-- ─── custom items ───
create function pg_temp.make(p_who text, p_name text) returns text language sql as $$
  select coalesce(pg_temp.run(p_who, format('insert into item_shop (name, icon, tint, covered, price, stock, action) values (%L, ''cup'', ''rose'', false, 6, null, ''breakfast in bed'') returning slug', p_name)), '0');
$$;
create function pg_temp.make_with(p_cols text, p_vals text) returns text language sql as $$
  select pg_temp.run('c', format('with u as (insert into item_shop (%s) values (%s) returning 1) select count(*) from u', p_cols, p_vals));
$$;
create temp table made (who text, slug text);
insert into made select 'c', pg_temp.make('c', 'Breakfast');
insert into made select 'd', pg_temp.make('d', 'Film night');
create function pg_temp.film() returns text language sql as $$ select slug from made where who = 'd' $$;
create function pg_temp.buy(p_who text, p_qty int default 1) returns text language sql as $$
  select pg_temp.run(p_who, format('select buy_item(%L, %s)', pg_temp.film(), p_qty)); $$;
create function pg_temp.of_film(p_who text, p_col text) returns text language sql as $$
  select pg_temp.run(p_who, format('select coalesce(%s::text, ''nobody'') from item_shop where slug = %L', p_col, pg_temp.film())); $$;
create function pg_temp.bag(p_who text, p_expr text) returns text language sql as $$
  select pg_temp.run(p_who, format('select %s from profiles', p_expr)); $$;
create function pg_temp.del(p_who text) returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (delete from item_shop where slug = %L returning 1) select count(*) from u', pg_temp.film())); $$;

select pg_temp.is('both partners can make an item', (select count(*)::text from made where slug like 'custom-%'), '2');
select pg_temp.is('the setter sees both', pg_temp.run('c', 'select count(*) from item_shop where name is not null'), '2');
select pg_temp.is('the partner sees both', pg_temp.run('d', 'select count(*) from item_shop where name is not null'), '2');
select pg_temp.is('another couple sees neither', pg_temp.run('a', 'select count(*) from item_shop where name is not null'), '0');
select pg_temp.is('nor does someone with no partner', pg_temp.run('f', 'select count(*) from item_shop where name is not null'), '0');
select pg_temp.refused('someone with no partner cannot make one', pg_temp.make('f', 'Nope'));
select pg_temp.refused('signed out, nobody can make one', pg_temp.make(null, 'Nope'));
select pg_temp.is('it remembers who made it', pg_temp.of_film('c', 'created_by'), 'dddddddd-0000-0000-0000-000000000000');
select pg_temp.is('and that nobody has changed it yet', pg_temp.of_film('c', 'edited_by'), 'nobody');
select pg_temp.refused('nobody can sign an item as someone else', pg_temp.make_with('name, icon, tint, price, action, created_by', '''x'', ''cup'', ''rose'', 1, ''y'', ''aaaaaaaa-0000-0000-0000-000000000000'''));
select pg_temp.refused('or put one in another couple''s shop', pg_temp.make_with('name, icon, tint, price, action, owner_id', '''x'', ''cup'', ''rose'', 1, ''y'', ''aaaaaaaa-0000-0000-0000-000000000000'''));
select pg_temp.refused('an item needs a name', pg_temp.make('c', '   '));
select pg_temp.refused('a short one', pg_temp.make('c', repeat('x', 29)));
select pg_temp.refused('and a promise', pg_temp.make_with('name, icon, tint, price, action', '''x'', ''cup'', ''rose'', 1, '' '''));
select pg_temp.refused('and a price of 1 or more', pg_temp.make_with('name, icon, tint, price, action', '''x'', ''cup'', ''rose'', 0, ''y'''));
select pg_temp.refused('and one of our pictures', pg_temp.make_with('name, icon, tint, price, action', '''x'', ''<svg>'', ''rose'', 1, ''y'''));
select pg_temp.refused('a standard item cannot be renamed', pg_temp.edit('c', 'revive', 'name = ''Mine'', icon = ''cup'', tint = ''rose'', action = ''y'''));

select pg_temp.run('c', 'with u as (update shop_settings set open = true returning 1) select count(*) from u');
create temp table purse as select user_id, coins from profiles;
select pg_temp.is('a custom item can be bought', pg_temp.buy('c'), 'true');
select pg_temp.is('by the one who made it too', pg_temp.buy('d', 2), 'true');
select pg_temp.is('at its own price', (select (p.coins - q.coins)::text from purse p join profiles q using (user_id) where user_id::text like 'dddd%'), '12');
select pg_temp.is('another couple cannot buy it', pg_temp.buy('a'), 'false');
select pg_temp.is('the bag keeps the name, picture and promise', pg_temp.bag('c', 'items -> -1 -> ''custom'''),
  '{"icon": "cup", "name": "Film night", "tint": "rose", "action": "breakfast in bed", "covered": false}');
select pg_temp.is('a standard item carries no such copy', pg_temp.bag('b', '(items -> -1) ? ''custom'''), 'false');
select pg_temp.buy('d');
select pg_temp.is('buying the same again stacks', pg_temp.bag('d', 'items -> -1 ->> ''qty'''), '3');
select pg_temp.is('a partner can rewrite it', pg_temp.edit('c', pg_temp.film(), 'name = ''Popcorn night'', price = 9'), '1');
select pg_temp.is('and that is remembered', pg_temp.of_film('d', 'edited_by'), 'cccccccc-0000-0000-0000-000000000000');
select pg_temp.is('copies already bought keep their words', pg_temp.bag('d', 'items -> -1 -> ''custom'' ->> ''name'''), 'Film night');
select pg_temp.buy('d');
select pg_temp.is('a new copy has the new words', pg_temp.bag('d', 'items -> -1 -> ''custom'' ->> ''name'''), 'Popcorn night');
select pg_temp.is('in a stack of its own', pg_temp.bag('d', '(items -> -1 ->> ''qty'') || (items -> -2 ->> ''qty'')'), '13');
select pg_temp.is('buying does not count as changing it', pg_temp.of_film('c', 'edited_by'), 'cccccccc-0000-0000-0000-000000000000');
select pg_temp.edit('d', pg_temp.film(), 'hidden = true');
select pg_temp.is('hidden, it cannot be used from the bag', pg_temp.bag('d', 'redeem_item(items -> -1 ->> ''source'')'), 'false');
select pg_temp.edit('d', pg_temp.film(), 'hidden = false');
select pg_temp.is('shown again, it can', pg_temp.bag('d', 'redeem_item(items -> -1 ->> ''source'')'), 'true');
select pg_temp.is('and the older stack is still there', pg_temp.bag('d', 'coalesce(items -> -2 ->> ''redeemedAt'', ''unspent'')'), 'unspent');
select pg_temp.refused('another couple cannot delete it', pg_temp.del('a'));
select pg_temp.refused('nor can someone with no partner', pg_temp.del('f'));
select pg_temp.is('either partner can delete it', pg_temp.del('c'), '1');
select pg_temp.is('it can no longer be bought', pg_temp.buy('c'), 'false');
select pg_temp.is('copies in the bag can still be used', pg_temp.bag('d', 'redeem_item(items -> -2 ->> ''source'')'), 'true');
select pg_temp.refused('a shop holds 100 custom items at most', pg_temp.run('c', 'with u as (insert into item_shop (name, icon, tint, price, action) select ''x'' || n, ''cup'', ''rose'', 1, ''y'' from generate_series(1, 100) n returning 1) select count(*) from u'));
select pg_temp.is('99 more is fine', pg_temp.run('c', 'with u as (insert into item_shop (name, icon, tint, price, action) select ''x'' || n, ''cup'', ''rose'', 1, ''y'' from generate_series(1, 99) n returning 1) select count(*) from u'), '99');
select pg_temp.is('each partner can see the other''s name', pg_temp.run('c', 'select my_partner_name()') || ', ' || pg_temp.run('d', 'select my_partner_name()'), 'Person d, Person c');
select pg_temp.is('someone with no partner sees no name', pg_temp.run('f', 'select coalesce(my_partner_name(), ''none'')'), 'none');

-- ─── linking, unlinking, deleting an account ───
do $$ declare v text; begin
  perform pg_temp.is('an invite used later keeps the edits made before it',
    pg_temp.run('1', 'select redeem_invite(''PENDNG'')') || ' ' || pg_temp.price('1', 'potion'), 'linked 99');
  perform pg_temp.run('c', 'select unlink_couple()');
  perform pg_temp.is('after unlinking, the setter keeps the shop', pg_temp.price('c', 'potion'), '41');
  perform pg_temp.is('and the ex partner is back on the standard shop', pg_temp.price('d', 'potion'), '6');
  perform pg_temp.refused('the ex partner can no longer edit it', pg_temp.edit('d', 'potion', 'price = 1'));
  v := pg_temp.run('c', 'select create_invite()');
  perform pg_temp.run('f', format('select redeem_invite(%L)', v));
  perform pg_temp.is('linking again brings the shop back', pg_temp.price('f', 'potion'), '41');
  perform pg_temp.run('d', 'select create_invite()');
  perform pg_temp.run('c', 'select unlink_couple()');
end $$;
delete from auth.users where id::text like 'cccc%';
select pg_temp.is('deleting an account deletes its shop', (select count(*)::text from item_shop where action = 'couple two promise'), '0');
select pg_temp.is('and leaves couple 1 alone', pg_temp.run('a', 'select count(*) from item_shop'), '36');

-- ─── not part of this change ───
select pg_temp.is('coin amounts are unchanged', (select count(*)::text from coin_rewards c join before_rewards b using (key, amount)), '3');

select case when ok then 'pass  ' else 'FAIL  ' end || name || case when ok then '' else '   (got ' || coalesce(left(got, 80), 'nothing') || ')' end as "check" from results order by n;
select count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail from results;
rollback;
