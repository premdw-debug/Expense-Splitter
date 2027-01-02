import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Group } from '../types/db'

// The workspace switcher and dashboard share the same RLS-scoped group list.
export function useGroups(userId: string) {
  return useQuery({
    queryKey: ['groups', userId],
    queryFn: async () => {
      const { data, error } = await supabase.from('groups').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as Group[]
    },
  })
}
