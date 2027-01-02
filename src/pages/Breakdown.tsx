import { useParams } from 'react-router-dom'
import { computeBreakdown } from '../lib/breakdown'
import { computeBalances } from '../lib/money'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { Avatar, CategoryIcon, Icon } from '../components/Icons'
import { BackLink, ErrorBox, Loading, Recovery } from '../components/Status'
import { ActionLink, EmptyState, Money, StatusBadge, panel, sectionTitle } from '../components/Primitives'
import { GroupHeader } from '../components/InviteDialog'

export default function Breakdown() {
  const { groupId, memberId } = useParams() as { groupId: string; memberId: string }
  const userId = useAuth().user!.id
  const query = useGroupData(groupId, userId)
  const back = <BackLink to={`/groups/${groupId}`}>Back to group</BackLink>
  if (!query.data) return <>{back}{query.error ? <ErrorBox error={query.error} onRetry={() => query.refetch()} /> : <Loading />}</>
  const { group, members, expenses, settlements } = query.data
  const member = members.find((m) => m.id === memberId)
  if (!group || !member) return <>{back}<Recovery title="Balance unavailable" description="This member is no longer in the ledger, or you do not have access to this group." /></>

  const splits = expenses.flatMap((e) => e.splits)
  const balance = computeBalances(members, expenses, splits, settlements)[memberId]
  const items = computeBreakdown(memberId, expenses, splits, settlements)
  const total = items.reduce((s, i) => s + i.delta_paise, 0)
  const nameOf = (id?: string) => members.find((m) => m.id === id)?.display_name ?? 'A member'
  const totals = [
    { label: 'Paid for expenses', value: items.reduce((s, i) => s + (i.paid_paise ?? 0), 0) },
    { label: 'Own share', value: items.reduce((s, i) => s - (i.share_paise ?? 0), 0) },
    { label: 'Confirmed payments sent', value: items.reduce((s, i) => s + (i.kind === 'settlement' && i.delta_paise > 0 ? i.delta_paise : 0), 0) },
    { label: 'Confirmed payments received', value: items.reduce((s, i) => s + (i.kind === 'settlement' && i.delta_paise < 0 ? i.delta_paise : 0), 0) },
  ]

  return (
    <>
      <GroupHeader groupId={groupId} group={group} members={members} userId={userId} onRetry={query.isRefetchError ? () => query.refetch() : undefined} />
      <h2 className="text-2xl font-semibold tracking-tight">Balance breakdown</h2>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <section className={`${panel} space-y-4 p-4 sm:p-5 xl:col-start-2 xl:row-start-1`} aria-label="Balance reconciliation">
        <p className="flex items-center gap-2 font-semibold"><Avatar name={member.display_name} /><span className="min-w-0">{member.display_name}</span></p>
        <dl className="space-y-2 text-sm">
          {totals.map(({ label, value }) => <div key={label} className="flex flex-wrap justify-between gap-x-2"><dt className="text-(--muted)">{label}</dt><dd className="font-semibold"><Money paise={value} signed /></dd></div>)}
        </dl>
        <div className="space-y-1 border-t border-(--line) pt-3">
          <p className="text-sm text-(--muted)">Final outstanding balance</p>
          <p className="text-3xl font-semibold tracking-tight"><Money paise={Math.abs(balance)} /></p>
          <StatusBadge tone={balance > 0 ? 'positive' : balance < 0 ? 'negative' : 'neutral'}>{balance > 0 ? 'Is owed' : balance < 0 ? 'Owes' : 'Settled'}</StatusBadge>
        </div>
        <p className="text-sm text-(--muted)">Pending and rejected payments don’t affect this balance.</p>
      </section>
      <section aria-label="Ledger entries" className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1">
      <h3 className={sectionTitle}>Ledger entries</h3>
      {items.length === 0 && <EmptyState title="No entries yet" description="No expenses or confirmed payments involve this member." />}
      {!!items.length && <div className={`${panel} divide-y divide-(--line)`}>
      {items.map((i) => (
        <div key={`${i.kind}:${i.id}`} className="flex items-start gap-3 p-4">
          {i.kind === 'expense'
            ? <CategoryIcon category={expenses.find((e) => e.id === i.id)?.category ?? 'other'} />
            : <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-(--line) text-(--accent)"><Icon name="pay" /></span>}
          <div className="min-w-0 flex-1">
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 font-semibold">
            <span className="min-w-0">{i.kind === 'expense' ? i.title : `${i.title} ${i.delta_paise > 0 ? 'to' : 'from'} ${nameOf(i.other_member)}`}</span>
            <span className={`min-w-0 ${i.delta_paise < 0 ? 'text-(--negative)' : i.delta_paise > 0 ? 'text-(--positive)' : ''}`}><Money paise={i.delta_paise} signed /></span>
          </div>
          <p className="mt-1 text-sm text-(--muted)">
            {i.date}{i.kind === 'expense' ? <> · Paid <Money paise={i.paid_paise ?? 0} /> · Share <Money paise={i.share_paise ?? 0} /></> : ' · Confirmed payment'}
          </p>
          {i.kind === 'expense' && <ActionLink to={`/groups/${groupId}/expenses/${i.id}`} tone="ghost" className="px-0! text-(--accent)!">View expense</ActionLink>}
          </div>
        </div>
      ))}
      <p className="flex flex-wrap justify-between gap-2 rounded-b-panel bg-(--hover) p-4 font-semibold">
        <span>Total of {items.length} {items.length === 1 ? 'item' : 'items'}</span>
        <Money paise={total} signed />
      </p>
      </div>}
      </section>
      </div>
    </>
  )
}
