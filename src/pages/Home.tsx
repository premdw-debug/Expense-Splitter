// Your groups, and the form to create one.
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from '../lib/fetchAll'
import { computeBalances, formatPaise } from '../lib/money'
import type { Expense, Group, Member, Settlement, Split } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { Avatar, Icon } from '../components/Icons'
import { ErrorBox, Loading, StaleBanner } from '../components/Status'

// Accepts a bare code, an invite link, or the whole WhatsApp message
// (a single-line input drops the line breaks, so "Code:" can follow the link with no space)
function inviteCodeFrom(text: string) {
  const found = text.match(/Code:\s*([A-Za-z0-9-]+)\s*$/i) ?? text.match(/\/join\/([A-Za-z0-9-]+)/i)
  return (found?.[1] ?? text).replace(/[\s-]/g, '')
}

export default function Home() {
  const user = useAuth().user!
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [panel, setPanel] = useState<'none' | 'create' | 'join'>('none')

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
      const myRows = scopedMembers.filter((x) => x.user_id === user.id)
      const byGroup: Record<string, number> = {}
      for (const row of myRows) byGroup[row.group_id] = (byGroup[row.group_id] ?? 0) + (balances[row.id] ?? 0)
      const mine = Object.values(byGroup)
      return {
        owed: mine.filter((v) => v > 0).reduce((t, v) => t + v, 0),
        owe: -mine.filter((v) => v < 0).reduce((t, v) => t + v, 0),
        byGroup,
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

  const showCreate = panel === 'create'
  const showJoin = panel === 'join'

  return (
    <>
      <h1 className="text-2xl font-bold">Your groups</h1>
      {totals.isRefetchError && totals.data ? (
        <StaleBanner onRetry={() => totals.refetch()} />
      ) : totals.error && <ErrorBox error={totals.error} onRetry={() => totals.refetch()} />}
      {totals.data && (
        <p className="w-fit rounded-full border border-(--line) bg-(--surface) px-3 py-1 text-sm font-medium text-(--muted)">
          {totals.data.owed === 0 && totals.data.owe === 0 ? 'All settled up'
            : `Net ${totals.data.owed > totals.data.owe ? '+' : totals.data.owed < totals.data.owe ? '−' : ''}${formatPaise(Math.abs(totals.data.owed - totals.data.owe))}`}
        </p>
      )}
      {totals.data && (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="card">
            <dt className="text-sm text-(--muted)">You are owed</dt>
            <dd className="text-3xl font-bold text-teal-800 dark:text-teal-400">{formatPaise(totals.data.owed)}</dd>
          </div>
          <div className="card">
            <dt className="text-sm text-(--muted)">You owe</dt>
            <dd className="text-3xl font-bold text-red-700 dark:text-red-400">{formatPaise(totals.data.owe)}</dd>
          </div>
        </dl>
      )}
      {groups.isPending && <Loading />}
      {groups.error && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
      {groups.data?.length === 0 && <p className="card">No groups yet. Create one or join with a code below.</p>}
      {groups.data?.map((g) => {
        const bal = totals.data?.byGroup[g.id]
        const balLabel = bal === undefined ? null
          : bal === 0 ? 'Settled up'
            : bal > 0 ? `You are owed ${formatPaise(bal)}`
              : `You owe ${formatPaise(-bal)}`
        const balClass = bal === undefined ? ''
          : bal > 0 ? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
            : bal < 0 ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
              : 'bg-(--bg) text-(--muted)'
        return (
          <Link key={g.id} to={`/groups/${g.id}`} className="card flex items-center gap-3 p-3!">
            <Avatar name={g.name} />
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-1">
              <span className="min-w-0 font-semibold">{g.name}</span>
              {balLabel && <span className={`rounded-full px-2.5 py-1 text-sm font-medium ${balClass}`}>{balLabel}</span>}
            </span>
            <Icon name="right" className="size-4 text-(--muted)" />
          </Link>
        )
      })}

      <div className="flex gap-2">
        <button type="button" className={`${showCreate ? 'btn' : 'btn-alt'} flex items-center justify-center gap-2`} aria-expanded={showCreate}
          onClick={() => setPanel(showCreate ? 'none' : 'create')}>
          <Icon name="plus" />{showCreate ? 'Close' : 'Create group'}
        </button>
        <button type="button" className={`${showJoin ? 'btn' : 'btn-alt'} flex items-center justify-center gap-2`} aria-expanded={showJoin}
          onClick={() => setPanel(showJoin ? 'none' : 'join')}>
          <Icon name="qr" />{showJoin ? 'Close' : 'Join with code'}
        </button>
      </div>

      {showJoin && (
        <form className="card space-y-2" onSubmit={(e) => {
          e.preventDefault()
          const code = inviteCodeFrom(String(new FormData(e.currentTarget).get('code')))
          if (code) navigate(`/join/${encodeURIComponent(code)}`)
        }}>
          <h2 className="font-bold">Join with code</h2>
          <label className="block">Invite code or link
            <input className="input mt-1" name="code" required autoFocus placeholder="e.g. ABCD2345 or a pasted link" autoCapitalize="characters" autoComplete="off" />
          </label>
          <button className="btn-alt">Find group</button>
        </form>
      )}

      {showCreate && (
        <form onSubmit={submit} className="card space-y-2">
          <h2 className="font-bold">Create group</h2>
          <label className="block">Group name
            <input className="input mt-1" name="group" required autoFocus placeholder="e.g. Goa trip, Room 204" />
          </label>
          <label className="block">Your name in this group
            <input className="input mt-1" name="you" required placeholder="Your name"
              defaultValue={user.user_metadata.full_name ?? ''} />
          </label>
          <button className="btn" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create group'}</button>
          {create.error && <ErrorBox error={create.error} />}
        </form>
      )}
    </>
  )
}
