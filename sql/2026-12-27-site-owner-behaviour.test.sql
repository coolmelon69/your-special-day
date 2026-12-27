-- Behaviour test: only the site owner changes whole-site settings, and each
-- couple keeps what is its own. Critical issue #2, Dec 27.
--
-- Safe to run in the Supabase SQL editor: everything happens inside one
-- transaction that ends with ROLLBACK, so no user, couple, setting or
-- password it touches is kept. Run it before and after
-- sql/2026-12-19-site-lock-owner.sql and sql/2026-12-19-per-couple-wrapped-text.sql.
-- Every row should say pass after both. Before, the "new account" rows fail
-- (that is the hole), and the couple_wrapped_copy rows fail because the table
-- doesn't exist yet.
--
-- Accounts it makes up (all rolled back):
--   new_user   brand-new email signup that has made a partner invite
--   anon_user  anonymous sign-in that has made a partner invite
--   setter     owner of couple X, linked with partner
--   partner    partner of couple X
--   site_owner a token carrying app_metadata site_role = owner

begin;

create temp table _ids (name text primary key, id uuid);
insert into _ids values
  ('new_user', gen_random_uuid()), ('anon_user', gen_random_uuid()),
  ('setter', gen_random_uuid()), ('partner', gen_random_uuid()),
  ('site_owner', gen_random_uuid()), ('couple_x', gen_random_uuid());

insert into auth.users (id, instance_id, aud, role, email, is_anonymous,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       case when name = 'anon_user' then null else name || '-' || left(id::text, 8) || '@test.invalid' end,
       name = 'anon_user', '{}'::jsonb, '{}'::jsonb, now(), now()
from _ids where name <> 'couple_x';

insert into public.couples (id, owner_id, partner_id, invite_code, code_expires_at, linked_at)
select (select id from _ids where name = 'couple_x'),
       (select id from _ids where name = 'setter'),
       (select id from _ids where name = 'partner'),
       'TST' || upper(left(md5(random()::text), 5)), now() + interval '1 day', now();

-- Run one statement as one of the made-up accounts. Returns the number of
-- rows it touched, or 'error' when the database refused it.
create function pg_temp.as_user(p_name text, p_sql text) returns text
language plpgsql as $$
declare
  v_id uuid := (select id from _ids where name = p_name);
  v_n int;
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', v_id, 'role', 'authenticated',
    'is_anonymous', p_name = 'anon_user',
    'app_metadata', case when p_name = 'site_owner'
                         then json_build_object('site_role', 'owner')
                         else json_build_object('provider', case when p_name = 'anon_user' then 'anonymous' else 'email' end) end
  )::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
    get diagnostics v_n = row_count;
  exception when others then
    execute 'reset role';
    return 'error';
  end;
  execute 'reset role';
  return v_n::text;
end $$;

create temp table _results (n serial, check_name text, got text, want text);

create function pg_temp.check(p_name text, p_got text, p_want text) returns void
language sql as $$ insert into _results (check_name, got, want) values (p_name, p_got, p_want) $$;

do $$
declare
  x text := (select id::text from _ids where name = 'couple_x');
  gas int := (select count(*) from public.global_admin_settings);
  tcc int := (select count(*) from public.trainer_card_config);
  wtc int := (select count(*) from public.wrapped_template_copy);
  who text;
begin
  -- 0. The new accounts make an invite, which makes them a "pair owner".
  perform pg_temp.check('new account can make a partner invite',
    pg_temp.as_user('new_user', 'select public.create_invite()'), '1');
  perform pg_temp.check('anonymous account can make a partner invite',
    pg_temp.as_user('anon_user', 'select public.create_invite()'), '1');

  -- 1. Every whole-site setting refuses them, and the partner and setter of a
  --    real couple too. Updates and deletes touch 0 rows; inserts and the
  --    lock password functions raise.
  foreach who in array array['new_user', 'anon_user', 'setter', 'partner'] loop
    perform pg_temp.check(who || ': switch the site lock or trainer card',
      pg_temp.as_user(who, 'update public.global_admin_settings set site_lock_enabled = not site_lock_enabled, trainer_card_enabled = not trainer_card_enabled'), '0');
    perform pg_temp.check(who || ': add a global settings row',
      pg_temp.as_user(who, $q$insert into public.global_admin_settings (id) values ('test-' || gen_random_uuid())$q$), 'error');
    perform pg_temp.check(who || ': delete the global settings',
      pg_temp.as_user(who, 'delete from public.global_admin_settings'), '0');
    perform pg_temp.check(who || ': set the site lock password',
      pg_temp.as_user(who, $q$select public.set_site_lock_password('test-password')$q$), 'error');
    perform pg_temp.check(who || ': clear the site lock password',
      pg_temp.as_user(who, 'select public.clear_site_lock_password()'), 'error');
    perform pg_temp.check(who || ': change the trainer XP rules',
      pg_temp.as_user(who, 'update public.trainer_card_config set updated_at = now()'), '0');
    perform pg_temp.check(who || ': change the starting Wrapped text',
      pg_temp.as_user(who, $q$update public.wrapped_template_copy set content = '{}'::jsonb$q$), '0');
  end loop;

  -- 2. The site owner can change all of them.
  perform pg_temp.check('site owner: switch the site lock or trainer card',
    pg_temp.as_user('site_owner', 'update public.global_admin_settings set site_lock_enabled = site_lock_enabled'), gas::text);
  perform pg_temp.check('site owner: set the site lock password',
    pg_temp.as_user('site_owner', $q$select public.set_site_lock_password('test-password')$q$), '1');
  perform pg_temp.check('site owner: change the trainer XP rules',
    pg_temp.as_user('site_owner', 'update public.trainer_card_config set updated_at = now()'), tcc::text);
  perform pg_temp.check('site owner: change the starting Wrapped text',
    pg_temp.as_user('site_owner', 'update public.wrapped_template_copy set content = content'), wtc::text);

  -- 3. Each couple keeps its own Wrapped text.
  perform pg_temp.check('setter: save their couple''s Wrapped text',
    pg_temp.as_user('setter', format($q$insert into public.couple_wrapped_copy (id, user_id, couple_id, content) values (%L, %L, %L, '{}')$q$,
      'couple:' || x, (select id from _ids where name = 'setter'), x)), '1');
  perform pg_temp.check('partner: can read their couple''s Wrapped text',
    pg_temp.as_user('partner', format('select 1 from public.couple_wrapped_copy where id = %L', 'couple:' || x)), '1');
  perform pg_temp.check('partner: cannot change their couple''s Wrapped text',
    pg_temp.as_user('partner', format($q$update public.couple_wrapped_copy set content = '{"x":1}' where id = %L$q$, 'couple:' || x)), '0');
  perform pg_temp.check('new account: cannot read another couple''s Wrapped text',
    pg_temp.as_user('new_user', format('select 1 from public.couple_wrapped_copy where id = %L', 'couple:' || x)), '0');
  perform pg_temp.check('new account: cannot write another couple''s Wrapped text',
    pg_temp.as_user('new_user', format($q$insert into public.couple_wrapped_copy (id, user_id, couple_id, content) values (%L, %L, %L, '{}') on conflict (id) do update set content = excluded.content$q$,
      'couple:' || x, (select id from _ids where name = 'new_user'), x)), 'error');
  perform pg_temp.check('new account: can save its own solo Wrapped text',
    pg_temp.as_user('new_user', format($q$insert into public.couple_wrapped_copy (id, user_id, couple_id, content) values (%L, %L, null, '{}')$q$,
      'user:' || (select id from _ids where name = 'new_user'), (select id from _ids where name = 'new_user'))), '1');
end $$;

select n, check_name, got, want, case when got = want then 'pass' else 'FAIL' end as result
from _results order by n;

rollback;
