-- Allow 'shares' split_type (e.g., 2:1:1 weighted splits) alongside equal, exact, and percent.
do $$
declare r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.expenses'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%split_type%'
  loop
    execute format('alter table public.expenses drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.expenses
  add constraint expenses_split_type_check
  check (split_type in ('equal', 'exact', 'percent', 'shares'));
