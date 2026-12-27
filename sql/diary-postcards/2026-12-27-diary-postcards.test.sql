-- Test cases for sql/diary-postcards/2026-12-27-diary-postcards.sql.
-- Written BEFORE the migration. Rolls everything back.
--
--   bash sql/diary-postcards/run-local.sh     (throwaway local Postgres)
--
-- Uses the made-up people from local-harness.sql: a + b are a couple, c + d
-- are another, s is on their own. o holds the site owner role. Not for the
-- live project: those people don't exist there.
begin;

create temp table r (n int generated always as identity, name text, ok boolean, note text);
grant all on r to authenticated, anon;

create function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p = 'anon' then
    perform set_config('request.jwt.claims', '{}', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', public.who(p), 'role', 'authenticated',
      'app_metadata', case when p = 'o' then '{"site_role":"owner"}' else '{}' end::json)::text, true);
    set local role authenticated;
  end if;
end $$;

-- "refused" also covers "there is no such table or column", so each group
-- starts with something that has to work.
create function pg_temp.t(p_who text, p_name text, p_sql text, p_want text) returns void language plpgsql as $$
declare got text;
begin
  begin
    perform pg_temp.act(p_who);
    execute p_sql into got;
    got := coalesce(got, 'null');
  exception when others then got := 'refused'; insert into r(name, ok, note) values (p_name, p_want = 'refused', sqlerrm); reset role; return;
  end;
  reset role;
  insert into r(name, ok, note) values (p_name, got = p_want, got);
end $$;

create function pg_temp.path(p text, f text) returns text language sql as $$ select public.who(p)::text || '/' || f $$;
create function pg_temp.mk(p text, id text, shared boolean, f text) returns text language sql as $$
  select format('insert into postcard_designs (id, name, shared, width, height, back_path, layout) values (%L, %L, %L, 900, 600, %L, %L) returning ''made''',
    id, 'Card', shared, pg_temp.path(p, f), '{"message":[5,5,50,50]}') $$;

-- Entries
select pg_temp.t('a', 'an old entry has no design', $q$ select coalesce(design, 'plain') from diary_entries where body = 'Entry by a' $q$, 'plain');
select pg_temp.t('a', 'an entry can be sent in a built-in design', $q$ insert into diary_entries (couple_id, body, design) values (current_couple_id(), 'x', 'seaside') returning design $q$, 'seaside');
select pg_temp.t('a', 'an entry can be sent without a design', $q$ insert into diary_entries (couple_id, body) values (current_couple_id(), 'y') returning coalesce(design, 'plain') $q$, 'plain');
select pg_temp.t('b', 'the partner reads which design it came in', $q$ select design from diary_entries where body = 'x' $q$, 'seaside');
select pg_temp.t('a', 'a design key with odd characters is refused', $q$ insert into diary_entries (couple_id, body, design) values (current_couple_id(), 'z', '<img>') returning 'saved' $q$, 'refused');
select pg_temp.t('b', 'the partner cannot change the design on an entry they did not write', $q$ with u as (update diary_entries set design = 'airmail' where body = 'x' returning 1) select count(*)::text from u $q$, '0');

-- Designs: who can add
select pg_temp.t('a', 'you can add a design for the two of you', pg_temp.mk('a', '00000000-0000-4000-8000-0000000000a1', false, 'k1/back.jpg'), 'made');
select pg_temp.t('s', 'someone without a partner can add one too', pg_temp.mk('s', '00000000-0000-4000-8000-0000000000e1', false, 'k1/back.jpg'), 'made');
select pg_temp.t('a', 'you cannot offer one to every couple', pg_temp.mk('a', '00000000-0000-4000-8000-0000000000a2', true, 'k2/back.jpg'), 'refused');
select pg_temp.t('a', 'having made an invite does not count as running the site', $q$ select (is_pair_owner() and not is_site_owner())::text $q$, 'true');
select pg_temp.t('o', 'the site owner can offer one to every couple', pg_temp.mk('o', '00000000-0000-4000-8000-0000000000f1', true, 'k1/back.jpg'), 'made');
select pg_temp.t('c', 'you cannot add one in someone else''s name', format($q$ insert into postcard_designs (name, shared, width, height, back_path, layout, created_by) values ('x', false, 9, 6, %L, '{}', %L) returning 'made' $q$, pg_temp.path('a', 'k/back.jpg'), public.who('a')), 'refused');
select pg_temp.t('c', 'you cannot point a design at someone else''s file', format($q$ insert into postcard_designs (name, shared, width, height, back_path, layout) values ('x', false, 900, 600, %L, '{}') returning 'made' $q$, pg_temp.path('a', 'k1/back.jpg')), 'refused');
select pg_temp.t('c', 'a design needs at least one side', $q$ insert into postcard_designs (name, shared, width, height, layout) values ('x', false, 900, 600, '{}') returning 'made' $q$, 'refused');
select pg_temp.t('c', 'a design needs a name', format($q$ insert into postcard_designs (name, shared, width, height, back_path, layout) values ('  ', false, 900, 600, %L, '{}') returning 'made' $q$, pg_temp.path('c', 'k/back.jpg')), 'refused');
select pg_temp.t('c', 'a layout cannot be huge', format($q$ insert into postcard_designs (name, shared, width, height, back_path, layout) values ('x', false, 900, 600, %L, jsonb_build_object('a', (select string_agg(md5(i::text), '') from generate_series(1, 400) i))) returning 'made' $q$, pg_temp.path('c', 'k/back.jpg')), 'refused');
select pg_temp.t('anon', 'signed out: cannot add', pg_temp.mk('a', '00000000-0000-4000-8000-0000000000a9', false, 'k/back.jpg'), 'refused');

-- Designs: who can see
select pg_temp.t('b', 'your partner sees yours, and the shared one', $q$ select count(*)::text from postcard_designs $q$, '2');
select pg_temp.t('c', 'another couple sees only the shared one', $q$ select string_agg(id::text, ',') from postcard_designs $q$, '00000000-0000-4000-8000-0000000000f1');
select pg_temp.t('anon', 'signed out: sees none', $q$ select count(*)::text from postcard_designs $q$, 'refused');

-- Designs: changing
select pg_temp.t('a', 'you can rename yours', $q$ update postcard_designs set name = 'New' where id = '00000000-0000-4000-8000-0000000000a1' returning name $q$, 'New');
select pg_temp.t('b', 'your partner cannot rename yours', $q$ with u as (update postcard_designs set name = 'No' where id = '00000000-0000-4000-8000-0000000000a1' returning 1) select count(*)::text from u $q$, '0');
select pg_temp.t('a', 'you cannot switch yours to every couple afterwards', $q$ update postcard_designs set shared = true where id = '00000000-0000-4000-8000-0000000000a1' returning 'done' $q$, 'refused');
select pg_temp.t('a', 'you cannot swap its file afterwards', $q$ update postcard_designs set back_path = 'x/y' where id = '00000000-0000-4000-8000-0000000000a1' returning 'done' $q$, 'refused');
select pg_temp.t('c', 'another couple cannot retire a shared one', $q$ with u as (update postcard_designs set retired_at = now() where shared returning 1) select count(*)::text from u $q$, '0');
select pg_temp.t('a', 'you can retire yours', $q$ update postcard_designs set retired_at = now() where id = '00000000-0000-4000-8000-0000000000a1' returning 'done' $q$, 'done');
select pg_temp.t('b', 'a retired design still shows on entries sent in it', $q$ select count(*)::text from postcard_designs where retired_at is not null $q$, '1');
select pg_temp.t('a', 'nobody deletes a design outright', $q$ delete from postcard_designs returning 'gone' $q$, 'refused');

-- Hiding from the picker
select pg_temp.t('a', 'you can hide a design from your picker', $q$ insert into postcard_hidden (design) values ('seaside') returning design $q$, 'seaside');
select pg_temp.t('b', 'your partner''s picker follows', $q$ select string_agg(design, ',') from postcard_hidden $q$, 'seaside');
select pg_temp.t('c', 'another couple''s does not', $q$ select count(*)::text from postcard_hidden $q$, '0');
select pg_temp.t('c', 'you cannot hide one for someone else', format($q$ insert into postcard_hidden (user_id, design) values (%L, 'airmail') returning 'done' $q$, public.who('a')), 'refused');
select pg_temp.t('c', 'another couple cannot bring it back for you', $q$ with u as (delete from postcard_hidden returning 1) select count(*)::text from u $q$, '0');
select pg_temp.t('b', 'your partner can bring it back', $q$ with u as (delete from postcard_hidden where design = 'seaside' returning 1) select count(*)::text from u $q$, '1');

-- Names on the card
select pg_temp.t('b', 'both names, for either of you', $q$ select string_agg(name, ',' order by name) from couple_names() $q$, 'a,b');
select pg_temp.t('s', 'just yours when you have no partner', $q$ select string_agg(name, ',') from couple_names() $q$, 's');
select pg_temp.t('anon', 'signed out: no names', $q$ select count(*)::text from couple_names() $q$, 'refused');

-- Files
select pg_temp.t('a', 'you can upload into your own folder', format($q$ insert into storage.objects (bucket_id, name) values ('postcard-designs', %L) returning 'up' $q$, pg_temp.path('a', 'k1/back.jpg')), 'up');
select pg_temp.t('o', 'so can the site owner', format($q$ insert into storage.objects (bucket_id, name) values ('postcard-designs', %L), ('postcard-designs', %L) returning 'up' $q$, pg_temp.path('o', 'k1/back.jpg'), pg_temp.path('o', 'unlisted.jpg')), 'up');
select pg_temp.t('c', 'not into someone else''s folder', format($q$ insert into storage.objects (bucket_id, name) values ('postcard-designs', %L) returning 'up' $q$, pg_temp.path('a', 'x.jpg')), 'refused');
select pg_temp.t('b', 'your partner sees your file and the shared one', $q$ select count(*)::text from storage.objects where bucket_id = 'postcard-designs' $q$, '2');
select pg_temp.t('c', 'another couple sees only the file of the shared design', $q$ select string_agg(split_part(name, '/', 2) || '/' || split_part(name, '/', 3), ',') from storage.objects where bucket_id = 'postcard-designs' $q$, 'k1/back.jpg');
select pg_temp.t('c', 'and it is the shared one, not yours', format($q$ select count(*)::text from storage.objects where bucket_id = 'postcard-designs' and name like %L $q$, public.who('a') || '/%'), '0');
select pg_temp.t('c', 'another couple cannot delete it', $q$ with u as (delete from storage.objects where bucket_id = 'postcard-designs' returning 1) select count(*)::text from u $q$, '0');
select pg_temp.t('anon', 'signed out: sees no files', $q$ select count(*)::text from storage.objects where bucket_id = 'postcard-designs' $q$, '0');
select pg_temp.t('c', 'diary photos of others stay closed', $q$ select count(*)::text from storage.objects where bucket_id = 'stamp-photos' $q$, '0');
insert into r(name, ok, note) select 'the bucket is private, 5MB, photos only',
  coalesce((select not public and file_size_limit = 5242880 and allowed_mime_types = array['image/jpeg','image/png','image/webp'] from storage.buckets where id = 'postcard-designs'), false), '';

-- Leaving
delete from auth.users where id = public.who('a');
do $$ begin
  insert into r(name, ok, note) select 'deleting an account takes its designs and hidden list with it',
    not exists (select 1 from postcard_designs where created_by = public.who('a')) and not exists (select 1 from postcard_hidden where user_id = public.who('a')), '';
exception when others then insert into r(name, ok, note) values ('deleting an account takes its designs and hidden list with it', false, sqlerrm);
end $$;

select case when ok then 'pass  ' else 'FAIL  ' end || name || case when ok then '' else '   -> ' || coalesce(note, '') end from r order by n;
select 'RESULTS pass=' || count(*) filter (where ok) || ' fail=' || count(*) filter (where not ok) || ' ' from r;
rollback;
