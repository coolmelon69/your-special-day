-- Tests for sql/2026-12-27-account-deletion.sql, written before it.
-- LOCAL ONLY: run through sql/2026-12-27-account-deletion.run-local.sh, which
-- loads made-up people first. Do not run this on Supabase.
--
-- Goals:
--   1. Only the server can run a deletion, and it removes one person only.
--   2. Nothing that points at that person is left in any table.
--   3. What the partner made is still there, and nobody else's rows change.
--   4. Shared memories follow the chosen rule: 'handover' or 'remove'.
\set QUIET on
set client_min_messages = warning;
create table t_results (n serial, name text, ok boolean);
create function t(p_name text, p_ok boolean) returns void language sql as $$
  insert into t_results (name, ok) values (p_name, coalesce(p_ok, false))
$$;

-- Every table in the app plus the sign-in tables: rows whose text mentions an id.
create function mentions(p uuid) returns text language plpgsql as $$
declare r record; v_n int; v_out text := '';
begin
  for r in select schemaname s, tablename tb from pg_tables
            where (schemaname = 'public' and tablename not like 't\_%') or schemaname = 'auth' loop
    execute format('select count(*) from %I.%I x where x::text like %L', r.s, r.tb, '%' || p || '%') into v_n;
    if v_n > 0 then v_out := v_out || r.tb || ':' || v_n || ' '; end if;
  end loop;
  return v_out;
end $$;
-- Fingerprint of everything that mentions an id, to prove it did not change.
create function fingerprint(p uuid) returns text language plpgsql as $$
declare r record; v text; v_out text := '';
begin
  for r in select schemaname s, tablename tb from pg_tables
            where (schemaname = 'public' and tablename not like 't\_%') or schemaname = 'auth' order by 1, 2 loop
    execute format('select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %I.%I x where x::text like %L', r.s, r.tb, '%' || p || '%') into v;
    v_out := v_out || v;
  end loop;
  return md5(v_out);
end $$;
create table t_before as select name, fingerprint(id) f from people;
-- Rolls everything a case did back, keeping only its results.
create procedure t_case(p_sql text) language plpgsql as $$
declare v jsonb; v_msg text;
begin
  begin
    execute p_sql;
    select jsonb_agg(jsonb_build_object('name', name, 'ok', ok) order by n) into v from t_results;
    raise exception using errcode = 'P0099', message = coalesce(v::text, '[]');
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_msg = message_text;
    when others then
      v_msg := jsonb_build_array(jsonb_build_object('name', 'case stopped: ' || sqlerrm, 'ok', false))::text;
  end;
  insert into t_done select e->>'name', (e->>'ok')::boolean from jsonb_array_elements(v_msg::jsonb) e;
end $$;
create table t_done (name text, ok boolean, n serial);

-- ---------- 1. who may run it ----------
call t_case($c$
do $d$ begin
  perform t('1.1 a signed-in person cannot call it directly', not has_function_privilege('authenticated', 'public.delete_account_data(uuid,text)', 'execute'));
  perform t('1.2 a visitor cannot call it', not has_function_privilege('anon', 'public.delete_account_data(uuid,text)', 'execute'));
  perform t('1.3 the server can call it', has_function_privilege('service_role', 'public.delete_account_data(uuid,text)', 'execute'));
end $d$ $c$);

-- ---------- 2. owner leaves, shared journey handed to the partner ----------
call t_case($c$
do $d$ declare a uuid := who('a'); b uuid := who('b'); begin
  perform delete_account_data(a, 'handover');
  perform t('2.1 nothing anywhere mentions the person who left: ' || mentions(a), mentions(a) = '');
  perform t('2.2 the other pair is untouched', fingerprint(who('c')) = (select f from t_before where name = 'c') and fingerprint(who('d')) = (select f from t_before where name = 'd'));
  perform t('2.3 people on their own are untouched', fingerprint(who('s')) = (select f from t_before where name = 's') and fingerprint(who('p')) = (select f from t_before where name = 'p'));
  perform t('2.4 the partner can still sign in and has their profile and coins', (select count(*) from auth.users where id = b) = 1 and (select coins from profiles where user_id = b) = 10);
  perform t('2.5 the pair is dissolved', not exists (select 1 from couples where owner_id = b or partner_id = b) and (select couple_id is null from profiles where user_id = b));
  perform t('2.6 the partner''s diary entry stays, minus the other person''s photo', (select body = 'Entry by b' and photos = array[b || '/diary/x/0.jpg'] and couple_id is null from diary_entries where user_id = b));
  perform t('2.7 the leaver''s diary entries are gone', not exists (select 1 from diary_entries where body = 'Entry by a'));
  perform t('2.8 the leaver''s photos are gone and the partner''s stay', not exists (select 1 from checkpoint_photos where photo_id = 'photo-a') and exists (select 1 from checkpoint_photos where photo_id = 'photo-b' and couple_id is null));
  perform t('2.9 both people''s stamps now belong to the partner, still collected', (select count(*) = 2 and bool_and(is_past and checked_at is not null and couple_id is null) from stamps_progress where user_id = b));
  perform t('2.10 the partner sees the shared stops, coupons and slides', (select count(*) from custom_stamps where user_id = b and couple_id is null) = 2 and (select count(*) from custom_coupons where user_id = b and couple_id is null) = 2 and (select count(*) from custom_wrapped_slides where user_id = b and couple_id is null) = 2);
  perform t('2.11 the live plan stays the only live plan', (select array_agg(id) = array['plan-a'] from date_plans where user_id = b and is_live and couple_id is null));
  perform t('2.12 all of the partner''s plans survive', (select count(*) from date_plans where user_id = b) = 3);
  perform t('2.13 settings and redeemed coupons carry over', exists (select 1 from admin_settings where user_id = b and use_custom_stamps) and exists (select 1 from coupon_achievements where user_id = b and redeemed_coupon_ids = '[1,2]'));
  perform t('2.14 every shared cafe survives, with only the partner''s own photos', (select count(*) from cafe_places where user_id = b and couple_id is null) = 7 and not exists (select 1 from cafe_places where user_id = b and photo_url is not null and photo_url not like b || '/%'));
  perform t('2.15 the partner''s old hidden list with the same name merges without losing a cafe', exists (select 1 from cafe_places where name = 'b''s old cafe') and (select count(*) from cafe_categories where user_id = b and slug = 'list-a') = 1);
  perform t('2.16 a gift the partner already opened is still theirs, without the private note', exists (select 1 from mystery_gifts where claimed_by = b and payload->>'title' = 'from a, opened by b' and note is null and print_hero is null));
  perform t('2.17 an unopened gift from the leaver is gone', not exists (select 1 from mystery_gifts where payload->>'title' = 'from a, unopened'));
  perform t('2.18 the old code of a gift the leaver opened no longer works', exists (select 1 from mystery_gifts where payload->>'title' = 'from b, opened by a') and not exists (select 1 from mystery_gifts where code = 'GIFTBACLAIMED001'));
  perform t('2.19 the pair''s Wrapped words are now the partner''s own', (select count(*) = 1 and bool_and(id = 'user:' || b and couple_id is null and content->>'words' = 'Wrapped by a') from couple_wrapped_copy where user_id = b));
  perform t('2.20 a card the leaver made is now the partner''s, picture paths and all', (select created_by = b and name = 'Card by a' and front_path = b || '/k/front.jpg' and back_path = b || '/k/back.jpg' from postcard_designs where id = '33333333-0000-4000-8000-aaaaaaaaaaaa'));
  perform t('2.21 so the entry the partner sent in it keeps its card', (select exists (select 1 from postcard_designs p where p.id::text = d.design) from diary_entries d where d.user_id = b));
  perform t('2.22 the partner''s own card is as it was', (select created_by = b and front_path is null and back_path = b || '/k/back.jpg' from postcard_designs where id = '33333333-0000-4000-8000-bbbbbbbbbbbb'));
  perform t('2.23 cards the leaver switched off stay off', (select array_agg(design order by design) = array['airmail', 'seaside'] from postcard_hidden where user_id = b));
  perform t('2.24 the pair''s shop is now the partner''s, prices and all', (select price from item_shop where owner_id = b and slug = 'potion') = 7 and (select count(*) from item_shop where owner_id = b) = 3 and (select count(*) from shop_settings where owner_id = b) = 1);
  perform t('2.25 the standard shop is untouched', (select price from item_shop where owner_id is null) = 6 and (select count(*) from shop_settings where owner_id is null) = 1);
  perform t('2.26 the pair''s coin amounts are now the partner''s', (select array_agg(amount) = array[17] from coin_rewards where owner_id = b));
  perform t('2.27 the standard amounts are untouched', (select array_agg(amount) = array[10] from coin_rewards where owner_id is null));
  perform t('2.28 the pair''s ranks, stop XP and hidden coupons are now the partner''s', (select trainer_config->>'tiers' = 'ranks by a' and trainer_config->'stampXp' ? '9:00 AM-Place of a' and disabled_default_coupons = '{3}' from couple_settings where owner_id = b));
end $d$ $c$);

-- ---------- 3. owner leaves, their shared things go too ----------
call t_case($c$
do $d$ declare a uuid := who('a'); b uuid := who('b'); begin
  perform delete_account_data(a, 'remove');
  perform t('3.1 nothing anywhere mentions the person who left: ' || mentions(a), mentions(a) = '');
  perform t('3.2 the other pair is untouched', fingerprint(who('c')) = (select f from t_before where name = 'c') and fingerprint(who('d')) = (select f from t_before where name = 'd'));
  perform t('3.3 the leaver''s stamps, stops, coupons, slides and plans are gone', not exists (select 1 from stamps_progress where stamp_key = 'stop-a') and not exists (select 1 from custom_stamps where id = 'cs-a') and not exists (select 1 from custom_coupons where id = 'cc-a') and not exists (select 1 from custom_wrapped_slides where id = 'ws-a') and not exists (select 1 from date_plans where id = 'plan-a') and not exists (select 1 from cafe_places where name = 'Cafe by a'));
  perform t('3.4 everything the partner made is still theirs', (select count(*) from stamps_progress where user_id = b) = 1 and (select count(*) from custom_stamps where user_id = b) = 1 and (select count(*) from custom_coupons where user_id = b) = 1 and (select count(*) from date_plans where user_id = b) = 2 and (select count(*) from checkpoint_photos where user_id = b) = 1 and (select count(*) from diary_entries where user_id = b) = 1);
  perform t('3.5 cafes the partner put in the leaver''s list are not lost with the list', (select count(*) from cafe_places where user_id = b) = 5);
  perform t('3.6 the leaver''s Wrapped words go and the partner''s own come back', (select array_agg(content->>'words') = array['b before linking'] from couple_wrapped_copy where user_id = b));
  perform t('3.7 the leaver''s card goes and the partner''s stays', (select array_agg(name) = array['Card by b'] from postcard_designs where name in ('Card by a', 'Card by b')));
  perform t('3.8 items the leaver made go, the partner''s stay in the partner''s shop', not exists (select 1 from item_shop where slug = 'custom-a') and (select count(*) from item_shop where owner_id = b and slug in ('custom-b', 'potion')) = 2);
  perform t('3.9 the pair''s coin amounts stay with the partner', (select array_agg(amount) = array[17] from coin_rewards where owner_id = b));
  perform t('3.10 so do the ranks, without the XP list that names the leaver''s stops', (select trainer_config->>'tiers' = 'ranks by a' and not trainer_config ? 'stampXp' from couple_settings where owner_id = b));
end $d$ $c$);

-- ---------- 4. the other half leaves ----------
call t_case($c$
do $d$ declare a uuid := who('a'); b uuid := who('b'); begin
  perform delete_account_data(b, 'handover');
  perform t('4.1 nothing anywhere mentions the person who left: ' || mentions(b), mentions(b) = '');
  perform t('4.2 the owner keeps the journey, their diary and their photos', (select count(*) from stamps_progress where user_id = a) = 2 and (select photos = array[a || '/diary/x/0.jpg'] from diary_entries where user_id = a) and (select count(*) from checkpoint_photos where user_id = a) = 1);
  perform t('4.3 a cafe the owner added keeps its row and loses the leaver''s photo', (select photo_url is null from cafe_places where name = 'Cafe by a with b''s photo'));
  perform t('4.5 the owner keeps the Wrapped words they wrote for the pair', (select content->>'words' = 'Wrapped by a' and id = 'user:' || a from couple_wrapped_copy where user_id = a));
  perform t('4.6 it works the other way round too: the owner keeps the leaver''s card', (select count(*) = 2 and bool_and(split_part(back_path, '/', 1) = a::text) from postcard_designs where created_by = a) and (select exists (select 1 from postcard_designs p where p.id::text = d.design) from diary_entries d where d.user_id = a));
  perform t('4.7 the owner keeps the shop, with what the leaver made', (select count(*) from item_shop where owner_id = a) = 3 and exists (select 1 from item_shop where slug = 'custom-b' and created_by is null));
  perform t('4.8 the owner keeps the pair''s coin amounts', (select array_agg(amount) = array[17] from coin_rewards where owner_id = a));
  perform t('4.9 and the ranks', (select trainer_config->>'tiers' = 'ranks by a' from couple_settings where owner_id = a));
  perform t('4.4 the other pair is untouched', fingerprint(who('c')) = (select f from t_before where name = 'c') and fingerprint(who('d')) = (select f from t_before where name = 'd'));
end $d$ $c$);

-- ---------- 5. people on their own, and odd invites ----------
call t_case($c$
do $d$ begin
  perform delete_account_data(who('s'), 'handover');
  perform t('5.1 someone with no partner is removed completely: ' || mentions(who('s')), mentions(who('s')) = '');
  perform t('5.2 nobody else changes', not exists (select 1 from t_before x where x.name <> 's' and x.f <> fingerprint(who(x.name))));
end $d$ $c$);
call t_case($c$
do $d$ begin
  perform delete_account_data(who('p'), 'handover');
  perform t('5.3 someone with an unused invite and a partner is removed completely: ' || mentions(who('p')), mentions(who('p')) = '');
  perform t('5.4 their partner keeps the shared stamps', (select count(*) from stamps_progress where user_id = who('q') and couple_id is null) = 2);
end $d$ $c$);

-- ---------- 6. refusals ----------
call t_case($c$
do $d$ declare v_err text; begin
  begin perform delete_account_data(tu('e'), 'handover'); exception when others then v_err := sqlerrm; end;
  perform t('6.1 an unknown person is refused', v_err = 'account not found');
  v_err := null;
  begin perform delete_account_data(who('a'), 'keep-everything'); exception when others then v_err := sqlerrm; end;
  perform t('6.2 an unknown rule is refused', v_err like 'unknown rule%');
  perform t('6.3 a refusal changes nothing', not exists (select 1 from t_before x where x.f <> fingerprint(who(x.name))));
end $d$ $c$);

-- ---------- 7. a phone that is still signed in ----------
call t_case($c$
do $d$ declare v_state text; begin
  perform delete_account_data(who('s'), 'handover');
  begin
    insert into checkpoint_photos (user_id, photo_id, checkpoint_id, storage_url) values (who('s'), 'late', 'x', 'y');
  exception when others then v_state := sqlstate; end;
  perform t('7.1 a late photo record for a deleted account is refused', v_state = '23503');
end $d$ $c$);

\pset format unaligned
\pset tuples_only on
select case when ok then 'pass  ' else 'FAIL  ' end || name from t_done order by n;
select 'RESULT pass=' || count(*) filter (where ok) || ' fail=' || count(*) filter (where not ok) from t_done;
