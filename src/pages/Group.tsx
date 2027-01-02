import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { computeBalances, formatPaise } from '../lib/money'
import { buildFilteredExpensesCsv, buildGroupCsv, csvFilename, downloadCsv } from '../lib/csv'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { Avatar, CategoryIcon, CATEGORY_STYLE, Icon } from '../components/Icons'
import { ErrorBox, Loading, Recovery } from '../components/Status'
import { GroupHeader } from '../components/InviteDialog'
import { ConfirmDialog, dayLabel, toast } from '../components/ui'
import { ActionLink, Button, EmptyState, Money, StatusBadge, panel, sectionTitle } from '../components/Primitives'
import { AmountRings } from '../components/AmountRings'

const ledgerFilterKeys = ['from', 'to', 'category', 'payer'] as const

export default function Group() {
  const groupId = useParams().groupId!
  const [params, setParams] = useSearchParams()
  const tab = ['members', 'settings'].find((t) => t === params.get('tab')) ?? 'expenses'
  const user = useAuth().user!
  const navigate = useNavigate()
  const query = useGroupData(groupId, user.id)
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState('')
  const invite = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [showLeave, setShowLeave] = useState(false)

  const action = useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: object }) => {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
    },
    onError: (e) => toast(e.message, true),
    onSuccess: (_, v) => {
      if (v.fn === 'add_unclaimed_member') { setName(''); toast('Member added') }
      else if (v.fn === 'remove_member') { setRemoving(''); toast('Member removed') }
      else if (v.fn === 'review_member_claim') toast((v.args as { p_approve: boolean }).p_approve ? 'Claim approved' : 'Claim rejected')
      return queryClient.invalidateQueries({ queryKey: ['group', groupId] })
    },
  })

  const claims = useQuery({
    queryKey: ['group', groupId, 'claims'],
    enabled: query.data?.group?.created_by === user.id,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_pending_claims', { p_group_id: groupId })
      if (error) throw error
      return data as { member_id: string; claimant_name: string | null; claimant_email: string | null }[]
    },
  })

  const exitGroup = useMutation({
    mutationFn: async ({ fn, args }: { fn: 'delete_group' | 'leave_group'; args: object }) => {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
    },
    onError: (e) => { setShowDelete(false); setShowLeave(false); toast(e.message, true) },
    onSuccess: async (_, v) => {
      toast(v.fn === 'delete_group' ? 'Group deleted' : 'You left the group')
      queryClient.removeQueries({ queryKey: ['group', groupId] })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['totals'] }),
      ])
      navigate('/', { replace: true })
    },
  })

  if (!query.data) return query.error
    ? <ErrorBox error={query.error} onRetry={() => query.refetch()} /> : <Loading />
  const { group, members, expenses, settlements } = query.data
  if (!group) return <Recovery title="Group unavailable" description="The group may no longer exist, or you may not have access. If you claimed a name, the group creator needs to approve it first." />

  const balances = computeBalances(members, expenses, expenses.flatMap((e) => e.splits), settlements)
  const myId = members.find((m) => m.user_id === user.id)?.id
  const mine = balances[myId ?? ''] ?? 0
  const isCreator = group.created_by === user.id
  const unsettledCount = members.filter((m) => balances[m.id] !== 0).length
  const hasMyPending = myId != null && settlements.some(
    (s) => s.status === 'pending' && (s.from_member === myId || s.to_member === myId),
  )
  const canLeave = !isCreator && myId != null && mine === 0 && !hasMyPending
  // Display-only totals from the already loaded expenses
  const month = new Date().toLocaleDateString('en-CA').slice(0, 7)
  const sum = (list: typeof expenses) => list.reduce((t, e) => t + e.amount_paise, 0)
  const spent = sum(expenses)
  const spentThisMonth = sum(expenses.filter((e) => e.spent_on.startsWith(month)))
  const ranked = [...new Set(expenses.map((e) => e.category))]
    .map((c) => ({ c, v: sum(expenses.filter((e) => e.category === c)) })).sort((a, b) => b.v - a.v)
  const slices = ranked.length > 4 ? [...ranked.slice(0, 3), { c: 'rest', v: ranked.slice(3).reduce((t, x) => t + x.v, 0) }] : ranked
  const barColor = (c: string) => c === 'rest' ? 'bg-slate-400' : (CATEGORY_STYLE[c] ?? CATEGORY_STYLE.other).bar
  const [from, to, category, payer] = ledgerFilterKeys.map((key) => params.get(key) ?? '')
  const categories = [...new Set([...expenses.map((e) => e.category), ...(category ? [category] : [])])].sort()
  const hasFilters = Boolean(from || to || category || payer)
  const invalidRange = Boolean(from && to && from > to)
  const visibleExpenses = expenses.filter((e) => !invalidRange && (!from || e.spent_on >= from) && (!to || e.spent_on <= to)
    && (!category || e.category === category) && (!payer || e.paid_by === payer))
  const expensesByDay = new Map<string, typeof expenses>()
  for (const expense of visibleExpenses) {
    const list = expensesByDay.get(expense.spent_on) ?? []
    list.push(expense)
    expensesByDay.set(expense.spent_on, list)
  }
  const spendDays = [...expensesByDay.keys()].sort().reverse()
  const setFilter = (key: typeof ledgerFilterKeys[number], value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const clearFilters = () => {
    const next = new URLSearchParams(params)
    ledgerFilterKeys.forEach((key) => next.delete(key))
    setParams(next, { replace: true, preventScrollReset: true })
  }

  function add(e: FormEvent) {
    e.preventDefault()
    if (name.trim()) action.mutate({ fn: 'add_unclaimed_member', args: { p_group_id: groupId, p_display_name: name } })
  }

  return (
    <>
      <GroupHeader groupId={groupId} group={group} members={members} userId={user.id} invite={invite}
        actions={tab === 'expenses' && <ActionLink tone="primary" to={`/groups/${groupId}/expenses/new`}><Icon name="plus" />Add expense</ActionLink>}
        onRetry={query.isRefetchError ? () => query.refetch() : undefined} />

      {tab === 'expenses' && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem] 2xl:grid-cols-[minmax(0,1fr)_22rem]">
          <aside aria-label="Group balances and spending" className="grid min-w-0 items-start gap-3 sm:grid-cols-2 xl:col-start-2 xl:row-start-1 xl:grid-cols-1">
            <section className={`min-w-0 space-y-2 rounded-panel border border-(--line) p-4 sm:p-5 dark:bg-(--surface) dark:shadow-panel ${mine < 0 ? 'bg-(--negative-soft)' : mine > 0 ? 'bg-(--positive-soft)' : 'bg-(--surface)'}`}>
              <h2 className="flex items-center gap-2 text-sm font-semibold dark:text-(--muted)"><Icon name="wallet" className="hidden size-4 text-(--accent) dark:inline-block" />Your confirmed balance</h2>
              <p className={`text-3xl font-semibold tracking-tight dark:font-bold ${mine < 0 ? 'text-(--negative)' : mine > 0 ? 'text-(--positive)' : ''}`}><Money paise={Math.abs(mine)} /></p>
              <StatusBadge tone={mine > 0 ? 'positive' : mine < 0 ? 'negative' : 'neutral'}>{mine > 0 ? 'You are owed' : mine < 0 ? 'You owe' : 'Settled'}</StatusBadge>
              {myId && <div><ActionLink tone="ghost" className="px-0! text-(--accent)!" to={`/groups/${groupId}/balance/${myId}`}>Why this balance?<Icon name="right" className="size-4" /></ActionLink></div>}
            </section>
            <section aria-label="Group spending" className={`${panel} space-y-3 p-4 sm:p-5`}>
              <h2 className="text-sm font-semibold">Group spending</h2>
              <div className="flex min-w-0 items-center gap-3">
                <dl className={`grid min-w-0 flex-1 grid-cols-2 gap-3 ${spent > 0 ? 'dark:grid-cols-1' : ''}`}>
                  <div className="min-w-0"><dt className="text-sm text-(--muted)">All time</dt><dd className="text-lg font-semibold dark:text-2xl dark:font-bold"><Money paise={spent} /></dd></div>
                  <div className="min-w-0"><dt className="text-sm text-(--muted)">This month</dt><dd className="text-lg font-semibold dark:text-(--accent)"><Money paise={spentThisMonth} /></dd></div>
                </dl>
                {spent > 0 && <AmountRings rings={[{ fraction: spentThisMonth / spent, color: 'var(--accent)' }]} className="hidden size-20 shrink-0 dark:block" />}
              </div>
              {spent > 0 && <>
                <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
                  {slices.map((x) => <span key={x.c} className={barColor(x.c)} style={{ flexGrow: x.v, flexBasis: 0 }} />)}
                </div>
                <ul className="space-y-1.5 text-sm text-(--muted)">
                  {slices.map((x) => <li key={x.c} className="flex flex-wrap items-center justify-between gap-x-2">
                    <span className="flex items-center gap-2 capitalize"><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${barColor(x.c)}`} />{x.c === 'rest' ? 'Everything else' : x.c}</span><Money paise={x.v} />
                  </li>)}
                </ul>
              </>}
            </section>
          </aside>
          <section aria-labelledby="expense-ledger" className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2"><h2 id="expense-ledger" className={sectionTitle}>Expenses</h2><StatusBadge>{hasFilters ? `${visibleExpenses.length} / ${expenses.length}` : expenses.length}</StatusBadge></div>
            <Button disabled={expenses.length === 0 && settlements.length === 0}
              onClick={() => {
                const csv = buildGroupCsv(group.name, members, expenses, settlements)
                downloadCsv(csvFilename(group.name), csv)
                toast('CSV exported')
              }}>
              <Icon name="download" className="size-4" />{hasFilters ? 'Export full CSV' : 'Export CSV'}
            </Button>
          </div>
          {(expenses.length > 0 || hasFilters) && <fieldset className={`${panel} min-w-0 space-y-3 p-4`} aria-labelledby="ledger-filter-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="ledger-filter-heading" className="text-sm font-semibold">Filter expenses</h3>
              {hasFilters && <Button tone="ghost" onClick={clearFilters}>Clear filters</Button>}
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {(['from', 'to'] as const).map((key) => <label key={key} className="block min-w-0 text-sm font-medium">
                {key === 'from' ? 'From date' : 'To date'}
                <input type="date" className="input mt-1 min-w-0" value={key === 'from' ? from : to} aria-invalid={invalidRange || undefined}
                  aria-describedby={invalidRange ? 'ledger-range-error' : undefined} onChange={(event) => setFilter(key, event.target.value)} />
              </label>)}
              {([
                { key: 'category', label: 'Category', value: category, all: 'All categories', choices: categories.map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) })) },
                { key: 'payer', label: 'Paid by', value: payer, all: 'All members', choices: [
                  ...members.map((member) => ({ value: member.id, label: member.display_name })),
                  ...(payer && !members.some((member) => member.id === payer) ? [{ value: payer, label: 'Unavailable member' }] : []),
                ] },
              ] as const).map(({ key, label, value, all, choices }) => <label key={key} className="min-w-0 text-sm font-medium">{label}
                <span className="relative mt-1 block">
                  <select className="input block min-w-0 appearance-none pe-9!" value={value} onChange={(event) => setFilter(key, event.target.value)}>
                    <option value="">{all}</option>
                    {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                  </select>
                  <Icon name="right" className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 rotate-90 text-(--muted)" />
                </span>
              </label>)}
            </div>
            {invalidRange ? <p id="ledger-range-error" role="status" className="text-sm font-medium text-(--warning)">From date must be on or before To date.</p>
              : hasFilters && <p role="status" className="text-sm text-(--muted)">{visibleExpenses.length} of {expenses.length} expenses · <Money paise={sum(visibleExpenses)} /> shown. Group balances and spending summaries are unchanged.</p>}
            {hasFilters && <Button disabled={!visibleExpenses.length} onClick={() => {
              const filename = csvFilename(group.name).replace('-expenses-', '-filtered-expenses-')
              downloadCsv(filename, buildFilteredExpensesCsv(group.name, members, visibleExpenses))
              toast('Filtered expenses exported')
            }}><Icon name="download" className="size-4" />Export filtered expenses</Button>}
          </fieldset>}
          {!hasFilters && expenses.length === 0 && <EmptyState title="No expenses yet" description="Add the first expense to start tracking what everyone paid and owes." action={<ActionLink to={`/groups/${groupId}/expenses/new`}>Add expense</ActionLink>} />}
          {hasFilters && !invalidRange && visibleExpenses.length === 0 && <EmptyState title="No matching expenses" description="Try another date range, category, or payer." />}
          {spendDays.length > 0 && <div className={`${panel} divide-y divide-(--line)`}>{spendDays.map((day) => {
            const list = expensesByDay.get(day)!
            return (
              <section key={day} className="first:[&>h3]:rounded-t-panel">
                <h3 className="flex flex-wrap justify-between gap-2 border-b border-(--line) bg-(--hover) px-4 py-2.5 text-sm font-semibold">
                  <span>{dayLabel(day)}</span><span className="font-medium text-(--muted)"><Money paise={sum(list)} /></span>
                </h3>
                <div className="divide-y divide-(--line)">
                {list.map((e) => {
            const paidByMe = myId != null && e.paid_by === myId
            const myShare = myId != null ? (e.splits.find((s) => s.member_id === myId)?.share_paise ?? 0) : 0
            const myDelta = (paidByMe ? e.amount_paise : 0) - myShare
            const myLabel = myId == null ? null
              : !paidByMe && myShare === 0 ? 'Not involved'
                : myDelta > 0 ? `You lent ${formatPaise(myDelta)}`
                  : myDelta < 0 ? `You owe ${formatPaise(-myDelta)}`
                    : 'No balance change'
            return (
              <Link key={e.id} to={`/groups/${groupId}/expenses/${e.id}`} className="grid min-h-18 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 hover:bg-(--hover) focus-visible:-outline-offset-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,10rem)_auto] sm:p-4">
                <CategoryIcon category={e.category} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{e.title}</span>
                  <span className="block text-sm text-(--muted)">
                    Paid by {members.find((m) => m.id === e.paid_by)?.display_name ?? 'A member'} · <span className="capitalize">{e.category}</span> · <span className="capitalize">{e.split_type}</span>
                  </span>
                </span>
                <span className="col-start-2 row-start-2 min-w-0 sm:col-start-3 sm:row-start-1 sm:text-right">
                  <span className="block font-semibold"><Money paise={e.amount_paise} /></span>
                  {myLabel && (
                    <span className={`block text-sm font-medium ${myDelta < 0 ? 'text-(--negative)' : myDelta > 0 ? 'text-(--positive)' : 'text-(--muted)'}`}>
                      {myLabel}
                    </span>
                  )}
                </span>
                <Icon name="right" className="col-start-3 row-start-1 size-4 text-(--muted) sm:col-start-4" />
              </Link>
            )
                })}
                </div>
              </section>
            )
          })}</div>}
          </section>
        </div>
      )}

      {tab === 'members' && (
        <>
          {claims.error && <ErrorBox error={claims.error} onRetry={() => claims.refetch()} />}
          {isCreator && members.some((m) => m.pending_user_id) && <section className={`${panel} space-y-3 p-4 sm:p-5`}>
            <h2 className={sectionTitle}>Claims to review</h2>
            <p className="text-sm text-(--muted)">Approving a claim gives that person access to the group under the selected name.</p>
            <div className="divide-y divide-(--line)">
              {members.filter((m) => m.pending_user_id).map((m) => {
                const who = claims.data?.find((c) => c.member_id === m.id)
                return <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0"><p className="font-semibold">{m.display_name}</p><p className="text-sm text-(--muted)">{who ? `${who.claimant_name || 'No profile name'} · ${who.claimant_email ?? 'No email'}` : claims.isPending ? 'Loading claimant details…' : 'Claimant details unavailable'}</p></div>
                  <div className="flex flex-wrap gap-2">{[true, false].map((ok) => <Button key={String(ok)} tone={ok ? 'primary' : 'secondary'} disabled={action.isPending || !who}
                    onClick={() => action.mutate({ fn: 'review_member_claim', args: { p_member_id: m.id, p_approve: ok } })}>{ok ? 'Approve claim' : 'Reject claim'}</Button>)}</div>
                </div>
              })}
            </div>
          </section>}
          <div className="flex flex-wrap items-center gap-2"><h2 className={sectionTitle}>Members</h2><StatusBadge>{members.length}</StatusBadge></div>
          <div className={`${panel} divide-y divide-(--line)`}>
          {members.map((m) => {
            // Paid but not yet confirmed: show it, and remind only for what is left over
            const awaiting = settlements.filter((s) => s.status === 'pending' && s.from_member === m.id)
              .reduce((t, s) => t + s.amount_paise, 0)
            const toRemind = -balances[m.id] - awaiting
            return (
              <div key={m.id} className="space-y-2 p-4">
                <Link to={`/groups/${groupId}/balance/${m.id}`} className="grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(3rem,30%)] items-center gap-2 rounded-control hover:text-(--accent)">
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={m.display_name} />
                    <span className="min-w-0">
                      <span className="block font-semibold">{m.display_name}</span>
                      {m.user_id === user.id && <StatusBadge tone="positive">You</StatusBadge>}
                      {!m.user_id && (m.pending_user_id
                        ? <StatusBadge tone="warning">Claim pending</StatusBadge>
                        : <StatusBadge>Unclaimed</StatusBadge>)}
                      {awaiting > 0 && <span className="block text-sm font-medium text-(--warning)">Paid {formatPaise(awaiting)}, awaiting confirmation</span>}
                    </span>
                  </span>
                  <span className={`min-w-0 text-right text-sm font-semibold ${balances[m.id] < 0 ? 'text-(--negative)' : balances[m.id] > 0 ? 'text-(--positive)' : 'text-(--muted)'}`}>
                    <Money paise={balances[m.id]} signed /><span className="block font-normal">{balances[m.id] < 0 ? 'Owes' : balances[m.id] > 0 ? 'Is owed' : 'Settled'}</span>
                  </span>
                </Link>
                {m.user_id !== user.id && (isCreator || (mine > 0 && toRemind > 0)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isCreator && (
                      <button type="button" className="min-h-[44px] min-w-[44px] text-sm text-(--negative) underline" disabled={action.isPending}
                        onClick={() => setRemoving(m.id)}>Remove</button>
                    )}
                    {mine > 0 && toRemind > 0 && (
                      <a className="ml-auto flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-lg border border-(--accent) px-3 text-sm font-semibold text-(--accent)"
                        aria-label={`Remind ${m.display_name} on WhatsApp`} target="_blank" rel="noopener noreferrer"
                        href={`https://wa.me/?text=${encodeURIComponent(`Hi ${m.display_name}, you owe ${formatPaise(toRemind)} in ${group.name}. Check settle-up here: ${window.location.origin}/groups/${groupId}/settle`)}`}>
                        <Icon name="chat" className="size-4" />Remind
                      </a>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          </div>
          <ConfirmDialog open={!!removing} title={`Remove ${members.find((m) => m.id === removing)?.display_name ?? 'member'}?`}
            action={action.isPending ? 'Removing…' : 'Remove'} disabled={action.isPending}
            onClose={() => setRemoving('')}
            onConfirm={() => action.mutate({ fn: 'remove_member', args: { p_member_id: removing } })}>
            <p className="text-sm text-(--muted)">This removes their access. Anyone with past expenses or payments stays listed so balances don’t change. Make a new invite code to stop them rejoining.</p>
          </ConfirmDialog>
          {isCreator && (
            <form onSubmit={add} className={`${panel} space-y-3 p-4 sm:p-5`}>
              <h2 className={sectionTitle}>Add someone without an account</h2>
              <p className="text-sm text-(--muted)">You can include them in splits now. They can claim this name later.</p>
              <label className="block text-sm font-medium">Name
                <input className="input mt-2" required value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <Button type="submit" disabled={action.isPending || !name.trim()}>Add member</Button>
            </form>
          )}
          {action.error && <ErrorBox error={action.error} />}
          <div className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4`}>
            <h2 className={sectionTitle}>Invite friends</h2>
            <Button aria-haspopup="dialog" onClick={() => invite[1](true)}>
              <Icon name="qr" />Invite / Show QR
            </Button>
          </div>
        </>
      )}

      {tab === 'settings' && (
        <section aria-label="Group settings" className={`${panel} max-w-2xl space-y-4 p-4 sm:p-6`}>
          <h2 className={sectionTitle}>Group settings</h2>
          <h3 className="flex items-center gap-2 font-bold text-(--negative)"><Icon name={isCreator ? 'trash' : 'left'} />{isCreator ? 'Delete group' : 'Leave group'}</h3>
          <p className="text-sm text-(--muted)">{isCreator ? 'Removes the group and its records for everyone.' : 'You lose access to this group.'}</p>
          {!isCreator && !canLeave && (
            <p className="text-sm text-(--muted)">
              {mine !== 0
                ? `Settle your balance to ₹0.00 before leaving (currently ${mine > 0 ? 'owed ' : 'owe '}${formatPaise(Math.abs(mine))}).`
                : 'Resolve your pending payments before leaving.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!isCreator && !canLeave && <ActionLink to={`/groups/${groupId}/settle`}>Go to Settle up</ActionLink>}
            <Button tone="danger"
              disabled={!isCreator && !canLeave}
              onClick={() => isCreator ? setShowDelete(true) : setShowLeave(true)}>
              {isCreator ? 'Delete group' : 'Leave group'}
            </Button>
          </div>
          <ConfirmDialog open={showDelete} title="Delete group?" action={exitGroup.isPending ? 'Deleting…' : 'Delete group'}
            disabled={exitGroup.isPending || confirmName.trim() !== group.name.trim()}
            onClose={() => { setShowDelete(false); setConfirmName('') }}
            onConfirm={() => exitGroup.mutate({ fn: 'delete_group', args: { p_group_id: groupId, p_confirm_name: confirmName } })}>
            {unsettledCount > 0 && (
              <p role="alert" className="rounded-lg bg-(--negative-soft) p-2 text-sm text-(--negative)">
                {unsettledCount} {unsettledCount === 1 ? 'member still has' : 'members still have'} an unsettled balance.
              </p>
            )}
            <p className="text-sm text-(--muted)">This permanently deletes the group, all expenses, splits, payments, and history for everyone.</p>
            <label className="block text-sm">Type <strong>{group.name}</strong> to confirm
              <input className="input mt-1" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
            </label>
          </ConfirmDialog>
          <ConfirmDialog open={showLeave} title="Leave group?" action={exitGroup.isPending ? 'Leaving…' : 'Leave group'}
            disabled={exitGroup.isPending || !canLeave}
            onClose={() => setShowLeave(false)}
            onConfirm={() => exitGroup.mutate({ fn: 'leave_group', args: { p_group_id: groupId } })}>
            <p className="text-sm text-(--muted)">You will lose access to this group. If you have past expenses or payments, your name stays listed so everyone else’s balances stay accurate.</p>
          </ConfirmDialog>
          {exitGroup.error && <ErrorBox error={exitGroup.error} />}
        </section>
      )}
    </>
  )
}
