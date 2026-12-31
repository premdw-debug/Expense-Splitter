// Your groups, and the form to create one.
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from '../lib/fetchAll'
import { computeBalances, formatPaise } from '../lib/money'
import type { Expense, Group, Member, Settlement, Split } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { ErrorBox, Loading } from '../components/Status'

export default function Home() {
  const user = useAuth().user!
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // RLS only returns groups where you are a confirmed member
  const groups = useQuery({
    queryKey: ['groups', user.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('groups').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as Group[]
    },
  })

  // RLS limits every table to your groups, so one balance calculation covers them all
  const totals = useQuery({
    queryKey: ['totals', user.id],
    refetchInterval: 15000,
    queryFn: async () => {
      const [m, e, s] = await Promise.all([
        fetchAll<Member>((a, b) => supabase.from('members').select('*', { count: 'exact' }).order('id').range(a, b)),
        fetchAll<Expense & { splits: Split[] }>((a, b) => supabase.from('expenses').select('*, splits(*)', { count: 'exact' })
          .is('deleted_at', null).order('id').range(a, b)),
        fetchAll<Settlement>((a, b) => supabase.from('settlements').select('*', { count: 'exact' }).order('id').range(a, b)),
      ])
      // Keep rows consistent across the three parallel reads so mid-fetch membership changes never yield NaN
      const myGroupIds = new Set(m.filter((x) => x.user_id === user.id).map((x) => x.group_id))
      const scopedMembers = m.filter((x) => myGroupIds.has(x.group_id))
      const memberIds = new Set(scopedMembers.map((x) => x.id))
      const scopedExpenses = e.filter((x) =>
        myGroupIds.has(x.group_id)
        && memberIds.has(x.paid_by)
        && x.splits.every((sp) => memberIds.has(sp.member_id)))
      const scopedSettlements = s.filter((x) =>
        myGroupIds.has(x.group_id)
        && memberIds.has(x.from_member)
        && memberIds.has(x.to_member))
      const balances = computeBalances(scopedMembers, scopedExpenses, scopedExpenses.flatMap((x) => x.splits), scopedSettlements)
      const mine = scopedMembers.filter((x) => x.user_id === user.id).map((x) => balances[x.id] ?? 0)
      return {
        owed: mine.filter((v) => v > 0).reduce((t, v) => t + v, 0),
        owe: -mine.filter((v) => v < 0).reduce((t, v) => t + v, 0),
      }
    },
  })

  const create = useMutation({
    mutationFn: async (args: { p_name: string; p_creator_name: string }) => {
      const { data, error } = await supabase.rpc('create_group_with_creator', args)
      if (error) throw error
      return data as string // new group id
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      navigate(`/groups/${id}`)
    },
  })

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const p_name = String(form.get('group')).trim()
    const p_creator_name = String(form.get('you')).trim()
    if (p_name && p_creator_name) create.mutate({ p_name, p_creator_name })
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Your groups</h1>
      {totals.error && <ErrorBox error={totals.error} onRetry={() => totals.refetch()} />}
      {totals.data && (
        <div className="card flex justify-between gap-2 font-semibold">
          <span>You are owed {formatPaise(totals.data.owed)}</span><span>You owe {formatPaise(totals.data.owe)}</span>
        </div>
      )}
      {groups.isPending && <Loading />}
      {groups.error && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
      {groups.data?.length === 0 && <p className="card">No groups yet. Create your first one below.</p>}
      {groups.data?.map((g) => <Link key={g.id} to={`/groups/${g.id}`} className="card font-semibold">{g.name}</Link>)}

      <form className="card space-y-2" onSubmit={(e) => {
        e.preventDefault()
        const code = String(new FormData(e.currentTarget).get('code')).replace(/[\s-]/g, '')
        if (code) navigate(`/join/${encodeURIComponent(code)}`)
      }}>
        <h2 className="font-bold">Join with code</h2>
        <input className="input" name="code" required aria-label="Invite code" placeholder="Invite code" autoCapitalize="characters" autoComplete="off" />
        <button className="btn-alt">Find group</button>
      </form>

      <form onSubmit={submit} className="card space-y-2">
        <h2 className="font-bold">Create group</h2>
        <input className="input" name="group" required aria-label="Group name" placeholder="Group name" />
        <input className="input" name="you" required aria-label="Your name in this group" placeholder="Your name in this group"
          defaultValue={user.user_metadata.full_name ?? ''} />
        <button className="btn" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create group'}</button>
        {create.error && <ErrorBox error={create.error} />}
      </form>
    </>
  )
}
