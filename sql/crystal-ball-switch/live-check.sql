-- Run on the real database after the change. Everything is rolled back, and
-- the switch stays as it was. It returns yes or no, never who.
begin;
create temp table live_check (n serial, name text, ok boolean);
grant all on live_check, live_check_n_seq to anon, authenticated;
do $$
declare
  v_setter uuid; v_n int; v_was boolean; v_ok boolean;
begin
  select owner_id into strict v_setter from couples limit 1;
  select crystal_ball_enabled into strict v_was from global_admin_settings;

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  insert into live_check (name, ok) values ('a visitor can read the switch', (select crystal_ball_enabled = v_was from global_admin_settings));
  begin update global_admin_settings set crystal_ball_enabled = not v_was; get diagnostics v_n = row_count; v_ok := v_n = 0; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('and cannot change it', v_ok);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_setter, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update global_admin_settings set crystal_ball_enabled = not v_was;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('whoever set up a couple cannot change it', v_n = 0);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_setter, 'role', 'authenticated', 'app_metadata', json_build_object('site_role', 'owner'))::text, true);
  set local role authenticated;
  update global_admin_settings set crystal_ball_enabled = not v_was;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('a site owner can', v_n = 1 and (select crystal_ball_enabled = not v_was from global_admin_settings));
  update global_admin_settings set crystal_ball_enabled = v_was, site_lock_enabled = site_lock_enabled;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('and the lock still works beside it', v_n = 1);
  begin update global_admin_settings set trainer_card_enabled = trainer_card_enabled; v_ok := false; exception when insufficient_privilege then v_ok := true; end;
  insert into live_check (name, ok) values ('nothing else in that row opened up', v_ok);
  reset role;
end $$;
select string_agg((case when ok then 'pass  ' else 'FAIL  ' end) || name, E'\n' order by n) as result from live_check;
rollback;
