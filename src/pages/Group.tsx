import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { computeBalances, formatPaise } from '../lib/money'
import { buildGroupCsv, csvFilename, downloadCsv } from '../lib/csv'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { Avatar, CategoryIcon, CATEGORY_STYLE, Icon } from '../components/Icons'
import { ErrorBox, Loading } from '../components/Status'
import { GroupHeader } from '../components/InviteDialog'
import { ConfirmDialog, dayLabel, toast } from '../components/ui'

export default function Group() {
  const groupId = useParams().groupId!
  const [params] = useSearchParams()
  const tab = ['members', 'settings'].find((t) => t === params.get('tab')) ?? 'expenses'
  const user = useAuth().user!
  const navigate = useNavigate()
  const query = useGroupData(groupId, user.id)
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState('')
  const invite = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [showLeave, setShowLeave] = useState(false)

  const action = useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: object }) => {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
    },
    onError: (e) => toast(e.message, true),
    onSuccess: (_, v) => {
      if (v.fn === 'add_unclaimed_member') { setName(''); toast('Member added') }
      else if (v.fn === 'remove_member') { setRemoving(''); toast('Member removed') }
      else if (v.fn === 'review_member_claim') toast((v.args as { p_approve: boolean }).p_approve ? 'Claim approved' : 'Claim rejected')
      return queryClient.invalidateQueries({ queryKey: ['group', groupId] })
    },
  })

  const claims = useQuery({
    queryKey: ['group', groupId, 'claims'],
    enabled: query.data?.group?.created_by === user.id,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_pending_claims', { p_group_id: groupId })
      if (error) throw error
      return data as { member_id: string; claimant_name: string | null; claimant_email: string | null }[]
    },
  })

  const exitGroup = useMutation({
    mutationFn: async ({ fn, args }: { fn: 'delete_group' | 'leave_group'; args: object }) => {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
    },
    onError: (e) => { setShowDelete(false); setShowLeave(false); toast(e.message, true) },
    onSuccess: async (_, v) => {
      toast(v.fn === 'delete_group' ? 'Group deleted' : 'You left the group')
      queryClient.removeQueries({ queryKey: ['group', groupId] })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['totals'] }),
      ])
      navigate('/', { replace: true })
    },
  })

  if (!query.data) return query.error
    ? <ErrorBox error={query.error} onRetry={() => query.refetch()} /> : <Loading />
  const { group, members, expenses, settlements } = query.data
  if (!group) return <p className="card">Group not found, or you are not a member yet. A name claim needs the creator's approval.</p>

  const balances = computeBalances(members, expenses, expenses.flatMap((e) => e.splits), settlements)
  const myId = members.find((m) => m.user_id === user.id)?.id
  const mine = balances[myId ?? ''] ?? 0
  const isCreator = group.created_by === user.id
  const unsettledCount = members.filter((m) => balances[m.id] !== 0).length
  const hasMyPending = myId != null && settlements.some(
    (s) => s.status === 'pending' && (s.from_member === myId || s.to_member === myId),
  )
  const canLeave = !isCreator && myId != null && mine === 0 && !hasMyPending
  // Display-only totals from the already loaded expenses
  const month = new Date().toLocaleDateString('en-CA').slice(0, 7)
  const sum = (list: typeof expenses) => list.reduce((t, e) => t + e.amount_paise, 0)
  const spent = sum(expenses)
  const ranked = [...new Set(expenses.map((e) => e.category))]
    .map((c) => ({ c, v: sum(expenses.filter((e) => e.category === c)) })).sort((a, b) => b.v - a.v)
  const slices = ranked.length > 4 ? [...ranked.slice(0, 3), { c: 'rest', v: ranked.slice(3).reduce((t, x) => t + x.v, 0) }] : ranked
  const barColor = (c: string) => c === 'rest' ? 'bg-slate-400' : (CATEGORY_STYLE[c] ?? CATEGORY_STYLE.other).bar
  const spendDays = [...new Set(expenses.map((e) => e.spent_on))].sort().reverse()

  function add(e: FormEvent) {
    e.preventDefault()
    if (name.trim()) action.mutate({ fn: 'add_unclaimed_member', args: { p_group_id: groupId, p_display_name: name } })
  }

  return (
    <>
      <GroupHeader groupId={groupId} group={group} members={members} userId={user.id} invite={invite}
        onRetry={query.isRefetchError ? () => query.refetch() : undefined} />
      <Link to={myId ? `/groups/${groupId}/balance/${myId}` : '#'} className="card">
        <span className="block text-sm text-(--muted)">Your balance</span>
        <span className={`block text-2xl font-bold ${mine < 0 ? 'text-red-700 dark:text-red-400' : mine > 0 ? 'text-teal-800 dark:text-teal-400' : ''}`}>
          {mine === 0 ? 'Settled up' : `${mine > 0 ? 'You are owed' : 'You owe'} ${formatPaise(Math.abs(mine))}`}
        </span>
        <small className="block text-sm text-(--accent) underline">Why this balance?</small>
      </Link>

      {tab === 'expenses' && (
        <>
          <Link to={`/groups/${groupId}/expenses/new`} className="btn flex items-center justify-center gap-2 py-3.5 text-lg"><Icon name="plus" />Add expense</Link>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">Expenses ({expenses.length})</h2>
            <button type="button" className="btn-alt flex w-auto! items-center gap-1 px-3 py-2 text-sm" disabled={expenses.length === 0 && settlements.length === 0}
              onClick={() => {
                const csv = buildGroupCsv(group.name, members, expenses, settlements)
                downloadCsv(csvFilename(group.name), csv)
                toast('CSV exported')
              }}>
              <Icon name="download" className="size-4" />Export CSV
            </button>
          </div>
          {expenses.length === 0 && <p className="card">No expenses yet. Add the first one.</p>}
          {spent > 0 && (
            <section aria-label="Spending summary" className="card space-y-2">
              <dl className="flex flex-wrap justify-between gap-2">
                <div><dt className="text-sm text-(--muted)">Total spent</dt><dd className="text-xl font-bold">{formatPaise(spent)}</dd></div>
                <div className="text-right"><dt className="text-sm text-(--muted)">This month</dt><dd className="text-xl font-bold">{formatPaise(sum(expenses.filter((e) => e.spent_on.startsWith(month))))}</dd></div>
              </dl>
              <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
                {slices.map((x) => <span key={x.c} className={barColor(x.c)} style={{ flexGrow: x.v, flexBasis: 0 }} />)}
              </div>
              <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-(--muted)">
                {slices.map((x) => (
                  <li key={x.c} className="flex items-center gap-1">
                    <span aria-hidden="true" className={`size-2 rounded-full ${barColor(x.c)}`} />
                    <span className="capitalize">{x.c === 'rest' ? 'Everything else' : x.c}</span> {formatPaise(x.v)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {spendDays.map((day) => {
            const list = expenses.filter((e) => e.spent_on === day)
            return (
              <section key={day} className="space-y-2">
                <h3 className="sticky top-0 flex justify-between gap-2 bg-(--bg) py-1 text-sm font-semibold">
                  <span>{dayLabel(day)}</span><span className="font-normal text-(--muted)">{formatPaise(sum(list))}</span>
                </h3>
                {list.map((e) => {
            const paidByMe = myId != null && e.paid_by === myId
            const myShare = myId != null ? (e.splits.find((s) => s.member_id === myId)?.share_paise ?? 0) : 0
            const myDelta = (paidByMe ? e.amount_paise : 0) - myShare
            const myLabel = myId == null ? null
              : !paidByMe && myShare === 0 ? 'Not involved'
                : myDelta > 0 ? `You lent ${formatPaise(myDelta)}`
                  : myDelta < 0 ? `You owe ${formatPaise(-myDelta)}`
                    : 'Settled'
            return (
              <Link key={e.id} to={`/groups/${groupId}/expenses/${e.id}`} className="card flex items-center gap-3 p-3!">
                <CategoryIcon category={e.category} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{e.title}</span>
                  <span className="block text-sm text-(--muted)">
                    Paid by {members.find((m) => m.id === e.paid_by)?.display_name} · <span className="capitalize">{e.split_type}</span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-semibold">{formatPaise(e.amount_paise)}</span>
                  {myLabel && (
                    <span className={`block text-xs font-medium ${myDelta < 0 ? 'text-red-700 dark:text-red-400' : myDelta > 0 ? 'text-teal-800 dark:text-teal-400' : 'text-(--muted)'}`}>
                      {myLabel}
                    </span>
                  )}
                </span>
              </Link>
            )
                })}
              </section>
            )
          })}
        </>
      )}

      {tab === 'members' && (
        <>
          {claims.error && <ErrorBox error={claims.error} onRetry={() => claims.refetch()} />}
          <h2 className="font-bold">Members ({members.length})</h2>
          {members.map((m) => {
            // Paid but not yet confirmed: show it, and remind only for what is left over
            const awaiting = settlements.filter((s) => s.status === 'pending' && s.from_member === m.id)
              .reduce((t, s) => t + s.amount_paise, 0)
            const toRemind = -balances[m.id] - awaiting
            return (
              <div key={m.id} className="card">
                <Link to={`/groups/${groupId}/balance/${m.id}`} className="flex min-h-[44px] items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={m.display_name} />
                    <span className="min-w-0">
                      <span className="block font-semibold">{m.display_name}</span>
                      {m.user_id === user.id && <span className="rounded-full px-2 py-0.5 text-xs font-semibold bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200">You</span>}
                      {!m.user_id && (m.pending_user_id
                        ? <span className="rounded-full px-2 py-0.5 text-xs font-semibold bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200">Claim pending</span>
                        : <span className="rounded-full px-2 py-0.5 text-xs font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">Unclaimed</span>)}
                      {awaiting > 0 && <span className="block text-xs font-medium text-amber-800 dark:text-amber-300">Paid {formatPaise(awaiting)}, awaiting confirmation</span>}
                    </span>
                  </span>
                  <span className={balances[m.id] < 0 ? 'shrink-0 text-red-700 dark:text-red-400' : balances[m.id] > 0 ? 'shrink-0 text-teal-800 dark:text-teal-400' : 'shrink-0 text-(--muted)'}>
                    {balances[m.id] > 0 ? '+' : ''}{formatPaise(balances[m.id])}
                  </span>
                </Link>
                {m.user_id !== user.id && (isCreator || (mine > 0 && toRemind > 0)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isCreator && (
                      <button type="button" className="min-h-[44px] min-w-[44px] text-sm text-red-700 underline dark:text-red-400" disabled={action.isPending}
                        onClick={() => setRemoving(m.id)}>Remove</button>
                    )}
                    {mine > 0 && toRemind > 0 && (
                      <a className="ml-auto flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-lg border border-(--accent) px-3 text-sm font-semibold text-(--accent)"
                        aria-label={`Remind ${m.display_name} on WhatsApp`} target="_blank" rel="noopener noreferrer"
                        href={`https://wa.me/?text=${encodeURIComponent(`Hi ${m.display_name}, you owe ${formatPaise(toRemind)} in ${group.name}. Check settle-up here: ${window.location.origin}/groups/${groupId}/settle`)}`}>
                        <Icon name="chat" className="size-4" />Remind
                      </a>
                    )}
                  </div>
                )}
                {isCreator && m.pending_user_id && (() => {
                  const who = claims.data?.find((c) => c.member_id === m.id)
                  return (
                    <>
                      <p className="mt-2 break-all text-sm">{who ? `Requested by ${who.claimant_name || 'no name'} (${who.claimant_email ?? 'no email'})` : 'Loading who asked…'}</p>
                      <div className="mt-2 flex gap-2">
                        {[true, false].map((ok) => (
                          <button key={String(ok)} type="button" className={ok ? 'btn' : 'btn-alt'} disabled={action.isPending || !who}
                            onClick={() => action.mutate({ fn: 'review_member_claim', args: { p_member_id: m.id, p_approve: ok } })}>
                            {ok ? 'Approve' : 'Reject'}
                          </button>
                        ))}
                      </div>
                    </>
                  )
                })()}
              </div>
            )
          })}
          <ConfirmDialog open={!!removing} title={`Remove ${members.find((m) => m.id === removing)?.display_name ?? 'member'}?`}
            action={action.isPending ? 'Removing…' : 'Remove'} disabled={action.isPending}
            onClose={() => setRemoving('')}
            onConfirm={() => action.mutate({ fn: 'remove_member', args: { p_member_id: removing } })}>
            <p className="text-sm text-(--muted)">This removes their access. Anyone with past expenses or payments stays listed so balances don’t change. Make a new invite code to stop them rejoining.</p>
          </ConfirmDialog>
          {isCreator && (
            <form onSubmit={add} className="card space-y-2">
              <label className="block font-bold">Add friend without account
                <input className="input mt-1 font-normal" required aria-label="New member name" placeholder="Friend's name" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <button className="btn-alt" disabled={action.isPending}>Add member</button>
            </form>
          )}
          {action.error && <ErrorBox error={action.error} />}
          <div className="card space-y-2">
            <h2 className="font-bold">Invite friends</h2>
            <button type="button" aria-haspopup="dialog" className="btn flex items-center justify-center gap-2" onClick={() => invite[1](true)}>
              <Icon name="qr" />Invite / Show QR
            </button>
          </div>
        </>
      )}

      {tab === 'settings' && (
        <section className="card space-y-3 border-red-200 dark:border-red-900/60">
          <h2 className="flex items-center gap-2 font-bold text-red-700 dark:text-red-400"><Icon name={isCreator ? 'trash' : 'left'} />{isCreator ? 'Delete group' : 'Leave group'}</h2>
          <p className="text-sm text-(--muted)">{isCreator ? 'Removes the group and its records for everyone.' : 'You lose access to this group.'}</p>
          {!isCreator && !canLeave && (
            <p className="text-sm text-(--muted)">
              {mine !== 0
                ? `Settle your balance to ₹0.00 before leaving (currently ${mine > 0 ? 'owed ' : 'owe '}${formatPaise(Math.abs(mine))}).`
                : 'Resolve your pending payments before leaving.'}
            </p>
          )}
          <button type="button" className="btn-alt border-red-700! text-red-700! dark:border-red-400! dark:text-red-400!"
            disabled={!isCreator && !canLeave}
            onClick={() => isCreator ? setShowDelete(true) : setShowLeave(true)}>
            {isCreator ? 'Delete group' : 'Leave group'}
          </button>
          <ConfirmDialog open={showDelete} title="Delete group?" action={exitGroup.isPending ? 'Deleting…' : 'Delete group'}
            disabled={exitGroup.isPending || confirmName.trim() !== group.name.trim()}
            onClose={() => { setShowDelete(false); setConfirmName('') }}
            onConfirm={() => exitGroup.mutate({ fn: 'delete_group', args: { p_group_id: groupId, p_confirm_name: confirmName } })}>
            {unsettledCount > 0 && (
              <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800 dark:bg-red-950/60 dark:text-red-200">
                {unsettledCount} {unsettledCount === 1 ? 'member still has' : 'members still have'} an unsettled balance.
              </p>
            )}
            <p className="text-sm text-(--muted)">This permanently deletes the group, all expenses, splits, payments, and history for everyone.</p>
            <label className="block text-sm">Type <strong>{group.name}</strong> to confirm
              <input className="input mt-1" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
            </label>
          </ConfirmDialog>
          <ConfirmDialog open={showLeave} title="Leave group?" action={exitGroup.isPending ? 'Leaving…' : 'Leave group'}
            disabled={exitGroup.isPending || !canLeave}
            onClose={() => setShowLeave(false)}
            onConfirm={() => exitGroup.mutate({ fn: 'leave_group', args: { p_group_id: groupId } })}>
            <p className="text-sm text-(--muted)">You will lose access to this group. If you have past expenses or payments, your name stays listed so everyone else’s balances stay accurate.</p>
          </ConfirmDialog>
          {exitGroup.error && <ErrorBox error={exitGroup.error} />}
        </section>
      )}
    </>
  )
}
