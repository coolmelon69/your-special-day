-- Gifts sent with a diary page.
--
-- One partner picks a drawn gift while writing a page and pays for it with
-- coins. It reaches the other one wrapped, and stays with them once opened.
-- Gifts are keepsakes: nothing in the bag or the shop is involved.
--
-- Nothing that exists is changed or replaced. Giving coins back hangs off the
-- rows themselves (triggers), so unlink_couple and delete_account_data stay as
-- they are and can't forget it.
--
-- Also here: the first page someone writes on a day pays a few coins, at their
-- couple's own amount (Customise, "Payouts"). 0 switches it off.
--
-- Run this BEFORE the site is deployed. The site that is live now keeps working
-- after it. Run it in one transaction; a second run fails on the first line and
-- changes nothing. Tests: bash sql/diary-gifts/run-local.sh

create table public.diary_gifts (
  id         uuid primary key default gen_random_uuid(),
  -- Null once an opened gift's page has been torn out.
  entry_id   uuid unique references public.diary_entries(id) on delete set null,
  couple_id  uuid references public.couples(id) on delete set null,
  -- Null once the sender has deleted their account.
  from_user  uuid references auth.users(id) on delete set null,
  to_user    uuid not null references auth.users(id) on delete cascade,
  gift       text not null check (gift ~ '^[a-z-]{1,24}$'),
  -- What was paid, so that is what comes back.
  price      integer not null check (price >= 0),
  sent_at    timestamptz not null default now(),
  opened_at  timestamptz
);
create index diary_gifts_to_idx on public.diary_gifts (to_user);
create index diary_gifts_from_idx on public.diary_gifts (from_user);
create index diary_gifts_couple_idx on public.diary_gifts (couple_id);

-- No rules and no grants: the app reads and writes it only through the
-- functions below, which keep a wrapped gift a secret.
alter table public.diary_gifts enable row level security;
revoke all on public.diary_gifts from anon, authenticated;

-- The price list. Keep in step with src/utils/gifts.ts; gifts.check.ts compares them.
create function public.gift_price(p_gift text) returns integer
language sql immutable set search_path = public as $$
  select case p_gift
    when 'daisy' then 4
    when 'balloon' then 6
    when 'rose' then 8
    when 'cake' then 12
    when 'chocolates' then 15
    when 'bear' then 25
    when 'bouquet' then 30
    when 'globe' then 40
  end
$$;
revoke execute on function public.gift_price(text) from public, anon, authenticated;

-- ─── sending: the page, the gift and the coins, all or nothing ───
-- p_id is made up by the phone and becomes the page's id, so sending the same
-- page again (a double tap, a reply lost on the way) finds the first one and
-- pays nothing. p_price is what the sender was shown, never what is charged: a
-- phone holding an old price is told so instead of paying a different one.
create function public.send_gift_page(
  p_id uuid, p_entry_date date, p_title text, p_body text, p_mood text, p_design text, p_gift text, p_price integer
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me      uuid := auth.uid();
  v_price   integer := gift_price(p_gift);
  v_coins   integer;
  v_couple  uuid;
  v_partner uuid;
  v_entry   diary_entries%rowtype;
begin
  if v_me is null then raise exception 'sign in first'; end if;
  if v_price is null then raise exception 'unknown gift: %', p_gift; end if;
  if p_id is null then raise exception 'a page needs an id'; end if;

  -- Two sends from the same person queue up here.
  select coins, couple_id into v_coins, v_couple from profiles where user_id = v_me for update;
  if not found then raise exception 'no profile'; end if;

  select * into v_entry from diary_entries where id = p_id;
  if found then
    if v_entry.user_id = v_me and exists (select 1 from diary_gifts where entry_id = p_id and from_user = v_me) then
      return jsonb_build_object('status', 'sent', 'entry', to_jsonb(v_entry), 'coins', v_coins);
    end if;
    raise exception 'that page already exists';
  end if;

  select case when owner_id = v_me then partner_id else owner_id end into v_partner
    from couples where id = v_couple and partner_id is not null and v_me in (owner_id, partner_id);
  if v_partner is null then return jsonb_build_object('status', 'no_partner', 'coins', v_coins); end if;
  if p_price is distinct from v_price then return jsonb_build_object('status', 'price', 'coins', v_coins); end if;
  if v_coins < v_price then return jsonb_build_object('status', 'short', 'coins', v_coins); end if;

  insert into diary_entries (id, user_id, couple_id, entry_date, title, body, mood, design)
    values (p_id, v_me, v_couple, p_entry_date, p_title, p_body, p_mood, p_design)
    returning * into v_entry;
  insert into diary_gifts (entry_id, couple_id, from_user, to_user, gift, price)
    values (p_id, v_couple, v_me, v_partner, p_gift, v_price);
  update profiles set coins = coins - v_price where user_id = v_me returning coins into v_coins;
  return jsonb_build_object('status', 'sent', 'entry', to_jsonb(v_entry), 'coins', v_coins);
end $$;
revoke execute on function public.send_gift_page(uuid, date, text, text, text, text, text, integer) from public, anon;
grant execute on function public.send_gift_page(uuid, date, text, text, text, text, text, integer) to authenticated;

-- ─── seeing them ───
-- Everything sent to or by the caller. What's inside an unopened one is left out
-- for the person it's for, its price included, since that would give it away.
create function public.my_diary_gifts()
returns table (id uuid, entry_id uuid, gift text, price integer, sent_at timestamptz, opened_at timestamptz, mine boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.entry_id,
         case when g.opened_at is not null or g.from_user is not distinct from auth.uid() then g.gift end,
         case when g.opened_at is not null or g.from_user is not distinct from auth.uid() then g.price end,
         g.sent_at, g.opened_at, g.from_user is not distinct from auth.uid()
    from diary_gifts g
   where auth.uid() is not null and (g.to_user = auth.uid() or g.from_user = auth.uid())
   order by g.sent_at desc
$$;
revoke execute on function public.my_diary_gifts() from public, anon;
grant execute on function public.my_diary_gifts() to authenticated;

-- ─── opening: only the person it's for, and the first time is the one kept ───
create function public.open_diary_gift(p_id uuid) returns text
language sql security definer set search_path = public as $$
  update diary_gifts set opened_at = coalesce(opened_at, now())
   where id = p_id and to_user = auth.uid()
  returning gift
$$;
revoke execute on function public.open_diary_gift(uuid) from public, anon;
grant execute on function public.open_diary_gift(uuid) to authenticated;

-- ─── giving coins back ───
-- An unopened gift can go in three ways: its page is torn out, the couple
-- unlinks, or the person it was for deletes their account. Each one deletes the
-- row, and deleting an unopened row is what gives the coins back. An opened one
-- isn't deleted by the first two; it only loses its page or its couple.
create function public.refund_unopened_gift() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.opened_at is null then
    update profiles set coins = coins + old.price where user_id = old.from_user;
  end if;
  return null;
end $$;
create function public.drop_unopened_page_gift() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from diary_gifts where entry_id = old.id and opened_at is null;
  return old;
end $$;
create function public.drop_unopened_couple_gifts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from diary_gifts where couple_id = old.id and opened_at is null;
  return old;
end $$;
revoke execute on function public.refund_unopened_gift(), public.drop_unopened_page_gift(), public.drop_unopened_couple_gifts()
  from public, anon, authenticated;
create trigger diary_gifts_refund after delete on public.diary_gifts
  for each row execute function public.refund_unopened_gift();
create trigger diary_entries_drop_gift before delete on public.diary_entries
  for each row execute function public.drop_unopened_page_gift();
create trigger couples_drop_gifts before delete on public.couples
  for each row execute function public.drop_unopened_couple_gifts();

-- ─── a few coins for the day's first page ───
-- Apart from award_coins, which stops after 100 payouts a person.
alter table public.profiles add column page_paid_on date;
insert into public.coin_rewards (owner_id, key, amount)
  select distinct owner_id, 'page', 3 from public.coin_rewards
  on conflict do nothing;

create function public.pay_for_first_page() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- The server's own day, in Malaysia. The page's date is the writer's to pick.
  v_today  date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_amount integer;
begin
  if new.user_id is distinct from auth.uid() then return null; end if;
  select amount into v_amount from coin_rewards
   where key = 'page' and owner_id is not distinct from my_shop_owner();
  if coalesce(v_amount, 0) > 0 then
    update profiles set coins = coins + v_amount, page_paid_on = v_today
     where user_id = new.user_id and (page_paid_on is null or page_paid_on < v_today);
  end if;
  return null;
end $$;
revoke execute on function public.pay_for_first_page() from public, anon, authenticated;
create trigger diary_entries_pay after insert on public.diary_entries
  for each row execute function public.pay_for_first_page();
