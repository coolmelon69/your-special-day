-- Owner-set password for the "this is private" site lockscreen.
--
-- NOT RUN YET. Run on the special_day project only on your yes.
--
-- Replaces the hard-coded "admin123" that lived in the app's JavaScript (and
-- so was readable by anyone). Now:
--   * the password is stored only as a bcrypt hash in public.site_lock,
--   * only the pair owner can set or change it,
--   * anyone (including signed-out guests) can check a password and get back
--     only true/false, never the hash,
--   * if no password has been set, the lock does not block anyone (so turning
--     the lock on before setting a password can't lock the owner out of
--     /admin, which sits behind the lockscreen).
-- pgcrypto lives in the "extensions" schema on this project.

create table if not exists public.site_lock (
  id text primary key default 'global',
  password_hash text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.site_lock enable row level security;
-- No policies on purpose: only the SECURITY DEFINER functions below reach it.

-- Owner sets or changes the lock password. Raises for anyone who is not the
-- pair owner, and for a password under 4 characters.
create or replace function public.set_site_lock_password(p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_pair_owner() then
    raise exception 'only the pair owner can set the site lock password';
  end if;
  if p_password is null or length(p_password) < 4 then
    raise exception 'site lock password must be at least 4 characters';
  end if;
  insert into public.site_lock (id, password_hash, updated_at, updated_by)
    values ('global', extensions.crypt(p_password, extensions.gen_salt('bf')), now(), auth.uid())
  on conflict (id) do update
    set password_hash = excluded.password_hash,
        updated_at = now(),
        updated_by = auth.uid();
end;
$$;

-- Owner clears the lock password (turns the gate off at the data level).
create or replace function public.clear_site_lock_password()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_pair_owner() then
    raise exception 'only the pair owner can clear the site lock password';
  end if;
  update public.site_lock set password_hash = null, updated_at = now(), updated_by = auth.uid()
   where id = 'global';
end;
$$;

-- Anyone can check a password. Returns only a boolean. True when no password
-- is set, so an enabled-but-unconfigured lock never blocks anyone.
create or replace function public.verify_site_lock(p_password text)
returns boolean
language sql
security definer
stable
set search_path = public, extensions
as $$
  select case
    when not exists (select 1 from public.site_lock where id='global' and password_hash is not null)
      then true
    else exists (
      select 1 from public.site_lock
      where id='global'
        and password_hash = extensions.crypt(coalesce(p_password,''), password_hash)
    )
  end;
$$;

-- Owner-facing: is a lock password configured? (not the value). For the admin UI.
create or replace function public.site_lock_is_set()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from public.site_lock where id='global' and password_hash is not null);
$$;

revoke all on function public.set_site_lock_password(text) from public;
revoke all on function public.set_site_lock_password(text) from anon;
grant execute on function public.set_site_lock_password(text) to authenticated;

revoke all on function public.clear_site_lock_password() from public;
revoke all on function public.clear_site_lock_password() from anon;
grant execute on function public.clear_site_lock_password() to authenticated;

revoke all on function public.verify_site_lock(text) from public;
grant execute on function public.verify_site_lock(text) to anon, authenticated;

revoke all on function public.site_lock_is_set() from public;
revoke all on function public.site_lock_is_set() from anon;
grant execute on function public.site_lock_is_set() to authenticated;

-- Seal the hash table from direct client access (RLS already blocks rows, but
-- Supabase grants new tables to anon/authenticated by default). Only the
-- SECURITY DEFINER functions above touch it.
revoke all on table public.site_lock from anon, authenticated;
