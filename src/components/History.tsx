// What happened to one expense, newest first.
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Activity, Member } from '../types/db'
import { ErrorBox, Loading } from './Status'
import { Diff, type Snapshot } from './ui'
import { panel, sectionTitle } from './Primitives'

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

  if (log.error) return <ErrorBox error={log.error} onRetry={() => log.refetch()} />
  if (!log.data) return <Loading />
  return (
    <section className={`${panel} divide-y divide-(--line)`}>
      <h2 className={`${sectionTitle} p-4`}>Edit history</h2>
      {log.data.length === 0 && <p className="p-4 text-sm text-(--muted)">No history available for this expense.</p>}
      {log.data.map((a) => (
        <div key={a.id} className="p-4">
          <p className="font-medium">{a.action === 'expense_added' ? 'Added' : 'Edited'} by {members.find((m) => m.user_id === a.actor)?.display_name ?? 'A member'}</p>
          <p className="text-sm text-(--muted)">{new Date(a.created_at).toLocaleString('en-IN')}</p>
          {a.details.before != null && a.details.after != null && <Diff before={a.details.before as Snapshot} after={a.details.after as Snapshot} memberName={name} />}
        </div>
      ))}
    </section>
  )
}
