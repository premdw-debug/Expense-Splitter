-- Lets the Data API reach the tables. RLS still decides which rows are visible.
grant select on public.profiles, public.groups, public.members, public.expenses,
  public.splits, public.settlements, public.activity to authenticated;
grant update (name, upi_id) on public.profiles to authenticated;

grant execute on function public.is_group_member(uuid), public.is_group_creator(uuid),
  public.create_group_with_creator(text, text) to authenticated;
grant execute on function public.get_group_by_invite_code(text) to anon, authenticated;
