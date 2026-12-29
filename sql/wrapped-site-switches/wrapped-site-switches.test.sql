-- LOCAL ONLY. Happy path for the two Wrapped switches: they start on, a
-- partner can read them, and a site owner can turn each one off and on.
begin;
create temp table results (n serial, name text, ok boolean, got text);

create function pg_temp.run(p_who text, p_sql text) returns text language plpgsql as $$
declare v text; v_who text := left(p_who, 1);
begin
  perform set_config('request.jwt.claims', case when p_who is null then '{}' else
    json_build_object('sub', repeat(v_who, 8) || '-0000-0000-0000-000000000000', 'app_metadata',
      case when p_who like '%+' then '{"site_role":"owner"}'::json else '{"provider":"email"}'::json end)::text end, true);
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
  insert into results (name, ok, got) values (p_name, p_got is not distinct from p_want and coalesce(p_got, '') not like 'ERROR%', p_got);
$$;
create function pg_temp.rows_of(p_who text, p_sql text) returns text language sql as $$
  select pg_temp.run(p_who, format('with u as (%s returning 1) select count(*) from u', p_sql));
$$;

select pg_temp.is('wrapped starts on', pg_temp.run('b', 'select wrapped_enabled from global_admin_settings'), 'true');
select pg_temp.is('custom song starts on', pg_temp.run('b', 'select wrapped_custom_audio_enabled from global_admin_settings'), 'true');
select pg_temp.is('owner turns wrapped off', pg_temp.rows_of('1+', 'update global_admin_settings set wrapped_enabled = false, last_modified = now(), updated_at = now()'), '1');
select pg_temp.is('partner sees wrapped off', pg_temp.run('b', 'select wrapped_enabled from global_admin_settings'), 'false');
select pg_temp.is('owner turns wrapped on', pg_temp.rows_of('1+', 'update global_admin_settings set wrapped_enabled = true'), '1');
select pg_temp.is('owner turns custom song off', pg_temp.rows_of('1+', 'update global_admin_settings set wrapped_custom_audio_enabled = false'), '1');
select pg_temp.is('partner sees custom song off', pg_temp.run('b', 'select wrapped_custom_audio_enabled from global_admin_settings'), 'false');
select pg_temp.is('owner turns custom song on', pg_temp.rows_of('1+', 'update global_admin_settings set wrapped_custom_audio_enabled = true'), '1');

select case when ok then 'pass' else 'FAIL' end, name, case when ok then '' else coalesce('got ' || got, 'got nothing') end from results order by n;
select count(*) filter (where ok), count(*) filter (where not ok) from results;
rollback;
