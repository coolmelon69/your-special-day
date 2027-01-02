-- Whose invite is this? The "Link with Aina?" screen shows the first name of
-- whoever made the code, before the two are linked.
--
-- Answers only someone signed in, only for a code that would work right now,
-- and only with the first name. Everyone else, and every other code, gets null,
-- so a wrong code can't be told apart from an expired or a used one.
--
-- Changes no table and no row. Safe to run twice. Until it has run, the screen
-- says "your partner" instead of a name.
create or replace function public.invite_from(p_code text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select split_part(btrim(regexp_replace(p.display_name, '\s+', ' ', 'g')), ' ', 1)
    from couples c
    join profiles p on p.user_id = c.owner_id
   where auth.uid() is not null
     and c.invite_code = upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'))
     and c.partner_id is null
     and c.code_expires_at >= now()
     and c.owner_id <> auth.uid()
     and p.couple_id is null
   limit 1;
$$;

revoke all on function public.invite_from(text) from public, anon;
grant execute on function public.invite_from(text) to authenticated;
notify pgrst, 'reload schema';
