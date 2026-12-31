-- Check updated_at before soft-deleting an expense so stale clients cannot delete newer edits.
drop function if exists public.soft_delete_expense(uuid);

create function public.soft_delete_expense(
  p_expense_id uuid,
  p_expected_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = public as $$
declare v expenses%rowtype;
begin
  select * into v from expenses where id = p_expense_id for update;
  if not found or not public.is_group_member(v.group_id) then
    raise exception 'Expense not found';
  end if;
  if v.deleted_at is not null then
    return; -- safe to retry
  end if;
  if v.updated_at is distinct from p_expected_updated_at then
    raise exception 'Someone else changed this expense. Go back and open it again.';
  end if;
  update expenses set deleted_at = now(), updated_at = now() where id = v.id;
  insert into activity (group_id, actor, action, details)
  values (v.group_id, auth.uid(), 'expense_deleted', jsonb_build_object('expense_id', v.id, 'title', v.title));
end $$;

revoke execute on function public.soft_delete_expense(uuid, timestamptz) from public, anon;
grant execute on function public.soft_delete_expense(uuid, timestamptz) to authenticated;
