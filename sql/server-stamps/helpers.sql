-- LOCAL ONLY. Shared by the two test files here.
create temp table results (n serial, name text, ok boolean, got text);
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
create function pg_temp.ok(p_name text, p_ok boolean, p_got text default null) returns void language sql as $$
  insert into results (name, ok, got) values (p_name, coalesce(p_ok, false), p_got);
$$;
create function pg_temp.j(p text) returns jsonb language sql as $$ select case when p not like 'ERROR%' then p::jsonb end $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select (repeat(p, 8) || '-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.pair() returns uuid language sql as $$ select id from couples where invite_code = 'COUPL1' $$;
create function pg_temp.stop(p_id text, p_time text, p_title text, p_who text, p_pair uuid, p_n int, p_located boolean default true, p_hidden boolean default false) returns void language sql as $$
  insert into custom_stamps (id, "time", title, user_id, couple_id, location, hidden, created_at)
  values (p_id, p_time, p_title, pg_temp.id(p_who), p_pair, case when p_located then '{"latitude":3,"longitude":101,"radius":100}'::jsonb end, p_hidden, '2026-01-01'::timestamptz + p_n * interval '1 minute');
$$;
create function pg_temp.coupon(p_id text, p_who text, p_pair uuid, p_stamps int, p_price int default 0, p_hidden boolean default false) returns void language sql as $$
  insert into custom_coupons (id, title, user_id, couple_id, required_stamps, price_coins, hidden)
  values (p_id, p_id, pg_temp.id(p_who), p_pair, p_stamps, p_price, p_hidden);
$$;
-- What the new site sends when a stop is collected. 3,101 is where the stops are.
create function pg_temp.collect(p_who text, p_key text, p_lat float8 default 3, p_lng float8 default 101, p_at timestamptz default now() - interval '1 minute', p_image text default null, p_next text default null) returns text language sql as $$
  select pg_temp.run(p_who, format('select collect_stamp(%L, %L, %L, %L, %L, %L)', p_key, p_at, p_lat, p_lng, p_image, p_next));
$$;
create function pg_temp.redeem(p_who text, p_key text, p_total int default 99) returns text language sql as $$
  select coalesce(pg_temp.j(pg_temp.run(p_who, format('select redeem_coupon(%L, %L)', p_key, p_total))) ->> 'status', 'ERROR');
$$;
-- What a person's screen shows for a stop, read as the site reads it.
create function pg_temp.see(p_who text, p_key text) returns text language sql as $$
  select coalesce(pg_temp.run(p_who, format('select case when is_past then ''collected'' else ''open'' end from stamps_progress where stamp_key = %L and case when current_couple_id() is null then couple_id is null and user_id = auth.uid() else couple_id = current_couple_id() end', p_key)), 'none');
$$;
create function pg_temp.spent(p_who text) returns text language sql as $$
  select coalesce((select redeemed_coupon_ids::text from coupon_achievements where user_id = pg_temp.id(p_who) or couple_id = (select couple_id from profiles where user_id = pg_temp.id(p_who))), 'none');
$$;
-- How many rows a write touched; an error counts as none.
create function pg_temp.touched(p_who text, p_sql text) returns int language plpgsql as $$
declare v text := pg_temp.run(p_who, 'with w as (' || p_sql || ' returning 1) select count(*) from w');
begin return case when v ~ '^\d+$' then v::int else 0 end; end $$;
