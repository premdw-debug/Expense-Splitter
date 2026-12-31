import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '../lib/supabase'
import { computeBalances, formatPaise } from '../lib/money'
import { buildGroupCsv, csvFilename, downloadCsv } from '../lib/csv'
import { useGroupData } from '../lib/useGroupData'
import { useAuth } from '../components/AuthProvider'
import { BackLink, ErrorBox, GroupNav, Loading, StaleBanner } from '../components/Status'
import { ConfirmDialog, toast } from '../components/ui'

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
  const [days, setDays] = useState('7')
  const [showQr, setShowQr] = useState(false)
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
      else if (v.fn === 'reset_invite_code') toast('New invite code ready')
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
  const pendingClaimsCount = isCreator ? members.filter((m) => m.pending_user_id).length : 0
  const unsettledCount = members.filter((m) => balances[m.id] !== 0).length
  const hasMyPending = myId != null && settlements.some(
    (s) => s.status === 'pending' && (s.from_member === myId || s.to_member === myId),
  )
  const canLeave = !isCreator && myId != null && mine === 0 && !hasMyPending
  const link = `${window.location.origin}/join/${group.invite_code}`
  const waInviteUrl = `https://wa.me/?text=${encodeURIComponent(`Join "${group.name}" on Expense Splitter!\nLink: ${link}\nCode: ${group.invite_code}`)}`
  const expires = group.invite_expires_at ? new Date(group.invite_expires_at) : null
  const expired = !!expires && expires.getTime() <= Date.now()

  async function copy() {
    try { await navigator.clipboard.writeText(link); toast('Link copied') }
    catch { toast(`Copy this link: ${link}`) }
  }
  function add(e: FormEvent) {
    e.preventDefault()
    if (name.trim()) action.mutate({ fn: 'add_unclaimed_member', args: { p_group_id: groupId, p_display_name: name } })
  }

  return (
    <>
      <BackLink to="/">All groups</BackLink>
      {query.isRefetchError && <StaleBanner onRetry={() => query.refetch()} />}
      <h1 className="text-2xl font-bold">{group.name}</h1>
      <Link to={myId ? `/groups/${groupId}/balance/${myId}` : '#'} className="card">
        <span className="block text-sm text-(--muted)">Your balance</span>
        <span className={`block text-2xl font-bold ${mine < 0 ? 'text-red-700 dark:text-red-400' : mine > 0 ? 'text-teal-800 dark:text-teal-400' : ''}`}>
          {mine === 0 ? 'Settled up' : `${mine > 0 ? 'You are owed' : 'You owe'} ${formatPaise(Math.abs(mine))}`}
        </span>
        <small className="block text-sm text-(--accent) underline">Why this balance?</small>
      </Link>
      <GroupNav id={groupId} pending={pendingClaimsCount} />

      {tab === 'expenses' && (
        <>
          <Link to={`/groups/${groupId}/expenses/new`} className="btn block py-3.5 text-center text-lg">Add expense</Link>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">Expenses ({expenses.length})</h2>
            <button type="button" className="btn-alt w-auto! px-3 py-2 text-sm" disabled={expenses.length === 0 && settlements.length === 0}
              onClick={() => {
                const csv = buildGroupCsv(group.name, members, expenses, settlements)
                downloadCsv(csvFilename(group.name), csv)
                toast('CSV exported')
              }}>
              Export CSV
            </button>
          </div>
          {expenses.length === 0 && <p className="card">No expenses yet. Add the first one.</p>}
          {expenses.map((e) => {
            const paidByMe = myId != null && e.paid_by === myId
            const myShare = myId != null ? (e.splits.find((s) => s.member_id === myId)?.share_paise ?? 0) : 0
            const myDelta = (paidByMe ? e.amount_paise : 0) - myShare
            const myLabel = myId == null ? null
              : !paidByMe && myShare === 0 ? 'Not involved'
                : myDelta > 0 ? `You lent ${formatPaise(myDelta)}`
                  : myDelta < 0 ? `You owe ${formatPaise(-myDelta)}`
                    : 'Settled'
            return (
              <Link key={e.id} to={`/groups/${groupId}/expenses/${e.id}`} className="card">
                <span className="flex justify-between gap-2 font-semibold">
                  <span className="min-w-0">{e.title}</span>
                  <span className="shrink-0">{formatPaise(e.amount_paise)}</span>
                </span>
                <span className="flex justify-between gap-2 text-sm text-(--muted)">
                  <span>Paid by {members.find((m) => m.id === e.paid_by)?.display_name} on {e.spent_on}</span>
                  {myLabel && (
                    <span className={myDelta < 0 ? 'shrink-0 text-red-700 dark:text-red-400' : myDelta > 0 ? 'shrink-0 text-teal-800 dark:text-teal-400' : 'shrink-0'}>
                      {myLabel}
                    </span>
                  )}
                </span>
              </Link>
            )
          })}
        </>
      )}

      {tab === 'members' && (
        <>
          {claims.error && <ErrorBox error={claims.error} onRetry={() => claims.refetch()} />}
          <h2 className="font-bold">Members ({members.length})</h2>
          {members.map((m) => (
            <div key={m.id} className="card">
              <Link to={`/groups/${groupId}/balance/${m.id}`} className="flex min-h-[44px] items-center justify-between gap-2">
                <span className="min-w-0">{m.display_name}{m.user_id === user.id && ' (you)'}
                  {!m.user_id && <small className="block text-(--muted)">{m.pending_user_id ? 'Claim pending' : 'Unclaimed'}</small>}
                </span>
                <span className={balances[m.id] < 0 ? 'shrink-0 text-red-700 dark:text-red-400' : balances[m.id] > 0 ? 'shrink-0 text-teal-800 dark:text-teal-400' : 'shrink-0 text-(--muted)'}>
                  {balances[m.id] > 0 ? '+' : ''}{formatPaise(balances[m.id])}
                </span>
              </Link>
              {isCreator && m.user_id !== user.id && (
                <button type="button" className="min-h-[44px] text-sm text-red-700 underline dark:text-red-400" disabled={action.isPending}
                  onClick={() => setRemoving(m.id)}>Remove</button>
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
          ))}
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
            {expired
              ? <p className="text-(--muted)">This invite has expired.{!isCreator && ' Ask the group creator for a new one.'}</p>
              : (
                <>
                  <p>Code: <strong className="select-all break-all font-mono text-xl">{group.invite_code}</strong></p>
                  <p className="text-sm text-(--muted)">{expires ? `Works until ${expires.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Does not expire'}</p>
                  <a className="btn block text-center" href={waInviteUrl} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
                  <div className="flex gap-2">
                    <button type="button" className="btn-alt" onClick={copy}>Copy link</button>
                    <button type="button" className="btn-alt" onClick={() => setShowQr((v) => !v)}>{showQr ? 'Hide QR' : 'Join QR'}</button>
                  </div>
                  {showQr && (
                    <div className="mx-auto w-fit max-w-full rounded-xl border border-(--line) bg-white p-3 text-center text-slate-900">
                      <QRCodeSVG value={link} size={220} marginSize={4} className="mx-auto h-auto max-w-full" />
                      <small className="mt-1 block text-slate-600">Scan to join {group.name}</small>
                    </div>
                  )}
                </>
              )}
            {isCreator && (
              <>
                <label className="block pt-2">New code works for
                  <select className="input mt-1" value={days} onChange={(e) => setDays(e.target.value)}>
                    <option value="1">1 day</option><option value="7">7 days</option><option value="">Always</option>
                  </select>
                </label>
                <button type="button" className="btn-alt" disabled={action.isPending}
                  onClick={() => action.mutate({ fn: 'reset_invite_code', args: { p_group_id: groupId, p_expires_in_days: days ? Number(days) : null } })}>
                  Make new code
                </button>
              </>
            )}
          </div>
        </>
      )}

      {tab === 'settings' && (
        <section className="card space-y-3 border-red-200 dark:border-red-900/60">
          <h2 className="font-bold text-red-700 dark:text-red-400">{isCreator ? 'Delete group' : 'Leave group'}</h2>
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
