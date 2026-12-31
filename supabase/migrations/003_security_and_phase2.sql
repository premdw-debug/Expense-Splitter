-- Settlements and claimed members are now written only through checked RPCs.
drop policy if exists settlements_insert_member on public.settlements;
drop policy if exists settlements_update_member on public.settlements;

drop policy if exists members_insert_creator on public.members;
drop policy if exists members_update_creator on public.members;
create policy members_insert_creator on public.members for insert
  with check (public.is_group_creator(group_id) and user_id is null and pending_user_id is null);
create policy members_update_creator on public.members for update
  using (public.is_group_creator(group_id) and user_id is null and pending_user_id is null)
  with check (public.is_group_creator(group_id) and user_id is null and pending_user_id is null);

create or replace function public.add_unclaimed_member(p_group_id uuid, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_group_creator(p_group_id) then raise exception 'Only the group creator can add members'; end if;
  insert into members (group_id, display_name) values (p_group_id, trim(p_display_name)) returning id into v_id;
  insert into activity (group_id, actor, action, details)
  values (p_group_id, auth.uid(), 'member_added', jsonb_build_object('member_id', v_id));
  return v_id;
end $$;

create or replace function public.soft_delete_expense(p_expense_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v expenses%rowtype;
begin
  select * into v from expenses where id = p_expense_id for update;
  if not found or not public.is_group_member(v.group_id) then raise exception 'Expense not found'; end if;
  if v.deleted_at is not null then return; end if; -- safe to retry
  update expenses set deleted_at = now(), updated_at = now() where id = v.id;
  insert into activity (group_id, actor, action, details)
  values (v.group_id, auth.uid(), 'expense_deleted', jsonb_build_object('expense_id', v.id, 'title', v.title));
end $$;

create or replace function public.record_settlement(p_group_id uuid, p_from_member uuid, p_to_member uuid, p_amount_paise bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_to members%rowtype; v_id uuid; v_confirm boolean;
begin
  if not public.is_group_member(p_group_id) then raise exception 'Not a member of this group'; end if;
  select * into v_to from members where id = p_to_member and group_id = p_group_id;
  if not found or not exists (select 1 from members where id = p_from_member and group_id = p_group_id) then
    raise exception 'Both people must belong to this group';
  end if;
  v_confirm := coalesce(v_to.user_id = auth.uid(), public.is_group_creator(p_group_id));
  insert into settlements (group_id, from_member, to_member, amount_paise, status, created_by, confirmed_at, confirmed_by)
  values (p_group_id, p_from_member, p_to_member, p_amount_paise,
    case when v_confirm then 'confirmed' else 'pending' end, auth.uid(),
    case when v_confirm then now() end, case when v_confirm then auth.uid() end)
  returning id into v_id;
  insert into activity (group_id, actor, action, details)
  values (p_group_id, auth.uid(), 'settlement_recorded', jsonb_build_object('settlement_id', v_id));
  return v_id;
end $$;

-- confirmed_at / confirmed_by record the reviewer for rejections too.
create or replace function public.review_settlement(p_settlement_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v settlements%rowtype; v_user uuid;
begin
  select * into v from settlements where id = p_settlement_id for update;
  if not found or not public.is_group_member(v.group_id) then raise exception 'Settlement not found'; end if;
  select user_id into v_user from members where id = v.to_member;
  if not coalesce(v_user = auth.uid(), public.is_group_creator(v.group_id)) then
    raise exception 'Only the receiver can review this settlement';
  end if;
  if v.status <> 'pending' or p_approve is null then raise exception 'Nothing to review'; end if;
  update settlements set status = case when p_approve then 'confirmed' else 'rejected' end,
    confirmed_at = now(), confirmed_by = auth.uid() where id = v.id;
  insert into activity (group_id, actor, action, details)
  values (v.group_id, auth.uid(), 'settlement_reviewed', jsonb_build_object('settlement_id', v.id, 'approved', p_approve));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'request_join_group(text,uuid,text)', 'review_member_claim(uuid,boolean)',
    'save_expense(uuid,uuid,bigint,text,text,text,date,uuid,jsonb,uuid)', 'soft_delete_expense(uuid)',
    'add_unclaimed_member(uuid,text)', 'record_settlement(uuid,uuid,uuid,bigint)', 'review_settlement(uuid,boolean)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
