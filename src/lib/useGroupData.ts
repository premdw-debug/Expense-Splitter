// Everything one group's pages need, in one cached query.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { fetchAll } from './fetchAll'
import { byJoinOrder } from './money'
import type { Expense, Group, Member, Settlement, Split } from '../types/db'

export function useGroupData(groupId: string, userId: string) {
  return useQuery({
    queryKey: ['group', groupId, userId],
    refetchInterval: 15000, // picks up other people's changes
    queryFn: async () => {
      const [g, m, e, s] = await Promise.all([
        supabase.from('groups').select('*').eq('id', groupId).maybeSingle(),
        supabase.from('members').select('*').eq('group_id', groupId),
        fetchAll<Expense & { splits: Split[] }>((from, to) => supabase.from('expenses').select('*, splits(*)', { count: 'exact' })
          .eq('group_id', groupId).is('deleted_at', null)
          .order('spent_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
        fetchAll<Settlement>((from, to) => supabase.from('settlements').select('*', { count: 'exact' })
          .eq('group_id', groupId).order('id').range(from, to)),
      ])
      const error = g.error ?? m.error
      if (error) throw error
      return {
        group: g.data as Group | null,
        members: (m.data as Member[]).sort(byJoinOrder),
        expenses: e,
        settlements: s,
      }
    },
  })
}
