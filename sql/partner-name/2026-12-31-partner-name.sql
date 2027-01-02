-- The other person's name, for either of the two in a couple. profiles_select
-- only lets people read their own row, and couple_teams() answers the owner only.
create or replace function public.partner_name()
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.display_name
    from couples c
    join profiles p
      on p.user_id = case when c.owner_id = auth.uid() then c.partner_id else c.owner_id end
   where c.partner_id is not null
     and (c.owner_id = auth.uid() or c.partner_id = auth.uid())
   order by c.linked_at desc nulls last
   limit 1;
$$;

revoke all on function public.partner_name() from public, anon;
grant execute on function public.partner_name() to authenticated;
