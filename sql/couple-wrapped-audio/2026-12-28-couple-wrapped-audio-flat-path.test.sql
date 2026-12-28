-- Test cases for the flat-path follow-up. Rolls everything back.
begin;

create temp table r (n int generated always as identity, name text, ok boolean, note text);
grant all on r to authenticated, anon;

create function pg_temp.act(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', public.who(p), 'role', 'authenticated')::text, true);
  set local role authenticated;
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

select pg_temp.t('a', 'a flat owner path still uploads', format($q$ insert into storage.objects (bucket_id, name) values ('couple-wrapped-audio', %L) returning 'saved' $q$, public.who('a') || '/flat.mp3'), 'saved');
select pg_temp.t('a', 'a nested path is refused', format($q$ insert into storage.objects (bucket_id, name) values ('couple-wrapped-audio', %L) returning 'saved' $q$, public.who('a') || '/nested/ours.mp3'), 'refused');
select pg_temp.t('a', 'renaming onto a nested path is refused', format($q$ with u as (update storage.objects set name = %L where name = %L returning 1) select count(*)::text from u $q$, public.who('a') || '/nested/moved.mp3', public.who('a') || '/flat.mp3'), 'refused');

select 'RESULTS pass=' || count(*) filter (where ok) || ' fail=' || count(*) filter (where not ok) from r;
select n, name, note from r where not ok order by n;

rollback;
