// What happened to one expense, newest first.
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatPaise } from '../lib/money'
import type { Activity, Member } from '../types/db'
import { ErrorBox, Loading } from './Status'

type Snapshot = { title: string; amount_paise: number; paid_by: string; split_type: string; spent_on?: string; category?: string; shares: Record<string, number> }

export function History({ groupId, expenseId, members }: { groupId: string; expenseId: string; members: Member[] }) {
  const log = useQuery({
    queryKey: ['group', groupId, 'history', expenseId],
    queryFn: async () => {
      const { data, error } = await supabase.from('activity').select('*').eq('group_id', groupId)
        .eq('details->>expense_id', expenseId).order('created_at', { ascending: false })
      if (error) throw error
      return data as Activity[]
    },
  })
  const name = (id: string) => members.find((m) => m.id === id)?.display_name ?? 'A member'
  const show = (s: Snapshot) => (s.spent_on ? `${s.spent_on}, ${s.category}, ` : '') + `${s.title}, ${formatPaise(s.amount_paise)}, paid by ${name(s.paid_by)}, ${s.split_type}: `
    + Object.entries(s.shares).map(([id, p]) => `${name(id)} ${formatPaise(p)}`).join(', ')

  if (log.error) return <ErrorBox error={log.error} onRetry={() => log.refetch()} />
  if (!log.data) return <Loading />
  return (
    <section className="space-y-2">
      <h2 className="font-bold">Edit history</h2>
      {log.data.map((a) => (
        <div key={a.id} className="card">
          <p>{a.action === 'expense_added' ? 'Added' : 'Edited'} by {members.find((m) => m.user_id === a.actor)?.display_name ?? 'A member'}</p>
          <small className="block text-slate-600 dark:text-slate-400">{new Date(a.created_at).toLocaleString('en-IN')}</small>
          {a.details.before != null && <>
            <small className="block">Before: {show(a.details.before as Snapshot)}</small>
            <small className="block">After: {show(a.details.after as Snapshot)}</small>
          </>}
        </div>
      ))}
    </section>
  )
}
