import { useRef, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '../lib/supabase'
import { computeBalances, formatPaise, parseRupees } from '../lib/money'
import { exactSettleUp, greedySettleUp, type Transfer } from '../lib/settleUp'
import { buildUpiLink } from '../lib/upi'
import { useGroupData } from '../lib/useGroupData'
import { uuid } from '../lib/uuid'
import { useAuth } from '../components/AuthProvider'
import { BackLink, ErrorBox, GroupNav, Loading, StaleBanner } from '../components/Status'
import { toast } from '../components/ui'

export default function SettleUp() {
  const groupId = useParams().groupId!
  const user = useAuth().user!
  const query = useGroupData(groupId, user.id)
  const queryClient = useQueryClient()
  const userIds = query.data?.members.flatMap((m) => m.user_id ?? []) ?? []
  const upi = useQuery({
    queryKey: ['upi', userIds],
    enabled: userIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('id, upi_id').in('id', userIds)
      if (error) throw error
      return data as { id: string; upi_id: string | null }[]
    },
  })
  const [mode, setMode] = useState<'exact' | 'greedy'>('exact')
  const [qr, setQr] = useState('')
  const [form, setForm] = useState({ from: '', to: '', amount: '' })
  // One request_key per payment, kept until it succeeds, so retries cannot duplicate it
  const keys = useRef(new Map<string, string>())
  const rpc = useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: object; autoConfirmed?: boolean }) => {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
    },
    onError: (e) => toast(e.message, true),
    onSuccess: (_, v) => {
      if (v.fn === 'record_settlement') {
        toast(v.autoConfirmed ? 'Payment recorded and confirmed' : 'Payment recorded. Waiting for confirmation.')
      } else {
        toast((v.args as { p_approve: boolean }).p_approve ? 'Payment confirmed' : 'Payment rejected')
      }
      return queryClient.invalidateQueries({ queryKey: ['group', groupId] })
    },
  })

  const error = query.error ?? upi.error
  const upiRows = userIds.length ? upi.data : []
  if (!query.data || !upiRows)
    return error ? <ErrorBox error={error} onRetry={() => { query.refetch(); upi.refetch() }} /> : <Loading />
  const { group, members, expenses, settlements } = query.data
  if (!group) return <p className="card">Group not found, or you are not a member.</p>

  const name = (id: string) => members.find((m) => m.id === id)?.display_name ?? 'Unknown'
  const me = members.find((m) => m.user_id === user.id)
  const isCreator = group.created_by === user.id
  const pendingClaimsCount = isCreator ? members.filter((m) => m.pending_user_id).length : 0
  const pending = settlements.filter((s) => s.status === 'pending')
  const past = settlements.filter((s) => s.status !== 'pending').sort((a, b) => b.created_at.localeCompare(a.created_at))
  // Pending payments count here, so nobody is told to pay the same debt twice
  const allSplits = expenses.flatMap((e) => e.splits)
  const confirmedBalances = computeBalances(members, expenses, allSplits, settlements)
  const balances = computeBalances(members, expenses, allSplits,
    settlements.map((s) => (s.status === 'pending' ? { ...s, status: 'confirmed' as const } : s)))
  const pendingReversal = pending.some(
    (s) => confirmedBalances[s.from_member] <= 0 && balances[s.from_member] > 0,
  )
  const exact = exactSettleUp(balances)
  const greedy = greedySettleUp(balances)
  const shown = mode === 'exact' ? exact.transfers : greedy
  const saved = greedy.length - exact.transfers.length

  async function record(t: Transfer) {
    const id = `${t.from}:${t.to}:${t.amount_paise}`
    const key = keys.current.get(id) ?? uuid()
    keys.current.set(id, key)
    const payee = members.find((m) => m.id === t.to)
    const autoConfirmed = payee?.user_id === user.id || isCreator
    await rpc.mutateAsync({
      fn: 'record_settlement',
      autoConfirmed,
      args: {
        p_group_id: groupId, p_from_member: t.from, p_to_member: t.to, p_amount_paise: t.amount_paise, p_request_key: key,
      },
    })
    keys.current.delete(id)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (rpc.isPending) return
    try {
      const amount_paise = parseRupees(form.amount)
      if (!form.from || !form.to || form.from === form.to) {
        toast('Choose two different people', true)
        return
      }
      await record({ from: form.from, to: form.to, amount_paise })
      setForm({ from: '', to: '', amount: '' })
    } catch (err) { toast((err as Error).message, true) }
  }
  async function copy(id: string) {
    try { await navigator.clipboard.writeText(id); toast('UPI ID copied') }
    catch { toast(`Copy this UPI ID: ${id}`) }
  }

  return (
    <>
      <BackLink to="/">All groups</BackLink>
      {(query.isRefetchError || upi.isRefetchError) && (
        <StaleBanner onRetry={() => { query.refetch(); if (userIds.length) upi.refetch() }} />
      )}
      <h1 className="text-2xl font-bold">{group.name}</h1>
      <GroupNav id={groupId} pending={pendingClaimsCount} />
      <h2 className="text-xl font-bold">Settle up</h2>
      <div className="flex gap-2">
        {(['exact', 'greedy'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? 'btn' : 'btn-alt'} onClick={() => setMode(m)}>
            {m === 'exact' ? 'Exact' : 'Greedy'} ({m === 'exact' ? exact.transfers.length : greedy.length})
          </button>
        ))}
      </div>
      {exact.mode === 'greedy' && <p className="text-sm text-(--muted)">More than 15 people have a balance, so Exact uses the greedy method.</p>}
      {saved > 0 && <p className="rounded-lg bg-amber-100 p-3 font-semibold text-amber-950 dark:bg-amber-950/60 dark:text-amber-200">Exact saves {saved} transfer{saved > 1 && 's'}.</p>}
      {pending.length > 0 && <p className="text-sm text-(--muted)">Suggestions assume pending payments will be confirmed.</p>}
      {pendingReversal && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
          A pending payment exceeds what that person currently owes, so suggestions temporarily reverse the extra amount until it is reviewed.
        </p>
      )}
      {shown.length === 0 && <p className="card">Nothing left to suggest.</p>}

      {shown.map((t) => {
        const id = `${t.from}:${t.to}:${t.amount_paise}`
        const payee = members.find((m) => m.id === t.to)!
        const vpa = upiRows.find((p) => p.id === payee.user_id)?.upi_id
        const link = vpa ? buildUpiLink(vpa, payee.display_name, t.amount_paise, group.name) : null
        const settleUrl = `${window.location.origin}/groups/${groupId}/settle`
        const remindText = me?.id === t.to
          ? `Hi ${name(t.from)}, you owe ${formatPaise(t.amount_paise)} for ${group.name}. Settle up here: ${settleUrl}`
          : `Reminder: ${name(t.from)} owes ${formatPaise(t.amount_paise)} to ${name(t.to)} for ${group.name}. Settle up here: ${settleUrl}`
        const remindUrl = `https://wa.me/?text=${encodeURIComponent(remindText)}`
        return (
          <div key={id} className="card space-y-2">
            <p className="text-sm text-(--muted)">{name(t.from)} pays {name(t.to)}</p>
            <p className="text-3xl font-bold">{formatPaise(t.amount_paise)}</p>
            {link && vpa ? (
              <>
                <p className="break-all text-sm text-(--muted)">{vpa}</p>
                <a className="btn block py-3.5! text-center text-lg" href={link}>Pay via UPI</a>
                <div className="flex gap-2">
                  <button type="button" className="btn-alt" onClick={() => setQr(qr === id ? '' : id)}>{qr === id ? 'Hide QR' : 'Show QR'}</button>
                  <button type="button" className="btn-alt" onClick={() => copy(vpa)}>Copy UPI ID</button>
                </div>
                {qr === id && (
                  <div className="mx-auto w-fit max-w-full rounded-xl border border-(--line) bg-white p-3 text-center text-slate-900">
                    <QRCodeSVG value={link} size={240} marginSize={4} className="h-auto max-w-full" />
                    <small className="block">Scan with a UPI app to pay {formatPaise(t.amount_paise)}</small>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-(--muted)">
                {!payee.user_id
                  ? `${payee.display_name} has not joined, so there is no UPI ID.`
                  : vpa
                    ? `${payee.display_name}'s saved UPI ID (${vpa}) looks invalid. Ask them to update it in Profile.`
                    : `${payee.display_name} has not added a UPI ID yet.`}
              </p>
            )}
            {me?.id === t.from
              ? <button type="button" className="btn" disabled={rpc.isPending} onClick={() => record(t).catch(() => {})}>I paid</button>
              : <a className="btn-alt block text-center" href={remindUrl} target="_blank" rel="noopener noreferrer">Remind on WhatsApp</a>}
          </div>
        )
      })}
      {rpc.error && <ErrorBox error={rpc.error} />}

      <h2 className="font-bold">Pending payments</h2>
      {pending.length === 0 && <p className="card">No payments waiting for confirmation.</p>}
      {pending.map((s) => {
        const to = members.find((m) => m.id === s.to_member)!
        const canReview = to.user_id ? to.user_id === user.id : isCreator
        return (
          <div key={s.id} className="card space-y-2 border-amber-500!">
            <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-950/80 dark:text-amber-200">
              Awaiting confirmation
            </span>
            <p>{name(s.from_member)} paid {name(s.to_member)} <strong>{formatPaise(s.amount_paise)}</strong></p>
            {canReview ? (
              <div className="flex gap-2">
                {[true, false].map((ok) => (
                  <button key={String(ok)} type="button" className={ok ? 'btn' : 'btn-alt'} disabled={rpc.isPending}
                    onClick={() => rpc.mutate({ fn: 'review_settlement', args: { p_settlement_id: s.id, p_approve: ok } })}>
                    {ok ? 'Confirm' : 'Reject'}
                  </button>
                ))}
              </div>
            ) : <small className="text-(--muted)">Waiting for {name(s.to_member)}</small>}
          </div>
        )
      })}

      <form onSubmit={submit} className="card space-y-2">
        <h2 className="font-bold">Record a payment</h2>
        {(['from', 'to'] as const).map((k) => (
          <select key={k} className="input" required aria-label={k === 'from' ? 'Who paid' : 'Who received'}
            value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })}>
            <option value="">{k === 'from' ? 'Who paid?' : 'Who received?'}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        ))}
        <input className="input" inputMode="decimal" required aria-label="Amount in rupees" placeholder="Amount (₹)"
          value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <button className="btn-alt" disabled={rpc.isPending}>Record payment</button>
      </form>

      <h2 className="font-bold">Past payments</h2>
      {past.length === 0 && <p className="card">No past payments yet.</p>}
      {past.map((s) => (
        <div key={s.id} className="card flex flex-wrap items-center justify-between gap-2">
          <span>
            {name(s.from_member)} to {name(s.to_member)}
            <small className="block text-(--muted)">{new Date(s.created_at).toLocaleDateString('en-IN')}</small>
          </span>
          <span className="text-right">
            <strong className="block">{formatPaise(s.amount_paise)}</strong>
            <small className={`capitalize ${s.status === 'confirmed' ? 'text-teal-800 dark:text-teal-400' : 'text-red-700 dark:text-red-400'}`}>{s.status}</small>
          </span>
        </div>
      ))}
    </>
  )
}
