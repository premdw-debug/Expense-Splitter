import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatPaise } from '../lib/money'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { BackLink, ErrorBox, Loading } from '../components/Status'
import type { Activity as Row, Member, Settlement } from '../types/db'

// Some RPCs log only ids, so names and amounts are looked up from the group's rows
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
  const group = useGroupData(groupId, useAuth().user!.id)
  const log = useQuery({
    queryKey: ['group', groupId, 'activity'],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase.from('activity').select('*').eq('group_id', groupId)
        .order('created_at', { ascending: false }).limit(100)
      if (error) throw error
      return data as Row[]
    },
  })
  const back = <BackLink to={`/groups/${groupId}`}>Back to group</BackLink>
  const error = group.error ?? log.error
  if (!group.data || !log.data)
    return <>{back}{error ? <ErrorBox error={error} onRetry={() => { group.refetch(); log.refetch() }} /> : <Loading />}</>
  const { members, settlements } = group.data
  if (!group.data.group) return <>{back}<p className="card">Group not found, or you are not a member.</p></>

  return (
    <>
      {back}
      <h1 className="text-2xl font-bold">Activity</h1>
      {log.data.length === 0 && <p className="card">Nothing has happened yet.</p>}
      {log.data.map((a) => (
        <div key={a.id} className="card">
          <p><strong>{members.find((m) => m.user_id === a.actor)?.display_name ?? 'A member'}</strong> {describe(a, members, settlements)}</p>
          <small className="text-slate-600 dark:text-slate-400">{new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small>
        </div>
      ))}
    </>
  )
}
