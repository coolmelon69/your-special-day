-- Push keys that the notify-partner sender makes and keeps itself.
-- One row at most. Only the service role (the sender) can read or write it;
-- signed-in users and visitors have no access at all. The app gets only the
-- public half, through the sender.
-- Tests: cases 12-15 in sql/push/2026-12-20-push.test.sql.

create table if not exists public.push_vapid_keys (
  id           smallint primary key default 1 check (id = 1),
  public_key   text not null check (char_length(public_key) between 1 and 200),
  private_key  text not null check (char_length(private_key) between 1 and 200),
  created_at   timestamptz not null default now()
);

revoke all on public.push_vapid_keys from public, anon, authenticated;
grant select, insert on public.push_vapid_keys to service_role;

alter table public.push_vapid_keys enable row level security;
-- No policies on purpose: only the service role, which bypasses RLS, gets in.
