import { useParams } from 'react-router-dom'
import { computeBreakdown } from '../lib/breakdown'
import { computeBalances, formatPaise } from '../lib/money'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { Avatar, CategoryIcon, Icon } from '../components/Icons'
import { BackLink, ErrorBox, Loading, StaleBanner } from '../components/Status'

const signed = (p: number) => `${p > 0 ? '+' : ''}${formatPaise(p)}`

export default function Breakdown() {
  const { groupId, memberId } = useParams() as { groupId: string; memberId: string }
  const query = useGroupData(groupId, useAuth().user!.id)
  const back = <BackLink to={`/groups/${groupId}`}>Back to group</BackLink>
  if (!query.data) return <>{back}{query.error ? <ErrorBox error={query.error} onRetry={() => query.refetch()} /> : <Loading />}</>
  const { members, expenses, settlements } = query.data
  const member = members.find((m) => m.id === memberId)
  if (!member) return <>{back}<p className="card">Member not found in this group.</p></>

  const splits = expenses.flatMap((e) => e.splits)
  const balance = computeBalances(members, expenses, splits, settlements)[memberId]
  const items = computeBreakdown(memberId, expenses, splits, settlements)
  const total = items.reduce((s, i) => s + i.delta_paise, 0)
  const nameOf = (id?: string) => members.find((m) => m.id === id)?.display_name ?? 'A member'

  return (
    <>
      {back}
      {query.isRefetchError && <StaleBanner onRetry={() => query.refetch()} />}
      <h1 className="text-2xl font-bold">Why this balance?</h1>
      <div className="card">
        <p className="flex items-center gap-2 text-sm text-(--muted)"><Avatar name={member.display_name} /><span><strong>{member.display_name}</strong> {balance === 0 ? 'is settled up' : balance > 0 ? 'is owed' : 'owes'}</span></p>
        <p className={`text-3xl font-bold ${balance < 0 ? 'text-red-700 dark:text-red-400' : balance > 0 ? 'text-teal-800 dark:text-teal-400' : ''}`}>
          {formatPaise(Math.abs(balance))}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-(--line) pt-3">
          {(['paid_paise', 'share_paise'] as const).map((k) => (
            <div key={k}>
              <dt className="text-sm text-(--muted)">{k === 'paid_paise' ? 'Paid for expenses' : 'Own share'}</dt>
              <dd className="font-semibold">{formatPaise(items.reduce((s, i) => s + (i.kind === 'expense' ? i[k]! : 0), 0))}</dd>
            </div>
          ))}
        </dl>
      </div>
      {items.length === 0 && <p className="card">No expenses or confirmed payments involve this member yet.</p>}
      {items.map((i) => (
        <div key={i.id} className="card flex items-start gap-3">
          {i.kind === 'expense'
            ? <CategoryIcon category={expenses.find((e) => e.id === i.id)?.category ?? 'other'} />
            : <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-(--line) text-(--accent)"><Icon name="pay" /></span>}
          <div className="min-w-0 flex-1">
          <div className="flex justify-between gap-2 font-semibold">
            <span className="min-w-0">{i.kind === 'expense' ? i.title : `${i.title} ${i.delta_paise > 0 ? 'to' : 'from'} ${nameOf(i.other_member)}`}</span>
            <span className={`shrink-0 ${i.delta_paise < 0 ? 'text-red-700 dark:text-red-400' : 'text-teal-800 dark:text-teal-400'}`}>{signed(i.delta_paise)}</span>
          </div>
          <small className="text-(--muted)">
            {i.date}{i.kind === 'expense' && `. Paid ${formatPaise(i.paid_paise!)}, share ${formatPaise(i.share_paise!)}`}
          </small>
          </div>
        </div>
      ))}
      <p className="card flex justify-between gap-2 font-bold">
        <span>Total of {items.length} {items.length === 1 ? 'item' : 'items'}</span>
        <span>{signed(total)}</span>
      </p>
    </>
  )
}
