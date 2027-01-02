import { Fragment, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatPaise } from '../lib/money'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { dayLabel, Diff, type Snapshot } from '../components/ui'
import { Avatar, CategoryIcon, Icon } from '../components/Icons'
import { ErrorBox, Loading, Recovery, StaleBanner } from '../components/Status'
import { GroupHeader } from '../components/InviteDialog'
import { ActionLink, Button, EmptyState, Money, StatusBadge, panel } from '../components/Primitives'
import type { Activity as Row, Expense, Member, Settlement, Split } from '../types/db'

type Filter = 'all' | 'expenses' | 'payments' | 'members' | 'deleted'

const PAGE_SIZE = 50
const FILTER_LABELS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'payments', label: 'Payments' },
  { id: 'members', label: 'Members' },
  { id: 'deleted', label: 'Deleted' },
]
const ACTION_GROUP: Record<string, Exclude<Filter, 'all' | 'deleted'>> = {
  group_created: 'members',
  member_added: 'members',
  member_removed: 'members',
  member_left: 'members',
  invite_reset: 'members',
  member_joined: 'members',
  claim_approved: 'members',
  claim_rejected: 'members',
  expense_added: 'expenses',
  expense_edited: 'expenses',
  expense_deleted: 'expenses',
  settlement_recorded: 'payments',
  settlement_reviewed: 'payments',
}

function describe({ action, details: d }: Row, members: Member[], settlements: Settlement[]) {
  const name = (id: unknown) => members.find((m) => m.id === id)?.display_name ?? 'A member'
  const text = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback)
  const money = typeof d.amount_paise === 'number' ? ` (${formatPaise(d.amount_paise)})` : ''
  const s = settlements.find((x) => x.id === d.settlement_id)
  const payment = s ? `a ${formatPaise(s.amount_paise)} payment from ${name(s.from_member)} to ${name(s.to_member)}` : 'a payment'
  const title = `“${text(d.title, 'an expense')}”`
  const who = text(d.display_name, name(d.member_id))
  const phrases: Record<string, string> = {
    group_created: `created the group ${text(d.name, '')}`,
    member_added: `added ${who}`,
    member_removed: `removed ${who}`,
    member_left: `left the group (${who})`,
    invite_reset: 'made a new invite code',
    member_joined: `joined as ${who}`,
    claim_approved: `approved the claim for ${who}`,
    claim_rejected: `rejected the claim for ${who}`,
    expense_added: `added ${title}${money}`,
    expense_edited: `edited ${title}${money}`,
    expense_deleted: `deleted ${title}${money}`,
    settlement_recorded: `recorded ${payment}`,
    settlement_reviewed: `${d.approved ? 'confirmed' : 'rejected'} ${payment}`,
  }
  return phrases[action] ?? 'made a change'
}

export default function Activity() {
  const groupId = useParams().groupId!
  const userId = useAuth().user!.id
  const group = useGroupData(groupId, userId)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')

  const log = useInfiniteQuery({
    queryKey: ['group', groupId, 'activity'],
    initialPageParam: 0,
    refetchInterval: 15000,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.from('activity').select('*').eq('group_id', groupId)
        .order('created_at', { ascending: false }).range(pageParam, pageParam + PAGE_SIZE - 1)
      if (error) throw error
      return data as Row[]
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < PAGE_SIZE ? undefined : allPages.reduce((sum, p) => sum + p.length, 0),
  })

  const deleted = useQuery({
    queryKey: ['group', groupId, 'deleted-expenses'],
    enabled: filter === 'deleted',
    queryFn: async () => {
      const { data, error } = await supabase.from('expenses').select('*, splits(*)')
        .eq('group_id', groupId).not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false }).limit(100)
      if (error) throw error
      return data as (Expense & { splits: Split[] })[]
    },
  })

  const header = (
    <GroupHeader groupId={groupId} group={group.data?.group} members={group.data?.members ?? []} userId={userId}
      onRetry={group.isRefetchError || (filter !== 'deleted' && log.isRefetchError)
        ? () => { group.refetch(); if (filter !== 'deleted') log.refetch() } : undefined} />
  )
  const error = group.error ?? (filter === 'deleted' ? deleted.error : log.error)
  if (!group.data || (filter !== 'deleted' && !log.data))
    return <>{header}{error ? <ErrorBox error={error} onRetry={() => { group.refetch(); log.refetch() }} /> : <Loading />}</>
  const { members, expenses, settlements } = group.data
  if (!group.data.group) return <Recovery title="Activity unavailable" description="This group no longer exists or you do not have access." />

  const liveExpenseIds = new Set(expenses.map((e) => e.id))
  const memberName = (id: string) => members.find((m) => m.id === id)?.display_name ?? 'A member'
  const actorName = (actorId: string) => members.find((m) => m.user_id === actorId)?.display_name ?? 'A member'
  const needle = search.trim().toLowerCase()

  const allItems = log.data?.pages.flat() ?? []
  const filteredItems = allItems.filter((a) => {
    if (filter !== 'all' && ACTION_GROUP[a.action] !== filter) return false
    if (!needle) return true
    const text = `${actorName(a.actor)} ${describe(a, members, settlements)}`.toLowerCase()
    return text.includes(needle)
  })

  const deletedItems = (deleted.data ?? []).filter((e) => {
    if (!needle) return true
    const text = `${e.title} ${e.category} ${memberName(e.paid_by)}`.toLowerCase()
    return text.includes(needle)
  })

  return (
    <>
      {header}
      <header><h2 className="text-2xl font-semibold tracking-tight">Activity</h2><p className="mt-1 text-sm text-(--muted)">Review expense changes, payments, and member activity.</p></header>
      <div className={`${panel} space-y-3 p-4`}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter activity">
        {FILTER_LABELS.map((f) => (
          <Button key={f.id} aria-pressed={filter === f.id} tone={filter === f.id ? 'primary' : 'secondary'}
            onClick={() => setFilter(f.id)}
            className="px-3!">
            {f.label}
          </Button>
        ))}
      </div>
      <label className="block text-sm font-medium">Search {filter === 'deleted' ? 'deleted expenses' : 'activity'}
      <span className="relative mt-2 block">
      <span className="pointer-events-none absolute top-3 left-3 text-(--muted)"><Icon name="search" /></span>
      <input className="input pl-10" type="search" aria-describedby="activity-search-scope"
        placeholder={filter === 'deleted' ? 'Search deleted bills…' : 'Search history…'}
        value={search} onChange={(e) => setSearch(e.target.value)} />
      </span></label>
      <p id="activity-search-scope" className="text-sm text-(--muted)">{filter === 'deleted' ? 'Search covers up to 100 of the most recent deleted expenses.' : 'Search covers loaded activity. Load more to include older entries.'}</p>
      </div>

      {filter === 'deleted' ? (
        deleted.error && !deleted.data ? <ErrorBox error={deleted.error} onRetry={() => deleted.refetch()} />
          : deleted.isPending ? <Loading />
            : <>{deleted.isRefetchError && <StaleBanner onRetry={() => deleted.refetch()} />}
              {deletedItems.length === 0 ? <EmptyState icon="trash" title={needle ? 'No deleted expenses match' : 'No deleted expenses'} />
              : <div className={`${panel} divide-y divide-(--line)`}>{deletedItems.map((e) => (
                <div key={e.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <CategoryIcon category={e.category} />
                    <span className="min-w-0 flex-1">{e.title}</span>
                    <Money paise={e.amount_paise} /><StatusBadge tone="negative">Deleted</StatusBadge>
                  </div>
                  <p className="text-sm text-(--muted)">
                    Paid by {memberName(e.paid_by)} on {e.spent_on} ({e.category}, {e.split_type})
                  </p>
                  <p className="text-sm text-(--muted)">
                    Deleted {e.deleted_at ? new Date(e.deleted_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''}
                  </p>
                  <p className="text-sm text-(--muted)">
                    Shares: {e.splits.map((s) => `${memberName(s.member_id)} ${formatPaise(s.share_paise)}`).join(', ')}
                  </p>
                </div>
              ))}</div>}</>
      ) : (
        <>
          {filteredItems.length === 0 && (
            <EmptyState icon="clock" title={allItems.length === 0 ? 'No activity yet' : 'No matches in loaded activity'} description={log.hasNextPage ? 'Load more to check older activity.' : undefined} />
          )}
          {!!filteredItems.length && <div className={`${panel} divide-y divide-(--line)`}>{filteredItems.map((a, index) => {
            const day = new Date(a.created_at).toLocaleDateString('en-CA')
            const newDay = index === 0 || day !== new Date(filteredItems[index - 1].created_at).toLocaleDateString('en-CA')
            const expenseId = typeof a.details.expense_id === 'string' ? a.details.expense_id : null
            const canOpenExpense = expenseId != null
              && (a.action === 'expense_added' || a.action === 'expense_edited')
              && liveExpenseIds.has(expenseId)
            return (
              <Fragment key={a.id}>
              {newDay && <h3 className="bg-(--hover) px-4 py-2 text-sm font-semibold first:rounded-t-panel">{dayLabel(day)}</h3>}
              <div className="space-y-1 p-4">
                <div className="flex flex-wrap items-start gap-2">
                  <Avatar name={actorName(a.actor)} size="sm" />
                  <p className="min-w-0 flex-1"><strong>{actorName(a.actor)}</strong> {describe(a, members, settlements)}</p>
                  {canOpenExpense && (
                    <ActionLink tone="ghost" to={`/groups/${groupId}/expenses/${expenseId}`} className="text-(--accent)!">View expense</ActionLink>
                  )}
                </div>
                <p className="text-sm text-(--muted)">
                  {new Date(a.created_at).toLocaleTimeString('en-IN', { timeStyle: 'short' })}
                </p>
                {a.details.before != null && a.details.after != null && (
                  <Diff before={a.details.before as Snapshot} after={a.details.after as Snapshot} memberName={memberName} />
                )}
              </div>
              </Fragment>
            )
          })}</div>}
          {log.isFetchNextPageError && <ErrorBox error={log.error ?? new Error('Could not load older activity.')} onRetry={() => log.fetchNextPage()} />}
          {log.hasNextPage && (
            <Button disabled={log.isFetchingNextPage}
              onClick={() => log.fetchNextPage()}>
              {log.isFetchingNextPage ? 'Loading more…' : 'Load more'}
            </Button>
          )}
        </>
      )}
    </>
  )
}
