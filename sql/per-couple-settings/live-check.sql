-- Run on the real database after step 2. Everything is rolled back, and the
-- site lock is never switched. It acts as real accounts, so it returns yes or
-- no, never who.
begin;
create temp table live_check (n serial, name text, ok boolean);
grant all on live_check, live_check_n_seq to authenticated;
do $$
declare
  v_owner uuid; v_partner uuid; v_solo uuid; v_n int; v_ok boolean; v_before jsonb; v_lock boolean;
  v_role json := '{"site_role":"owner"}';
begin
  select owner_id, partner_id into strict v_owner, v_partner from couples where partner_id is not null;
  select u.id into v_solo from auth.users u join profiles p on p.user_id = u.id
   where p.couple_id is null and not exists (select 1 from couples c where u.id in (c.owner_id, c.partner_id)) limit 1;
  select to_jsonb(s) into v_before from couple_settings s where owner_id = v_owner;
  select site_lock_enabled into v_lock from global_admin_settings;
  insert into live_check (name, ok) values
    ('the couple''s ranks are the ones the site used', v_before -> 'trainer_config' = (select content from trainer_card_config where id = 'global')),
    ('so are their card switch and hidden stops and coupons', (select (s.trainer_card_enabled, s.disabled_default_stamps, s.disabled_default_coupons) = (g.trainer_card_enabled, g.disabled_default_stamps, g.disabled_default_coupons) from couple_settings s, global_admin_settings g where s.owner_id = v_owner)),
    ('a test account with no partner was found', v_solo is not null),
    ('deleting an account hands them over', pg_get_functiondef('public.delete_account_data'::regproc) like '%update couple_settings set owner_id = v_partner%');

  -- A stranger makes an invite, which makes them a couple's owner.
  perform set_config('request.jwt.claims', json_build_object('sub', v_solo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform create_invite();
  update global_admin_settings set site_lock_enabled = site_lock_enabled;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('setting up a couple does not reach the site lock', v_n = 0);
  begin perform set_site_lock_password('live-check'); v_ok := false; exception when others then v_ok := true; end;
  insert into live_check (name, ok) values ('nor its password', v_ok);
  insert into couple_settings (owner_id, disabled_default_coupons) values (v_solo, '{1}')
    on conflict (owner_id) do update set disabled_default_coupons = excluded.disabled_default_coupons;
  update couple_settings set trainer_card_enabled = false where owner_id <> v_solo;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('they save their own settings and nobody else''s', v_n = 0 and my_couple_settings() ->> 'disabled_default_coupons' = '[1]');
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_partner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into live_check (name, ok) values ('the partner reads the couple''s settings', my_couple_settings() = v_before - 'owner_id' - 'updated_at');
  update couple_settings set trainer_card_enabled = false;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('and cannot change them', v_n = 0);
  reset role;

  -- Without the site owner role, whoever set the couple up still can.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update couple_settings set trainer_card_enabled = false;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('whoever set the couple up can', v_n = 1);
  reset role;

  -- A site owner in no couple.
  perform set_config('request.jwt.claims', json_build_object('sub', v_solo, 'role', 'authenticated', 'app_metadata', v_role)::text, true);
  set local role authenticated;
  update global_admin_settings set site_lock_enabled = site_lock_enabled;
  get diagnostics v_n = row_count;
  insert into live_check (name, ok) values ('a site owner in no couple can work the lock', v_n = 1);
  begin update global_admin_settings set trainer_card_enabled = false; v_ok := false; exception when others then v_ok := true; end;
  insert into live_check (name, ok) values ('and nothing else in that row', v_ok);
  begin insert into postcard_designs (created_by, name, shared, width, height, front_path) values (v_solo, 'x', true, 10, 10, v_solo || '/x.jpg'); v_ok := false; exception when others then v_ok := true; end;
  insert into live_check (name, ok) values ('nor offer a diary card to every couple', v_ok);
  begin perform 1 from trainer_card_config; v_ok := false; exception when others then v_ok := true; end;
  insert into live_check (name, ok) values ('the old shared ranks are closed', v_ok);
  reset role;
  insert into live_check (name, ok) values ('the lock was not switched', (select site_lock_enabled = v_lock from global_admin_settings));
end $$;
select string_agg((case when ok then 'pass  ' else 'FAIL  ' end) || name, E'\n' order by n) as result from live_check;
rollback;
