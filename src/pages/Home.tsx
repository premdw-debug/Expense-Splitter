// Your groups, and the form to create one.
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from '../lib/fetchAll'
import { computeBalances } from '../lib/money'
import { useGroups } from '../lib/useGroups'
import type { Expense, Group, Member, Settlement, Split } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { Avatar, Icon } from '../components/Icons'
import { ErrorBox, Loading, StaleBanner } from '../components/Status'
import { Button, Modal, Money, StatusBadge } from '../components/Primitives'
import { AmountRings } from '../components/AmountRings'

// Accepts a bare code, an invite link, or the whole WhatsApp message
// (a single-line input drops the line breaks, so "Code:" can follow the link with no space)
function inviteCodeFrom(text: string) {
  const found = text.match(/Code:\s*([A-Za-z0-9-]+)\s*$/i) ?? text.match(/\/join\/([A-Za-z0-9-]+)/i)
  return (found?.[1] ?? text).replace(/[\s-]/g, '')
}

export function BalanceOverview({ totals, pending }: { totals?: { owed: number; owe: number }; pending: boolean }) {
  const net = totals ? totals.owed - totals.owe : undefined
  const combined = totals ? totals.owed + totals.owe : 0
  const incoming = combined && totals ? totals.owed / combined : 0
  const outgoing = combined && totals ? totals.owe / combined : 0
  const metrics = [
    { label: 'Net balance', value: net, note: 'Across all your groups', icon: 'wallet', iconStyle: 'bg-(--surface) text-(--accent) dark:bg-(--accent-soft)', signed: true, valueStyle: 'text-(--text)' },
    { label: 'You are owed', value: totals?.owed, note: 'Others owe you', icon: 'inbound', iconStyle: 'bg-(--accent-soft) text-(--positive) dark:bg-(--positive-soft)', valueStyle: 'text-(--positive)', fraction: incoming, color: 'var(--positive)' },
    { label: 'You owe', value: totals?.owe, note: 'You owe others', icon: 'outbound', iconStyle: 'bg-(--negative-soft) text-(--negative)', valueStyle: 'text-(--negative)', fraction: outgoing, color: 'var(--negative)' },
  ]

  return (
    <section aria-labelledby="balance-overview" aria-busy={pending} className="space-y-3">
      <h2 id="balance-overview" className="text-base font-semibold tracking-tight">Balance overview</h2>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 dark:sm:grid-cols-2 dark:xl:grid-cols-4">
        {metrics.map((metric, i) => (
          <div key={metric.label} className={`relative min-w-0 rounded-panel border border-(--line) p-3 shadow-panel sm:p-5 dark:rounded-[1.25rem] dark:p-4 dark:sm:p-6 ${i === 0 ? 'col-span-2 bg-(--accent-soft) sm:col-span-1 dark:bg-(image:--feature) dark:sm:col-span-2' : 'bg-(--surface)'}`}>
            <dt className="flex flex-wrap items-center gap-2.5 text-sm font-semibold dark:text-(--muted)">
              <span className={`grid size-8 shrink-0 place-items-center rounded-control ${metric.iconStyle}`}><Icon name={metric.icon} className="size-4" /></span>
              {metric.label}
            </dt>
            <dd className={`mt-3 min-w-0 ${i === 0 && totals ? 'dark:mt-4 dark:min-[360px]:pr-24 dark:sm:pr-36' : ''}`}>
              <span className={`block text-xl font-semibold tracking-tight sm:text-2xl xl:text-3xl ${metric.valueStyle} ${i === 0 ? 'dark:text-[clamp(1.8rem,4vw,3.5rem)] dark:leading-[1.05] dark:font-bold dark:tracking-[-0.05em]' : 'dark:font-bold'}`}>
                {metric.value === undefined ? <span className="text-sm text-(--muted)">{pending ? 'Loading…' : 'Unavailable'}</span> : <Money paise={metric.value} signed={metric.signed} />}
              </span>
              <span className="mt-1 block text-sm text-(--muted)">{metric.note}</span>
            </dd>
            {i === 0 && totals && <AmountRings rings={[{ fraction: incoming, color: 'var(--accent)' }, { fraction: outgoing, color: 'var(--negative)' }]}
              className="pointer-events-none absolute top-1/2 right-4 hidden size-[4.75rem] -translate-y-1/2 dark:min-[360px]:block dark:sm:right-6 dark:sm:size-28" />}
            {metric.fraction !== undefined && totals && <div aria-hidden="true" className="mt-4 hidden h-[3px] rounded-full bg-(--chart-track) dark:block">
              <div className="h-full rounded-full" style={{ width: `${metric.fraction * 100}%`, backgroundColor: metric.color }} />
            </div>}
          </div>
        ))}
      </dl>
    </section>
  )
}

export function GroupBalanceRow({ group, balance, pending = false }: { group: Pick<Group, 'id' | 'name'>; balance?: number; pending?: boolean }) {
  const tone = !balance ? 'neutral' : balance > 0 ? 'positive' : 'negative'
  return (
    <li>
      <Link to={`/groups/${group.id}`} className="grid min-h-18 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-(--hover) focus-visible:-outline-offset-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,14rem)_auto] sm:gap-x-4 sm:px-5">
        <Avatar name={group.name} />
        <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{group.name}</span>
        <span className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 sm:col-start-3 sm:row-start-1 sm:justify-end">
          <StatusBadge tone={tone}>{balance === undefined ? (pending ? 'Balance loading' : 'Balance unavailable') : balance === 0 ? 'Settled' : balance > 0 ? 'You are owed' : 'You owe'}</StatusBadge>
          {balance !== undefined && <span className={`min-w-0 text-sm font-semibold ${tone === 'positive' ? 'text-(--positive)' : tone === 'negative' ? 'text-(--negative)' : ''}`}>
            <Money paise={Math.abs(balance)} />
          </span>}
        </span>
        <Icon name="right" className="col-start-3 row-start-1 size-4 text-(--muted) sm:col-start-4" />
      </Link>
    </li>
  )
}

export default function Home() {
  const user = useAuth().user!
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [panel, setPanel] = useState<'none' | 'create' | 'join'>('none')
  const [formMessage, setFormMessage] = useState('')
  const groups = useGroups(user.id)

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
    if (!p_name || !p_creator_name) {
      setFormMessage('Enter a group name and the name you’ll use in the group.')
      return
    }
    setFormMessage('')
    create.mutate({ p_name, p_creator_name })
  }

  function openPanel(next: 'create' | 'join') {
    setFormMessage('')
    if (!create.isPending) create.reset()
    setPanel(next)
  }

  return (
    <div className="space-y-7 sm:space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-page font-semibold tracking-[-0.045em]">Groups</h1>
          <p className="mt-2 text-sm leading-relaxed text-(--muted) sm:text-base">See what you owe and what you’re owed across your shared expenses.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button tone="primary" className="flex-1 whitespace-nowrap sm:flex-none" aria-haspopup="dialog" onClick={() => openPanel('create')}><Icon name="plus" className="size-4" />Create group</Button>
          <Button className="flex-1 whitespace-nowrap sm:flex-none" aria-haspopup="dialog" onClick={() => openPanel('join')}><Icon name="enter" className="size-4" />Join group</Button>
        </div>
      </header>
      <BalanceOverview totals={totals.data} pending={totals.isPending} />
      {totals.isRefetchError && totals.data ? (
        <StaleBanner onRetry={() => totals.refetch()} />
      ) : totals.error && <ErrorBox error={totals.error} onRetry={() => totals.refetch()} />}
      <section className="space-y-3" aria-labelledby="your-groups">
        <div className="flex items-center gap-2.5">
          <h2 id="your-groups" className="text-lg font-semibold tracking-tight">Your groups</h2>
          {groups.data && <StatusBadge>{groups.data.length} {groups.data.length === 1 ? 'group' : 'groups'}</StatusBadge>}
        </div>
        {groups.isPending && <Loading />}
        {groups.isRefetchError && groups.data ? <StaleBanner onRetry={() => groups.refetch()} />
          : groups.error && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
        {groups.data?.length === 0 && (
          <div className="rounded-panel border border-dashed border-(--line) bg-(--surface) px-5 py-9 text-center sm:py-12">
            <span className="mx-auto grid size-11 place-items-center rounded-control bg-(--accent-soft) text-(--accent)"><Icon name="users" /></span>
            <h3 className="mt-3 font-semibold">No groups yet</h3>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-(--muted)">Create a group to start splitting expenses, or join one with an invite from a friend.</p>
          </div>
        )}
        {!!groups.data?.length && (
          <div className="rounded-panel border border-(--line) bg-(--surface) shadow-panel">
            <div aria-hidden="true" className="flex justify-between rounded-t-panel border-b border-(--line) bg-(--hover) px-4 py-3 text-sm font-medium text-(--muted) sm:px-5 dark:bg-(--lift)">
              <span>Group name</span><span className="sm:pr-8">Your balance</span>
            </div>
            <ul className="divide-y divide-(--line) [&>li:last-child>a]:rounded-b-panel">
              {groups.data.map((group) => <GroupBalanceRow key={group.id} group={group} balance={totals.data?.byGroup[group.id]} pending={totals.isPending} />)}
            </ul>
          </div>
        )}
      </section>

      <Modal open={panel === 'join'} title="Join a group" description="Paste an invite code, link, or WhatsApp invitation." onClose={() => setPanel('none')}>
        <form className="space-y-4" onChange={() => setFormMessage('')} onSubmit={(e) => {
          e.preventDefault()
          const code = inviteCodeFrom(String(new FormData(e.currentTarget).get('code')))
          if (code) navigate(`/join/${encodeURIComponent(code)}`)
          else setFormMessage('Enter a valid invite code or link.')
        }}>
          <label className="block text-sm font-medium">Invite code or link
            <input className="input mt-2" name="code" required data-initial-focus placeholder="e.g. ABCD2345" autoCapitalize="characters" autoComplete="off" />
          </label>
          {formMessage && <p role="alert" className="text-sm text-(--negative)">{formMessage}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setPanel('none')}>Cancel</Button>
            <Button tone="primary" type="submit">Find group</Button>
          </div>
        </form>
      </Modal>
      <Modal open={panel === 'create'} title="Create a group" description="Start a shared ledger for a trip, a household, or any group that splits expenses." onClose={() => setPanel('none')}>
        <form onSubmit={submit} onChange={() => setFormMessage('')} className="space-y-4">
          <label className="block text-sm font-medium">Group name
            <input className="input mt-2" name="group" required data-initial-focus placeholder="e.g. Goa trip, Room 204" />
          </label>
          <label className="block text-sm font-medium">Your name in this group
            <input className="input mt-2" name="you" required placeholder="Your name"
              defaultValue={user.user_metadata.full_name ?? ''} />
          </label>
          {formMessage && <p role="alert" className="text-sm text-(--negative)">{formMessage}</p>}
          {create.error && <ErrorBox error={create.error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setPanel('none')}>Cancel</Button>
            <Button tone="primary" type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create group'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
