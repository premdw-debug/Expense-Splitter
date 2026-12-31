-- Expense Splitter: Phase 1 Initial Schema, RLS Policies, and Core RPCs
-- Whole paise integers only; pending_user_id claims grant NO access to group data.

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  upi_id text,
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  invite_code text not null unique default encode(gen_random_bytes(8), 'hex'),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  pending_user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(trim(display_name)) > 0),
  created_at timestamptz not null default now(),
  constraint members_not_both_claimed_and_pending
    check (not (user_id is not null and pending_user_id is not null))
);

-- One claimed name per user per group
create unique index members_one_user_per_group_idx
  on public.members (group_id, user_id)
  where user_id is not null;

-- One pending claim per user per group
create unique index members_one_pending_user_per_group_idx
  on public.members (group_id, pending_user_id)
  where pending_user_id is not null;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  paid_by uuid not null references public.members (id),
  amount_paise bigint not null check (amount_paise > 0),
  title text not null check (char_length(trim(title)) > 0),
  category text not null default 'general',
  split_type text not null check (split_type in ('equal', 'exact', 'percent')),
  spent_on date not null default current_date,
  created_by uuid not null references auth.users (id),
  deleted_at timestamptz,
  request_key uuid not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.splits (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  member_id uuid not null references public.members (id),
  share_paise bigint not null check (share_paise >= 0),
  input_value numeric,
  primary key (expense_id, member_id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  from_member uuid not null references public.members (id),
  to_member uuid not null references public.members (id),
  amount_paise bigint not null check (amount_paise > 0),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users (id),
  constraint settlements_distinct_members check (from_member <> to_member)
);

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  actor uuid not null references auth.users (id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 2. AUTH PROFILE TRIGGER
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- 3. MEMBERSHIP HELPER FUNCTIONS (SECURITY DEFINER)
-- ============================================================================

create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members
    where group_id = p_group_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_group_creator(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.groups
    where id = p_group_id
      and created_by = auth.uid()
  );
$$;

-- ============================================================================
-- 4. ROW LEVEL SECURITY
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.expenses enable row level security;
alter table public.splits enable row level security;
alter table public.settlements enable row level security;
alter table public.activity enable row level security;

-- profiles: own row + peers who share a confirmed group membership
create policy profiles_select_own_or_group_peer on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1
      from public.members m1
      join public.members m2 on m1.group_id = m2.group_id
      where m1.user_id = auth.uid()
        and m2.user_id = public.profiles.id
    )
  );

create policy profiles_update_own on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid());

-- groups: only confirmed group members can read; creator can update
create policy groups_select_member on public.groups
  for select using (public.is_group_member(id));

create policy groups_update_creator on public.groups
  for update using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- members: confirmed group members can read; creator manages unclaimed rows
create policy members_select_member on public.members
  for select using (public.is_group_member(group_id));

create policy members_insert_creator on public.members
  for insert with check (public.is_group_creator(group_id));

create policy members_update_creator on public.members
  for update using (public.is_group_creator(group_id))
  with check (public.is_group_creator(group_id));

-- expenses: confirmed group members only (writes go through save_expense RPC)
create policy expenses_select_member on public.expenses
  for select using (public.is_group_member(group_id));

-- splits: confirmed group members only
create policy splits_select_member on public.splits
  for select using (
    exists (
      select 1
      from public.expenses e
      where e.id = public.splits.expense_id
        and public.is_group_member(e.group_id)
    )
  );

-- settlements: confirmed group members only
create policy settlements_select_member on public.settlements
  for select using (public.is_group_member(group_id));

create policy settlements_insert_member on public.settlements
  for insert with check (
    public.is_group_member(group_id)
    and created_by = auth.uid()
  );

create policy settlements_update_member on public.settlements
  for update using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- activity: confirmed group members can read
create policy activity_select_member on public.activity
  for select using (public.is_group_member(group_id));

-- ============================================================================
-- 5. SAFE RPCs
-- ============================================================================

-- Safe invite preview for non-members: returns ONLY group name & unclaimed names
create or replace function public.get_group_by_invite_code(p_invite_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_group public.groups%rowtype;
  v_unclaimed jsonb;
begin
  select * into v_group
  from public.groups
  where invite_code = p_invite_code;

  if not found then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'display_name', m.display_name,
        'has_pending_claim', (m.pending_user_id is not null)
      )
      order by m.created_at, m.id
    ),
    '[]'::jsonb
  )
  into v_unclaimed
  from public.members m
  where m.group_id = v_group.id
    and m.user_id is null;

  return jsonb_build_object(
    'group_id', v_group.id,
    'name', v_group.name,
    'unclaimed_members', v_unclaimed
  );
end;
$$;

-- Create a group and add the creator as its first claimed member atomically
create or replace function public.create_group_with_creator(
  p_name text,
  p_creator_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  insert into public.groups (name, created_by)
  values (trim(p_name), auth.uid())
  returning id into v_group_id;

  insert into public.members (group_id, user_id, display_name)
  values (v_group_id, auth.uid(), trim(p_creator_name));

  insert into public.activity (group_id, actor, action, details)
  values (v_group_id, auth.uid(), 'group_created', jsonb_build_object('name', trim(p_name)));

  return v_group_id;
end;
$$;

-- Claim an unclaimed member (pending creator approval) or join as a new member
create or replace function public.request_join_group(
  p_invite_code text,
  p_claim_member_id uuid default null,
  p_display_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group public.groups%rowtype;
  v_existing uuid;
  v_member_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_group
  from public.groups
  where invite_code = p_invite_code;

  if not found then
    raise exception 'Invalid invite link';
  end if;

  select id into v_existing
  from public.members
  where group_id = v_group.id
    and (user_id = auth.uid() or pending_user_id = auth.uid())
  limit 1;

  if v_existing is not null then
    return jsonb_build_object('group_id', v_group.id, 'member_id', v_existing, 'status', 'already_exists');
  end if;

  if p_claim_member_id is not null then
    update public.members
    set pending_user_id = auth.uid()
    where id = p_claim_member_id
      and group_id = v_group.id
      and user_id is null
      and pending_user_id is null
    returning id into v_member_id;

    if v_member_id is null then
      raise exception 'This name is already claimed or awaiting approval';
    end if;

    return jsonb_build_object('group_id', v_group.id, 'member_id', v_member_id, 'status', 'pending_approval');
  end if;

  if p_display_name is null or char_length(trim(p_display_name)) = 0 then
    raise exception 'Display name is required';
  end if;

  insert into public.members (group_id, user_id, display_name)
  values (v_group.id, auth.uid(), trim(p_display_name))
  returning id into v_member_id;

  insert into public.activity (group_id, actor, action, details)
  values (v_group.id, auth.uid(), 'member_joined', jsonb_build_object('display_name', trim(p_display_name)));

  return jsonb_build_object('group_id', v_group.id, 'member_id', v_member_id, 'status', 'joined');
end;
$$;

-- Group creator approves or rejects a pending name claim
create or replace function public.review_member_claim(
  p_member_id uuid,
  p_approve boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
begin
  select * into v_member
  from public.members
  where id = p_member_id;

  if not found then
    raise exception 'Member not found';
  end if;

  if not public.is_group_creator(v_member.group_id) then
    raise exception 'Only the group creator can review claims';
  end if;

  if v_member.pending_user_id is null then
    raise exception 'No pending claim for this member';
  end if;

  if p_approve then
    update public.members
    set user_id = pending_user_id,
        pending_user_id = null
    where id = p_member_id;

    insert into public.activity (group_id, actor, action, details)
    values (v_member.group_id, auth.uid(), 'claim_approved', jsonb_build_object('member_id', p_member_id, 'display_name', v_member.display_name));
  else
    update public.members
    set pending_user_id = null
    where id = p_member_id;

    insert into public.activity (group_id, actor, action, details)
    values (v_member.group_id, auth.uid(), 'claim_rejected', jsonb_build_object('member_id', p_member_id, 'display_name', v_member.display_name));
  end if;
end;
$$;

-- Atomic save_expense with idempotency via request_key & exact sum validation
-- p_splits format: [{"member_id": "...", "share_paise": 3334, "input_value": null}, ...]
create or replace function public.save_expense(
  p_group_id uuid,
  p_paid_by uuid,
  p_amount_paise bigint,
  p_title text,
  p_category text,
  p_split_type text,
  p_spent_on date,
  p_request_key uuid,
  p_splits jsonb,
  p_expense_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_id uuid;
  v_expense_id uuid;
  v_split_sum bigint;
  v_split_count int;
  v_valid_members int;
begin
  if not public.is_group_member(p_group_id) then
    raise exception 'Not a member of this group';
  end if;

  -- Idempotency check for double-taps / network retries on new expenses
  if p_expense_id is null then
    select id into v_existing_id
    from public.expenses
    where request_key = p_request_key;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_amount_paise <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  if not exists (
    select 1 from public.members where id = p_paid_by and group_id = p_group_id
  ) then
    raise exception 'Payer must belong to this group';
  end if;

  select
    count(*)::int,
    coalesce(sum((s ->> 'share_paise')::bigint), 0)
  into v_split_count, v_split_sum
  from jsonb_array_elements(p_splits) as s;

  if v_split_count = 0 then
    raise exception 'At least one split is required';
  end if;

  if v_split_sum <> p_amount_paise then
    raise exception 'Splits (%) do not sum to expense total (%)', v_split_sum, p_amount_paise;
  end if;

  select count(*)::int into v_valid_members
  from jsonb_array_elements(p_splits) as s
  join public.members m
    on m.id = (s ->> 'member_id')::uuid
   and m.group_id = p_group_id;

  if v_valid_members <> v_split_count then
    raise exception 'All split members must belong to this group';
  end if;

  if p_expense_id is null then
    insert into public.expenses (
      group_id, paid_by, amount_paise, title, category, split_type, spent_on, created_by, request_key
    )
    values (
      p_group_id, p_paid_by, p_amount_paise, trim(p_title),
      coalesce(nullif(trim(p_category), ''), 'general'),
      p_split_type, coalesce(p_spent_on, current_date), auth.uid(), p_request_key
    )
    returning id into v_expense_id;

    insert into public.activity (group_id, actor, action, details)
    values (p_group_id, auth.uid(), 'expense_added', jsonb_build_object('expense_id', v_expense_id, 'title', trim(p_title), 'amount_paise', p_amount_paise));
  else
    update public.expenses
    set paid_by = p_paid_by,
        amount_paise = p_amount_paise,
        title = trim(p_title),
        category = coalesce(nullif(trim(p_category), ''), 'general'),
        split_type = p_split_type,
        spent_on = coalesce(p_spent_on, spent_on),
        updated_at = now()
    where id = p_expense_id
      and group_id = p_group_id
      and deleted_at is null
    returning id into v_expense_id;

    if v_expense_id is null then
      raise exception 'Expense not found or already deleted';
    end if;

    delete from public.splits where expense_id = v_expense_id;

    insert into public.activity (group_id, actor, action, details)
    values (p_group_id, auth.uid(), 'expense_edited', jsonb_build_object('expense_id', v_expense_id, 'title', trim(p_title), 'amount_paise', p_amount_paise));
  end if;

  insert into public.splits (expense_id, member_id, share_paise, input_value)
  select
    v_expense_id,
    (s ->> 'member_id')::uuid,
    (s ->> 'share_paise')::bigint,
    nullif(s ->> 'input_value', '')::numeric
  from jsonb_array_elements(p_splits) as s;

  return v_expense_id;
end;
$$;
