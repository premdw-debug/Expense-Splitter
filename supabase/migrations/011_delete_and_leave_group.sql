-- Creator-only delete_group (exact name confirmation, safe FK delete order)
-- and settled-only leave_group (balance must be 0 and no pending settlements).

create function public.delete_group(p_group_id uuid, p_confirm_name text)
returns void language plpgsql security definer set search_path = public as $$
declare v_group public.groups%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_group from public.groups where id = p_group_id for update;
  if not found or v_group.created_by <> auth.uid() then
    raise exception 'Only the group creator can delete this group';
  end if;

  if trim(coalesce(p_confirm_name, '')) <> trim(v_group.name) then
    raise exception 'Group name does not match';
  end if;

  -- Delete dependent rows before members/groups so non-cascading member FKs never block deletion.
  delete from public.splits
  where expense_id in (select id from public.expenses where group_id = p_group_id);
  delete from public.expenses where group_id = p_group_id;
  delete from public.settlements where group_id = p_group_id;
  delete from public.activity where group_id = p_group_id;
  delete from public.members where group_id = p_group_id;
  delete from public.groups where id = p_group_id;
end $$;

create function public.leave_group(p_group_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_group public.groups%rowtype;
  v_member public.members%rowtype;
  v_paid numeric;
  v_shares numeric;
  v_sent numeric;
  v_recv numeric;
  v_balance numeric;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_group from public.groups where id = p_group_id for update;
  if not found then
    raise exception 'Group not found';
  end if;

  if v_group.created_by = auth.uid() then
    raise exception 'Group creator cannot leave. Delete the group instead.';
  end if;

  select * into v_member
  from public.members
  where group_id = p_group_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'You are not a member of this group';
  end if;

  if exists (
    select 1 from public.settlements
    where group_id = p_group_id
      and status = 'pending'
      and v_member.id in (from_member, to_member)
  ) then
    raise exception 'Resolve your pending payments before leaving this group.';
  end if;

  select coalesce(sum(amount_paise), 0) into v_paid
  from public.expenses
  where group_id = p_group_id and deleted_at is null and paid_by = v_member.id;

  select coalesce(sum(s.share_paise), 0) into v_shares
  from public.splits s
  join public.expenses e on e.id = s.expense_id
  where e.group_id = p_group_id and e.deleted_at is null and s.member_id = v_member.id;

  select coalesce(sum(amount_paise), 0) into v_sent
  from public.settlements
  where group_id = p_group_id and status = 'confirmed' and from_member = v_member.id;

  select coalesce(sum(amount_paise), 0) into v_recv
  from public.settlements
  where group_id = p_group_id and status = 'confirmed' and to_member = v_member.id;

  v_balance := v_paid - v_shares + v_sent - v_recv;
  if v_balance <> 0 then
    raise exception 'Settle your balance to ₹0.00 before leaving this group.';
  end if;

  -- Preserve ledger row when referenced by any history so other members' balances stay intact.
  if exists (select 1 from public.expenses where paid_by = v_member.id)
     or exists (select 1 from public.splits where member_id = v_member.id)
     or exists (select 1 from public.settlements where v_member.id in (from_member, to_member)) then
    update public.members set user_id = null, pending_user_id = null where id = v_member.id;
  else
    delete from public.members where id = v_member.id;
  end if;

  insert into public.activity (group_id, actor, action, details)
  values (p_group_id, auth.uid(), 'member_left', jsonb_build_object('display_name', v_member.display_name));
end $$;

revoke execute on function public.delete_group(uuid, text), public.leave_group(uuid) from public, anon;
grant execute on function public.delete_group(uuid, text), public.leave_group(uuid) to authenticated;
