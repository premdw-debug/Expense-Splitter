-- Tighten default Postgres PUBLIC execute grants flagged by Supabase Security Advisors.
-- Only get_group_by_invite_code(text) should be callable by anon.
revoke execute on function
  public.create_group_with_creator(text, text),
  public.is_group_member(uuid),
  public.is_group_creator(uuid)
from public, anon;

revoke execute on function
  public.handle_new_user()
from public, anon, authenticated;

grant execute on function
  public.create_group_with_creator(text, text),
  public.is_group_member(uuid),
  public.is_group_creator(uuid)
to authenticated;
