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
import { BackLink, ErrorBox, Loading } from '../components/Status'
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
  if (!me || (expenseId && !expense))
    return <p className="card">Expense or group not found. <BackLink to="/">Go home</BackLink></p>
  return <ExpenseForm key={expenseId ?? 'new'} groupId={groupId!} members={query.data.members} meId={me.id} expense={expense} />
}

type Props = { groupId: string; members: Member[]; meId: string; expense?: Expense & { splits: Split[] } }

const CATEGORIES = ['general', 'food', 'groceries', 'travel', 'rent', 'utilities', 'fun', 'other']

function ExpenseForm({ groupId, members, meId, expense }: Props) {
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

  // Recomputed on each render, so the preview and the saved splits always match
  let shares: money.Share[] = []
  let total = 0
  let problem = ''
  try {
    total = money.parseRupees(amount)
    const ids = members.filter((m) => picked.includes(m.id)).map((m) => m.id) // join order
    if (!ids.length) throw new Error('Pick at least one member')
    if (type === 'equal') shares = money.splitEqual(total, ids)
    else if (type === 'exact') shares = money.splitExact(total,
      ids.map((id) => ({ member_id: id, share_paise: money.parseRupees(inputs[id] || '0', true) })))
    else if (type === 'percent') shares = money.splitPercent(total, ids.map((id) => ({ member_id: id, percent: Number(inputs[id] || 0) })))
    else shares = money.splitShares(total, ids.map((id) => ({ member_id: id, shares: Number(inputs[id] || 0) })))
  } catch (e) { problem = (e as Error).message }

  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: ['group', groupId] })
    navigate(`/groups/${groupId}`, { replace: true })
  }
  const fail = (e: Error) => toast(e.message, true)
  const save = useMutation({
    onError: fail,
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
    onError: fail,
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
      const rest = total - picked.reduce((s, id) => s + money.parseRupees(inputs[id] || '0', true), 0)
      left = `${money.formatPaise(Math.abs(rest))} ${rest < 0 ? 'over' : 'left'}`
    } else if (type === 'percent') {
      const rest = Math.round((100 - picked.reduce((s, id) => s + Number(inputs[id] || 0), 0)) * 100) / 100
      if (Number.isFinite(rest)) left = `${Math.abs(rest)}% ${rest < 0 ? 'over' : 'left'}`
    }
  } catch { /* validation alert below explains invalid input */ }

  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-3">
      <BackLink to={`/groups/${groupId}`}>Back to group</BackLink>
      <h1 className="text-2xl font-bold">{expense ? 'Edit expense' : 'Add expense'}</h1>
      <label className="block">Amount (₹)
        <input className="input mt-1 text-2xl font-semibold" inputMode="decimal" required autoFocus={!expense}
          value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="block">Title (optional)
        <input className="input mt-1" placeholder={`Defaults to ${defaultTitle}`} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block">Paid by
        <select className="input mt-1" value={payer} onChange={(e) => setPayer(e.target.value)}>
          {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
        </select>
      </label>
      <label className="block">Date
        <input className="input mt-1" type="date" required value={spentOn} onChange={(e) => setSpentOn(e.target.value)} />
      </label>
      <fieldset>
        <legend className="mb-1 font-bold">Category</legend>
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
      <fieldset>
        <legend className="mb-1 font-bold">Split</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['equal', 'Equal'], ['exact', 'Exact ₹'], ['percent', 'Percent'], ['shares', 'Shares']] as const).map(([next, label]) => (
            <button key={next} type="button" aria-pressed={type === next} className={type === next ? 'btn' : 'btn-alt'} onClick={() => {
              if (next === type) return
              setType(next)
              setInputs(next === 'shares' ? Object.fromEntries(members.map((m) => [m.id, '1'])) : {})
            }}>{label}</button>
          ))}
        </div>
      </fieldset>
      <div className="card divide-y divide-(--line) py-1!">
        {members.map((m) => {
          const on = picked.includes(m.id)
          const share = shares.find((s) => s.member_id === m.id)
          return (
            <div key={m.id} className="py-2">
              <label className="flex min-h-[44px] items-center gap-2">
                <input type="checkbox" className="size-5" checked={on}
                  onChange={() => setPicked(on ? picked.filter((id) => id !== m.id) : [...picked, m.id])} />
                <Avatar name={m.display_name} size="sm" />
                <span className="min-w-0 flex-1">{m.display_name}</span>
                <strong>{!on ? 'Not included' : share ? money.formatPaise(share.share_paise) : '—'}</strong>
              </label>
              {on && type !== 'equal' && (
                <input className="input mt-2" inputMode="decimal" aria-label={`${m.display_name} ${type} share`}
                  placeholder={type === 'exact' ? '₹' : type === 'percent' ? '%' : 'Shares (e.g. 2)'}
                  value={inputs[m.id] ?? ''} onChange={(e) => setInputs({ ...inputs, [m.id]: e.target.value })} />
              )}
            </div>
          )
        })}
      </div>
      <div className="card flex flex-wrap justify-between gap-2 font-semibold" aria-live="polite">
        <span>
          Split preview: {picked.length} {picked.length === 1 ? 'person' : 'people'}
          {total > 0 ? `, total ${money.formatPaise(total)}` : ''}
        </span>
        <span className="text-(--muted)">{!amount ? 'Enter an amount' : !problem ? 'Fully assigned' : left || 'Needs a fix'}</span>
      </div>
      {amount && problem && <p role="alert" className="text-red-700 dark:text-red-400">{problem}</p>}
      <button className="btn" disabled={busy || !!problem}>{save.isPending ? 'Saving…' : 'Save expense'}</button>
      {expense && (
        <button type="button" className="btn-alt border-red-700! text-red-700! dark:border-red-400! dark:text-red-400!"
          onClick={() => setConfirming(true)}><span className="flex items-center justify-center gap-2"><Icon name="trash" />Delete expense</span></button>
      )}
      <ConfirmDialog open={confirming} title="Delete expense?" action={remove.isPending ? 'Deleting…' : 'Delete'} disabled={busy}
        onClose={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); remove.mutate() }}>
        <p className="text-sm text-(--muted)">Balances will be recalculated.</p>
      </ConfirmDialog>
      {(save.error || remove.error) && <ErrorBox error={(save.error || remove.error)!} />}
      {expense && <History groupId={groupId} expenseId={expense.id} members={members} />}
    </form>
  )
}
