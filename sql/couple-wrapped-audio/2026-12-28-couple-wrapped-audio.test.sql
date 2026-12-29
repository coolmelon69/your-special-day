-- Test cases for sql/couple-wrapped-audio/2026-12-28-couple-wrapped-audio.sql.
-- Rolls everything back. Uses made-up people from local-harness.sql:
-- a setter, b partner, c stranger, s solo.
begin;

create temp table r (n int generated always as identity, name text, ok boolean, note text);
grant all on r to authenticated, anon;

create function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p = 'anon' then
    perform set_config('request.jwt.claims', '{}', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', public.who(p), 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
end $$;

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

select pg_temp.t('a', 'the bucket is private and capped at 10MB', $q$ select public::text || ',' || file_size_limit::text from storage.buckets where id = 'couple-wrapped-audio' $q$, 'false,10485760');
select pg_temp.t('a', 'the bucket only allows mp3 m4a and aac types', $q$ select array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'couple-wrapped-audio' $q$, 'audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/m4a,audio/aac,audio/x-aac');

select pg_temp.t('a', 'the setter can upload into their own folder', format($q$ insert into storage.objects (bucket_id, name, metadata) values ('couple-wrapped-audio', %L, '{"mimetype":"audio/mpeg","size":1200}') returning 'saved' $q$, pg_temp.path('a', 'ours.mp3')), 'saved');
select pg_temp.t('s', 'a solo account can upload into their own folder', format($q$ insert into storage.objects (bucket_id, name, metadata) values ('couple-wrapped-audio', %L, '{"mimetype":"audio/mp4","size":800}') returning 'saved' $q$, pg_temp.path('s', 'solo.m4a')), 'saved');
select pg_temp.t('b', 'the partner can read the setter''s song', format($q$ select count(*)::text from storage.objects where bucket_id = 'couple-wrapped-audio' and name = %L $q$, pg_temp.path('a', 'ours.mp3')), '1');
select pg_temp.t('b', 'the partner cannot upload a song', format($q$ insert into storage.objects (bucket_id, name) values ('couple-wrapped-audio', %L) returning 'saved' $q$, pg_temp.path('b', 'nope.mp3')), 'refused');
select pg_temp.t('b', 'the partner cannot delete the setter''s song', format($q$ with d as (delete from storage.objects where name = %L returning 1) select count(*)::text from d $q$, pg_temp.path('a', 'ours.mp3')), '0');
select pg_temp.t('c', 'a stranger cannot read the couple''s song', format($q$ select count(*)::text from storage.objects where bucket_id = 'couple-wrapped-audio' and name = %L $q$, pg_temp.path('a', 'ours.mp3')), '0');
select pg_temp.t('c', 'a stranger cannot upload into the setter''s folder', format($q$ insert into storage.objects (bucket_id, name) values ('couple-wrapped-audio', %L) returning 'saved' $q$, pg_temp.path('a', 'stolen.mp3')), 'refused');
select pg_temp.t('anon', 'signed out cannot read the song', $q$ select count(*)::text from storage.objects where bucket_id = 'couple-wrapped-audio' $q$, '0');
select pg_temp.t('a', 'the setter can delete their song', format($q$ with d as (delete from storage.objects where name = %L returning 1) select count(*)::text from d $q$, pg_temp.path('a', 'ours.mp3')), '1');

-- Local harness cannot enforce Storage MIME/size on insert; the bucket row is the contract.
select pg_temp.t('a', 'wav is not an allowed bucket type', $q$ select ('audio/wav' = any(allowed_mime_types))::text from storage.buckets where id = 'couple-wrapped-audio' $q$, 'false');
select pg_temp.t('a', 'the size cap rejects a 10MB plus one byte file in config', $q$ select (10485761 > file_size_limit)::text from storage.buckets where id = 'couple-wrapped-audio' $q$, 'true');

select 'RESULTS pass=' || count(*) filter (where ok) || ' fail=' || count(*) filter (where not ok) from r;
select n, name, note from r where not ok order by n;

rollback;
