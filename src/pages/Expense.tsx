// Add, edit or delete one expense.
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import * as money from '../lib/money'
import { uuid } from '../lib/uuid'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { Avatar, Icon } from '../components/Icons'
import { BackLink, ErrorBox, Loading, Recovery } from '../components/Status'
import { ActionLink, Button, Money, PageHeading, StatusBadge, panel, sectionTitle } from '../components/Primitives'
import { History } from '../components/History'
import { ConfirmDialog, toast } from '../components/ui'
import type { Expense, Member, Split } from '../types/db'

export default function ExpensePage() {
  const { groupId, expenseId } = useParams()
  const user = useAuth().user!
  const query = useGroupData(groupId!, user.id)
  if (!query.data) return query.error
    ? <ErrorBox error={query.error} onRetry={() => query.refetch()} /> : <Loading />
  const expense = query.data.expenses.find((e) => e.id === expenseId)
  const me = query.data.members.find((m) => m.user_id === user.id)
  if (!query.data.group || !me || (expenseId && !expense))
    return <Recovery title="Expense unavailable" description="The expense may have been deleted or you may not have access to this group." />
  return <ExpenseForm key={`${groupId}:${expenseId ?? 'new'}`} groupId={groupId!} groupName={query.data.group.name} members={query.data.members} meId={me.id} expense={expense} />
}

type Props = { groupId: string; groupName: string; members: Member[]; meId: string; expense?: Expense & { splits: Split[] } }

const CATEGORIES = ['general', 'food', 'groceries', 'travel', 'rent', 'utilities', 'fun', 'other']

const splitModes = [
  { id: 'equal', label: 'Equal', description: 'Divide the expense evenly among the people selected.' },
  { id: 'exact', label: 'Exact ₹', description: 'Enter each person’s amount. Together they must equal the expense total.' },
  { id: 'percent', label: 'Percent', description: 'Enter each person’s percentage. The split must add up to 100%.' },
  { id: 'shares', label: 'Shares', description: 'Use relative weights. For example, 2 shares pays twice as much as 1 share.' },
] as const

function ExpenseForm({ groupId, groupName, members, meId, expense }: Props) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [requestKey] = useState(() => uuid()) // same key for every retry of this form
  const [amount, setAmount] = useState(expense ? money.paiseToInput(expense.amount_paise) : '')
  const [title, setTitle] = useState(expense?.title ?? '')
  const [category, setCategory] = useState(expense?.category ?? 'general')
  const [payer, setPayer] = useState(expense?.paid_by ?? meId)
  const [type, setType] = useState(expense?.split_type ?? 'equal')
  const [picked, setPicked] = useState(() => expense?.splits.map((s) => s.member_id) ?? members.map((m) => m.id))
  const [inputs, setInputs] = useState<Record<string, string>>(() => Object.fromEntries(
    expense?.splits.map((s) => [s.member_id,
      expense.split_type === 'percent' || expense.split_type === 'shares'
        ? String(s.input_value ?? '')
        : money.paiseToInput(s.share_paise)]) ?? []))
  const [confirming, setConfirming] = useState(false)
  const [loadedAt] = useState(expense?.updated_at ?? null)
  const [spentOn, setSpentOn] = useState(() => expense?.spent_on ?? new Date().toLocaleDateString('en-CA'))
  const defaultTitle = category[0].toUpperCase() + category.slice(1)
  const resolvedTitle = title.trim() || defaultTitle
  const selected = members.filter((m) => picked.includes(m.id))

  // Recomputed on each render, so the preview and the saved splits always match
  let shares: money.Share[] = []
  let total = 0
  let problem = ''
  try {
    total = money.parseRupees(amount)
    const ids = selected.map((m) => m.id) // join order
    if (!ids.length) throw new Error('Pick at least one member')
    if (type === 'equal') shares = money.splitEqual(total, ids)
    else if (type === 'exact') shares = money.splitExact(total,
      ids.map((id) => ({ member_id: id, share_paise: money.parseRupees(inputs[id] || '0', true) })))
    else if (type === 'percent') shares = money.splitPercent(total, ids.map((id) => ({ member_id: id, percent: Number(inputs[id] || 0) })))
    else shares = money.splitShares(total, ids.map((id) => ({ member_id: id, shares: Number(inputs[id] || 0) })))
  } catch (e) { problem = (e as Error).message }

  // Compare the actual allocation with each unrounded share's floor for display only.
  const reviewedShares = shares.map((share, index) => ({ ...share, name: selected[index].display_name, extra: false }))
  if (reviewedShares.length && type !== 'exact') {
    const weights = reviewedShares.map((share) => type === 'equal' ? 1n
      : BigInt(Math.round(Number(inputs[share.member_id] || 0) * 100)))
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0n)
    reviewedShares.forEach((share, index) => {
      share.extra = BigInt(share.share_paise) > BigInt(total) * weights[index] / weightTotal
    })
  }
  const hasRounding = reviewedShares.some((share) => share.extra)

  const done = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['group', groupId] }), queryClient.invalidateQueries({ queryKey: ['totals'] })])
    navigate(`/groups/${groupId}`, { replace: true })
  }
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('save_expense', {
        p_group_id: groupId, p_paid_by: payer, p_amount_paise: total, p_title: resolvedTitle,
        p_category: category, p_split_type: type,
        p_spent_on: spentOn,
        p_request_key: requestKey, p_expense_id: expense?.id ?? null, p_expected_updated_at: loadedAt,
        p_splits: shares.map((s) => ({
          ...s,
          input_value: type === 'percent' || type === 'shares' ? Number(inputs[s.member_id] || 0) : null,
        })),
      })
      if (error) throw error
    },
    onSuccess: () => { toast('Expense saved'); return done() },
  })
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('soft_delete_expense', {
        p_expense_id: expense!.id,
        p_expected_updated_at: loadedAt,
      })
      if (error) throw error
    },
    onSuccess: () => { toast('Expense deleted'); return done() },
  })
  const busy = save.isPending || remove.isPending
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!problem && !busy) save.mutate()
  }

  let left = ''
  try {
    if (type === 'exact' && total > 0) {
      const rest = total - selected.reduce((s, m) => s + money.parseRupees(inputs[m.id] || '0', true), 0)
      left = `${money.formatPaise(Math.abs(rest))} ${rest < 0 ? 'over-allocated' : 'unallocated'}`
    } else if (type === 'percent') {
      const rest = Math.round((100 - selected.reduce((s, m) => s + Number(inputs[m.id] || 0), 0)) * 100) / 100
      if (Number.isFinite(rest)) left = `${Math.abs(rest)}% ${rest < 0 ? 'over-allocated' : 'unallocated'}`
    }
  } catch { /* validation alert below explains invalid input */ }

  return (
    <div className="space-y-5">
      <BackLink to={`/groups/${groupId}`}>Back to {groupName}</BackLink>
      <PageHeading title={expense ? 'Edit expense' : 'Add expense'} description={expense ? `Update “${expense.title}” and review how it’s split.` : 'Enter what was paid, choose who shares it, then review the amounts.'} />
      <form onSubmit={submit} className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(15rem,21rem)]">
      <div className="min-w-0 space-y-5">
      <section aria-labelledby="expense-details" className={`${panel} space-y-4 p-4 sm:p-6`}>
      <h2 id="expense-details" className={sectionTitle}>1. Expense details</h2>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <label className="block min-w-0 text-sm font-medium">Amount (₹)
        <input className="input mt-2 font-semibold" inputMode="decimal" required autoFocus={!expense} placeholder="0.00"
          value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="block min-w-0 text-sm font-medium">Title (optional)
        <input className="input mt-2" placeholder={`Defaults to ${defaultTitle}`} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block min-w-0 text-sm font-medium">Paid by
        <select className="input mt-2" value={payer} onChange={(e) => setPayer(e.target.value)}>
          {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
        </select>
      </label>
      <label className="block min-w-0 text-sm font-medium">Date
        <input className="input mt-2 min-w-0" type="date" required value={spentOn} onChange={(e) => setSpentOn(e.target.value)} />
      </label>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Category</legend>
        <div className="flex flex-wrap gap-2">
          {(CATEGORIES.includes(category) ? CATEGORIES : [category, ...CATEGORIES]).map((c) => (
            <button key={c} type="button" aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={category === c
                ? 'flex min-h-[44px] items-center gap-1.5 rounded-full bg-(--accent) px-3.5 text-sm font-semibold text-(--on-accent)'
                : 'flex min-h-[44px] items-center gap-1.5 rounded-full border border-(--line) bg-(--surface) px-3.5 text-sm font-medium text-(--text)'}>
                  <Icon name={c} className="size-4" />{c[0].toUpperCase() + c.slice(1)}
            </button>
          ))}
        </div>
      </fieldset>
      </section>
      <section aria-labelledby="split-config" className={`${panel} space-y-4 p-4 sm:p-6`}>
      <h2 id="split-config" className={sectionTitle}>2. Split configuration</h2>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Split method</legend>
        <div className="grid grid-cols-2 gap-1 rounded-control border border-(--line) bg-(--bg) p-1 sm:grid-cols-4">
          {splitModes.map(({ id: next, label }) => (
            <Button key={next} aria-pressed={type === next} tone={type === next ? 'primary' : 'ghost'} className="px-2!" onClick={() => {
              if (next === type) return
              setType(next)
              setInputs(next === 'shares' ? Object.fromEntries(members.map((m) => [m.id, '1'])) : {})
            }}>{label}</Button>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-(--muted)">{splitModes.find((mode) => mode.id === type)?.description}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Participants</h3>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge>{selected.length} selected</StatusBadge>
          <a href="#expense-review" className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-semibold text-(--accent) underline xl:hidden">Review split</a>
        </div>
      </div>
      {amount && problem && <p role="status" className="rounded-control bg-(--warning-soft) p-3 text-sm text-(--warning)">{problem}{left && <> · {left}</>}</p>}
      <div className="divide-y divide-(--line) border-y border-(--line)">
        {members.map((m) => {
          const on = picked.includes(m.id)
          const share = shares.find((s) => s.member_id === m.id)
          return (
            <div key={m.id} className="grid min-w-0 items-center gap-x-3 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,9rem)]">
              <label className={`grid min-h-11 min-w-0 cursor-pointer grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-2 pr-1 sm:grid-cols-[auto_auto_minmax(0,1fr)_minmax(0,7rem)] ${on && type !== 'equal' ? '' : 'sm:col-span-2'}`}>
                <input type="checkbox" className="size-5 accent-(--accent)" checked={on}
                  onChange={() => setPicked(on ? picked.filter((id) => id !== m.id) : [...picked, m.id])} />
                <Avatar name={m.display_name} size="sm" />
                <span className="min-w-0 text-sm font-medium">{m.display_name}</span>
                <strong className="col-start-3 min-w-0 pb-1 text-sm sm:col-start-4 sm:pb-0 sm:text-right">{!on ? 'Not included' : share ? <Money paise={share.share_paise} /> : 'Not calculated'}</strong>
              </label>
              {on && type !== 'equal' && (
                <input className="input mb-2 sm:mb-0" inputMode="decimal" aria-label={`${m.display_name} ${type} share`}
                  placeholder={type === 'exact' ? '₹' : type === 'percent' ? '%' : 'Shares (e.g. 2)'}
                  value={inputs[m.id] ?? ''} onChange={(e) => setInputs({ ...inputs, [m.id]: e.target.value })} />
              )}
            </div>
          )
        })}
      </div>
      </section>
      </div>
      <section id="expense-review" tabIndex={-1} aria-labelledby="expense-review-heading" className={`${panel} space-y-4 p-4 sm:p-5 ${reviewedShares.length <= 6 ? 'xl:[@media(min-height:800px)]:sticky xl:top-4' : ''}`}>
        <h2 id="expense-review-heading" className={sectionTitle}>3. Review and save</h2>
        <dl className="space-y-2 text-sm" aria-live="polite">
          <div><dt className="text-(--muted)">Expense total</dt><dd className="text-3xl font-semibold tracking-tight">{total > 0 ? <Money paise={total} /> : '—'}</dd></div>
          <div className="flex flex-wrap justify-between gap-2 border-t border-(--line) pt-2"><dt>Participants</dt><dd className="font-semibold">{selected.length}</dd></div>
          <div className="flex flex-wrap justify-between gap-2"><dt>Allocation</dt><dd className={`font-semibold ${!amount ? 'text-(--muted)' : problem ? 'text-(--warning)' : 'text-(--positive)'}`}>{!amount ? 'Enter an amount' : !problem ? 'Fully allocated' : left || 'Needs attention'}</dd></div>
        </dl>
        {reviewedShares.length > 0 && <div className="space-y-2 border-t border-(--line) pt-3">
          <h3 className="text-sm font-semibold">Final shares</h3>
          <ul className="divide-y divide-(--line) text-sm">
            {reviewedShares.map((share) => <li key={share.member_id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">{share.name}</span>
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1"><strong><Money paise={share.share_paise} /></strong>
                {share.extra && <StatusBadge tone="warning">+1 paisa</StatusBadge>}
              </span>
            </li>)}
          </ul>
          {hasRounding && <p className="rounded-control bg-(--warning-soft) p-3 text-sm text-(--warning)">
            {type === 'equal'
              ? 'The total doesn’t divide evenly into whole paise. Leftover paise go one each in group join order.'
              : 'Leftover paise go to the largest fractional shares first. Ties follow group join order.'}
          </p>}
        </div>}
        {expense && expense.updated_at !== loadedAt && <p role="status" className="rounded-control bg-(--warning-soft) p-3 text-sm text-(--warning)">This expense has changed since you opened it. Return to the ledger and reopen it before editing the latest version.</p>}
        {(save.error || remove.error) && <ErrorBox error={(save.error || remove.error)!} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" tone="primary" disabled={busy || !!problem}>{save.isPending ? 'Saving…' : 'Save expense'}</Button>
          <ActionLink to={`/groups/${groupId}`}>Cancel</ActionLink>
        </div>
      </section>
      </form>
      {expense && (
        <div className="space-y-5">
          <History groupId={groupId} expenseId={expense.id} members={members} />
          <section className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4`}>
            <div><h2 className={sectionTitle}>Delete this expense</h2><p className="text-sm text-(--muted)">Removes it from the active ledger and recalculates balances.</p></div>
            <Button tone="danger" disabled={busy} onClick={() => setConfirming(true)}><Icon name="trash" />Delete expense</Button>
          </section>
        </div>
      )}
      <ConfirmDialog open={confirming} title="Delete expense?" action={remove.isPending ? 'Deleting…' : 'Delete'} disabled={busy}
        onClose={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); remove.mutate() }}>
        <p className="text-sm text-(--muted)">Balances will be recalculated.</p>
      </ConfirmDialog>
    </div>
  )
}
