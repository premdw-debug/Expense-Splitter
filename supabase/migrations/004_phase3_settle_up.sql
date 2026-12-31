alter table public.settlements add column request_key uuid;
update public.settlements set request_key = gen_random_uuid() where request_key is null;
alter table public.settlements alter column request_key set not null;
alter table public.settlements add constraint settlements_request_key_key unique (request_key);

drop function if exists public.record_settlement(uuid, uuid, uuid, bigint);

create function public.record_settlement(
  p_group_id uuid, p_from_member uuid, p_to_member uuid, p_amount_paise bigint, p_request_key uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_to members%rowtype; v_old settlements%rowtype; v_id uuid; v_confirm boolean;
begin
  if not public.is_group_member(p_group_id) then raise exception 'Not a member of this group'; end if;
  if p_from_member = p_to_member then raise exception 'Payer and receiver must be different people'; end if;
  select * into v_to from members where id = p_to_member and group_id = p_group_id;
  if not found or not exists (select 1 from members where id = p_from_member and group_id = p_group_id) then
    raise exception 'Both people must belong to this group';
  end if;
  v_confirm := coalesce(v_to.user_id = auth.uid(), public.is_group_creator(p_group_id));
  insert into settlements (group_id, from_member, to_member, amount_paise, status, created_by, confirmed_at, confirmed_by, request_key)
  values (p_group_id, p_from_member, p_to_member, p_amount_paise,
    case when v_confirm then 'confirmed' else 'pending' end, auth.uid(),
    case when v_confirm then now() end, case when v_confirm then auth.uid() end, p_request_key)
  on conflict (request_key) do nothing
  returning id into v_id;

  if v_id is null then -- a retry: it must describe the same payment by the same person
    select * into v_old from settlements where request_key = p_request_key;
    if (v_old.group_id, v_old.from_member, v_old.to_member, v_old.amount_paise, v_old.created_by)
       is distinct from (p_group_id, p_from_member, p_to_member, p_amount_paise, auth.uid()) then
      raise exception 'This request was already used for a different payment. Reload and check before retrying.';
    end if;
    return v_old.id;
  end if;

  insert into activity (group_id, actor, action, details)
  values (p_group_id, auth.uid(), 'settlement_recorded', jsonb_build_object('settlement_id', v_id));
  return v_id;
end $$;

-- Creator only: who is asking to claim each name. Returns no rows for anyone else.
create function public.get_pending_claims(p_group_id uuid)
returns table (member_id uuid, display_name text, claimant_name text, claimant_email text)
language sql stable security definer set search_path = public as $$
  select m.id, m.display_name, p.name, u.email::text
  from public.members m
  join auth.users u on u.id = m.pending_user_id
  left join public.profiles p on p.id = m.pending_user_id
  where m.group_id = p_group_id and public.is_group_creator(p_group_id);
$$;

revoke execute on function public.record_settlement(uuid, uuid, uuid, bigint, uuid), public.get_pending_claims(uuid) from public, anon;
grant execute on function public.record_settlement(uuid, uuid, uuid, bigint, uuid), public.get_pending_claims(uuid) to authenticated;
