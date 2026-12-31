-- Safe expense retries and edits, edit history, member removal, invite reset.
alter function public.save_expense(uuid,uuid,bigint,text,text,text,date,uuid,jsonb,uuid) rename to save_expense_v1;

create function public.expense_snapshot(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', e.title, 'amount_paise', e.amount_paise, 'paid_by', e.paid_by,
    'split_type', e.split_type,
    'shares', (select jsonb_object_agg(s.member_id, s.share_paise) from splits s where s.expense_id = e.id))
  from expenses e where e.id = p_id;
$$;

create function public.save_expense(
  p_group_id uuid, p_paid_by uuid, p_amount_paise bigint, p_title text, p_category text,
  p_split_type text, p_spent_on date, p_request_key uuid, p_splits jsonb,
  p_expense_id uuid default null, p_expected_updated_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v expenses%rowtype; v_wanted jsonb; v_before jsonb; v_id uuid;
begin
  if not public.is_group_member(p_group_id) then raise exception 'Not a member of this group'; end if;
  v_wanted := jsonb_build_object('title', trim(p_title), 'amount_paise', p_amount_paise, 'paid_by', p_paid_by,
    'split_type', p_split_type,
    'shares', (select jsonb_object_agg((s->>'member_id')::uuid, (s->>'share_paise')::bigint)
               from jsonb_array_elements(p_splits) s));
  if p_expense_id is null then
    select * into v from expenses where request_key = p_request_key;
    if found then -- a retry only succeeds if it describes what was saved
      if v.group_id = p_group_id and v.created_by = auth.uid() and v.deleted_at is null
         and public.expense_snapshot(v.id) = v_wanted then return v.id; end if;
      raise exception 'This expense was already saved with different details. Go back and check it.';
    end if;
  else
    select * into v from expenses where id = p_expense_id and group_id = p_group_id and deleted_at is null for update;
    if not found then raise exception 'Expense not found or already deleted'; end if;
    v_before := public.expense_snapshot(v.id);
    if v_before = v_wanted then return v.id; end if; -- nothing to change, or a retried edit
    if v.updated_at is distinct from p_expected_updated_at then
      raise exception 'Someone else changed this expense. Go back and open it again.';
    end if;
  end if;
  v_id := public.save_expense_v1(p_group_id, p_paid_by, p_amount_paise, p_title, p_category,
    p_split_type, p_spent_on, p_request_key, p_splits, p_expense_id);
  if p_expense_id is not null then -- now() is fixed per transaction, so this is the row just logged
    update activity set details = details || jsonb_build_object('before', v_before, 'after', public.expense_snapshot(v_id))
    where group_id = p_group_id and action = 'expense_edited' and created_at = now()
      and details->>'expense_id' = v_id::text;
  end if;
  return v_id;
end $$;

-- People with money history keep their ledger row but lose access.
create function public.remove_member(p_member_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v members%rowtype;
begin
  select * into v from members where id = p_member_id for update;
  if not found or not public.is_group_creator(v.group_id) then raise exception 'Only the group creator can remove members'; end if;
  if v.user_id = auth.uid() then raise exception 'You cannot remove yourself'; end if;
  if exists (select 1 from expenses where paid_by = v.id)
     or exists (select 1 from splits where member_id = v.id)
     or exists (select 1 from settlements where v.id in (from_member, to_member)) then
    update members set user_id = null, pending_user_id = null where id = v.id;
  else
    delete from members where id = v.id;
  end if;
  insert into activity (group_id, actor, action, details)
  values (v.group_id, auth.uid(), 'member_removed', jsonb_build_object('display_name', v.display_name));
end $$;

create function public.reset_invite_code(p_group_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_group_creator(p_group_id) then raise exception 'Only the group creator can reset the link'; end if;
  update groups set invite_code = encode(gen_random_bytes(8), 'hex') where id = p_group_id;
  insert into activity (group_id, actor, action) values (p_group_id, auth.uid(), 'invite_reset');
end $$;

revoke execute on function public.save_expense_v1(uuid,uuid,bigint,text,text,text,date,uuid,jsonb,uuid),
  public.expense_snapshot(uuid) from public, anon, authenticated;
revoke execute on function public.save_expense(uuid,uuid,bigint,text,text,text,date,uuid,jsonb,uuid,timestamptz),
  public.remove_member(uuid), public.reset_invite_code(uuid) from public, anon;
grant execute on function public.save_expense(uuid,uuid,bigint,text,text,text,date,uuid,jsonb,uuid,timestamptz),
  public.remove_member(uuid), public.reset_invite_code(uuid) to authenticated;
