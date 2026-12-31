-- Short typeable invite codes, with optional expiry.
alter table public.groups add column invite_expires_at timestamptz; -- null = never

-- 8 characters, without lookalikes (0/O, 1/I/L)
create function public.new_invite_code() returns text
language sql volatile set search_path = public, extensions as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(b, i) % 31 + 1, 1), '')
  from (select gen_random_bytes(8) as b) r, generate_series(0, 7) i;
$$;
alter table public.groups alter column invite_code set default public.new_invite_code();

-- The stored code for what someone typed or clicked, or null if wrong or expired
create function public.live_invite_code(p_code text) returns text
language sql stable security definer set search_path = public as $$
  select invite_code from groups
  where invite_code in (p_code, upper(regexp_replace(p_code, '[\s-]', '', 'g')))
    and (invite_expires_at is null or invite_expires_at > now());
$$;

alter function public.get_group_by_invite_code(text) rename to get_group_by_invite_code_v1;
create function public.get_group_by_invite_code(p_invite_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.get_group_by_invite_code_v1(public.live_invite_code(p_invite_code));
$$;

alter function public.request_join_group(text,uuid,text) rename to request_join_group_v1;
create function public.request_join_group(
  p_invite_code text, p_claim_member_id uuid default null, p_display_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_code text := public.live_invite_code(p_invite_code);
begin
  if v_code is null then raise exception 'This invite is not valid or has expired'; end if;
  return public.request_join_group_v1(v_code, p_claim_member_id, p_display_name);
end $$;

drop function public.reset_invite_code(uuid);
create function public.reset_invite_code(p_group_id uuid, p_expires_in_days int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_group_creator(p_group_id) then raise exception 'Only the group creator can reset the link'; end if;
  if p_expires_in_days not in (1, 7) then raise exception 'Choose 1 day, 7 days or never'; end if;
  update groups set invite_code = public.new_invite_code(),
    invite_expires_at = now() + make_interval(days => p_expires_in_days) where id = p_group_id;
  insert into activity (group_id, actor, action) values (p_group_id, auth.uid(), 'invite_reset');
end $$;

revoke execute on function public.new_invite_code(), public.live_invite_code(text),
  public.get_group_by_invite_code_v1(text), public.request_join_group_v1(text,uuid,text)
  from public, anon, authenticated;
revoke execute on function public.request_join_group(text,uuid,text), public.reset_invite_code(uuid,int) from public, anon;
grant execute on function public.get_group_by_invite_code(text) to anon, authenticated;
grant execute on function public.request_join_group(text,uuid,text), public.reset_invite_code(uuid,int) to authenticated;
