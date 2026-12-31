import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatPaise } from '../lib/money'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { BackLink, ErrorBox, GroupNav, Loading, StaleBanner } from '../components/Status'
import type { Activity as Row, Expense, Member, Settlement, Split } from '../types/db'

type Filter = 'all' | 'expenses' | 'payments' | 'members' | 'deleted'
type Snapshot = {
  title: string; amount_paise: number; paid_by: string; split_type: string
  spent_on?: string; category?: string; shares: Record<string, number>
}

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

function formatSnapshot(s: Snapshot, memberName: (id: string) => string): string {
  const meta = s.spent_on ? `${s.spent_on}, ${s.category ?? 'general'}, ` : ''
  const shares = Object.entries(s.shares).map(([id, p]) => `${memberName(id)} ${formatPaise(p)}`).join(', ')
  return `${meta}${s.title}, ${formatPaise(s.amount_paise)}, paid by ${memberName(s.paid_by)}, ${s.split_type}: ${shares}`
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

  const pendingClaimsCount = group.data?.group?.created_by === userId
    ? group.data.members.filter((m) => m.pending_user_id).length
    : 0
  const header = (
    <>
      <BackLink to="/">All groups</BackLink>
      {group.data?.group && <h1 className="text-2xl font-bold">{group.data.group.name}</h1>}
      <GroupNav id={groupId} pending={pendingClaimsCount} />
    </>
  )
  const error = group.error ?? (filter === 'deleted' ? deleted.error : log.error)
  if (!group.data || (filter !== 'deleted' && !log.data))
    return <>{header}{error ? <ErrorBox error={error} onRetry={() => { group.refetch(); log.refetch() }} /> : <Loading />}</>
  const { members, expenses, settlements } = group.data
  if (!group.data.group) return <>{header}<p className="card">Group not found, or you are not a member.</p></>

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
      {(group.isRefetchError || (filter !== 'deleted' && log.isRefetchError)) && (
        <StaleBanner onRetry={() => { group.refetch(); if (filter !== 'deleted') log.refetch() }} />
      )}
      <h2 className="text-xl font-bold">History</h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter history">
        {FILTER_LABELS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={filter === f.id
              ? 'min-h-[44px] rounded-full bg-(--accent) px-4 text-sm font-semibold text-(--on-accent)'
              : 'min-h-[44px] rounded-full border border-(--line) bg-(--surface) px-4 text-sm font-medium text-(--text)'}>
            {f.label}
          </button>
        ))}
      </div>
      <input className="input" type="search" aria-label="Search history"
        placeholder={filter === 'deleted' ? 'Search deleted bills…' : 'Search history…'}
        value={search} onChange={(e) => setSearch(e.target.value)} />

      {filter === 'deleted' ? (
        deleted.error ? <ErrorBox error={deleted.error} onRetry={() => deleted.refetch()} />
          : deleted.isPending ? <Loading />
            : deletedItems.length === 0 ? <p className="card">No deleted expenses{needle ? ' match your search' : ''}.</p>
              : deletedItems.map((e) => (
                <div key={e.id} className="card space-y-1">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span className="min-w-0 line-through decoration-red-500/70">{e.title}</span>
                    <span className="shrink-0">{formatPaise(e.amount_paise)}</span>
                  </div>
                  <small className="block text-(--muted)">
                    Paid by {memberName(e.paid_by)} on {e.spent_on} ({e.category}, {e.split_type})
                  </small>
                  <small className="block text-(--muted)">
                    Deleted {e.deleted_at ? new Date(e.deleted_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''}
                  </small>
                  <small className="block text-(--muted)">
                    Shares: {e.splits.map((s) => `${memberName(s.member_id)} ${formatPaise(s.share_paise)}`).join(', ')}
                  </small>
                </div>
              ))
      ) : (
        <>
          {filteredItems.length === 0 && (
            <p className="card">
              {allItems.length === 0 ? 'Nothing has happened yet.' : 'No matching history found.'}
            </p>
          )}
          {filteredItems.map((a) => {
            const expenseId = typeof a.details.expense_id === 'string' ? a.details.expense_id : null
            const canOpenExpense = expenseId != null
              && (a.action === 'expense_added' || a.action === 'expense_edited')
              && liveExpenseIds.has(expenseId)
            return (
              <div key={a.id} className="card space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0"><strong>{actorName(a.actor)}</strong> {describe(a, members, settlements)}</p>
                  {canOpenExpense && (
                    <Link to={`/groups/${groupId}/expenses/${expenseId}`}
                      className="shrink-0 text-sm font-medium text-(--accent) underline">
                      View
                    </Link>
                  )}
                </div>
                <small className="block text-(--muted)">
                  {new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </small>
                {a.details.before != null && a.details.after != null && (
                  <dl className="grid gap-2 pt-1 text-sm sm:grid-cols-2">
                    {(['before', 'after'] as const).map((k) => (
                      <div key={k} className={`rounded-lg border-l-4 bg-(--bg) p-2 ${k === 'before' ? 'border-red-500' : 'border-teal-600'}`}>
                        <dt className="font-semibold">{k === 'before' ? 'Before' : 'After'}</dt>
                        <dd>{formatSnapshot(a.details[k] as Snapshot, memberName)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )
          })}
          {log.hasNextPage && (
            <button type="button" className="btn-alt" disabled={log.isFetchingNextPage}
              onClick={() => log.fetchNextPage()}>
              {log.isFetchingNextPage ? 'Loading more…' : 'Load more'}
            </button>
          )}
        </>
      )}
    </>
  )
}
