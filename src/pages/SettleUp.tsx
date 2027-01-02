import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { computeBalances, formatPaise, parseRupees } from '../lib/money'
import { exactSettleUp, greedySettleUp, type Transfer } from '../lib/settleUp'
import { buildUpiLink } from '../lib/upi'
import { useGroupData } from '../lib/useGroupData'
import { uuid } from '../lib/uuid'
import { createPaymentRecorder } from '../lib/paymentRequest'
import { useAuth } from '../components/AuthProvider'
import { Avatar, Icon } from '../components/Icons'
import { ErrorBox, Loading, Recovery } from '../components/Status'
import { GroupHeader } from '../components/InviteDialog'
import { ConfirmDialog, toast } from '../components/ui'
import { ActionLink, Button, EmptyState, Money, QrPanel, StatusBadge, panel, sectionTitle } from '../components/Primitives'

const Flow = ({ from, to, verb }: { from: string; to: string; verb: string }) => (
  <span className="flex min-w-0 flex-wrap items-center gap-2">
    <span className="flex min-w-0 items-center gap-1.5"><Avatar name={from} size="sm" /><span className="min-w-0">{from}</span></span>
    <Icon name="arrow" className="size-4 text-(--muted)" /><span className="sr-only">{verb}</span>
    <span className="flex min-w-0 items-center gap-1.5"><Avatar name={to} size="sm" /><span className="min-w-0">{to}</span></span>
  </span>
)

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
  const [initiated, setInitiated] = useState('')
  const [formProblem, setFormProblem] = useState('')
  const [paying, setPaying] = useState<Transfer | null>(null) // "I paid" waiting for a yes
  const [form, setForm] = useState({ from: '', to: '', amount: '' })
  // One request_key per payment, kept until it succeeds, so retries cannot duplicate it
  const [sendPayment] = useState(() => createPaymentRecorder(uuid))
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
      return Promise.all([queryClient.invalidateQueries({ queryKey: ['group', groupId] }), queryClient.invalidateQueries({ queryKey: ['totals'] })])
    },
  })

  const error = query.error ?? upi.error
  const upiRows = upi.data ?? []
  if (!query.data)
    return error ? <ErrorBox error={error} onRetry={() => query.refetch()} /> : <Loading />
  const { group, members, expenses, settlements } = query.data
  if (!group) return <Recovery title="Group unavailable" description="This group no longer exists or you do not have access." />

  const name = (id: string) => members.find((m) => m.id === id)?.display_name ?? 'Unknown'
  const me = members.find((m) => m.user_id === user.id)
  const isCreator = group.created_by === user.id
  const canReview = (to: string) => {
    const receiver = members.find((m) => m.id === to)
    return receiver?.user_id ? receiver.user_id === user.id : isCreator
  }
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
  const shown = [...(mode === 'exact' ? exact.transfers : greedy)].sort((a, b) => Number(b.from === me?.id) - Number(a.from === me?.id))
  const saved = greedy.length - exact.transfers.length

  async function record(t: Transfer) {
    const id = `${t.from}:${t.to}:${t.amount_paise}`
    const payee = members.find((m) => m.id === t.to)
    // Mirrors SQL: coalesce(v_to.user_id = auth.uid(), is_group_creator)
    const autoConfirmed = payee?.user_id ? payee.user_id === user.id : isCreator
    return sendPayment(id, (key) => rpc.mutateAsync({
      fn: 'record_settlement',
      autoConfirmed,
      args: {
        p_group_id: groupId, p_from_member: t.from, p_to_member: t.to, p_amount_paise: t.amount_paise, p_request_key: key,
      },
    }))
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (rpc.isPending) return
    try {
      const amount_paise = parseRupees(form.amount)
      if (!form.from || !form.to || form.from === form.to) {
        setFormProblem('Choose two different people.')
        return
      }
      if (!await record({ from: form.from, to: form.to, amount_paise })) return
      setForm({ from: '', to: '', amount: '' })
      setFormProblem('')
    } catch (err) { setFormProblem((err as Error).message) }
  }
  async function copy(id: string) {
    try { await navigator.clipboard.writeText(id); toast('UPI ID copied') }
    catch { toast(`Copy this UPI ID: ${id}`) }
  }

  return (
    <>
      <GroupHeader groupId={groupId} group={group} members={members} userId={user.id}
        onRetry={query.isRefetchError || upi.isRefetchError
          ? () => { query.refetch(); if (userIds.length) upi.refetch() } : undefined} />
      <header><h2 className="text-2xl font-semibold tracking-tight">Settle up</h2><p className="mt-1 text-sm text-(--muted)">Pay outside Expense Splitter, record what was sent, and confirm receipt in the group.</p></header>
      {rpc.error && <ErrorBox error={rpc.error} />}
      <section aria-labelledby="pending-payments" className={`${panel} divide-y divide-(--line)`}>
        <div className="flex flex-wrap items-center gap-2 p-4"><h3 id="pending-payments" className={sectionTitle}>Pending payments</h3><StatusBadge tone={pending.length ? 'warning' : 'neutral'}>{pending.length}</StatusBadge></div>
        {pending.length === 0 && <p className="px-4 py-4 text-sm text-(--muted)">No recorded payments are waiting for confirmation.</p>}
        {[...pending].sort((a, b) => Number(canReview(b.to_member)) - Number(canReview(a.to_member))).map((s) => (
          <div key={s.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><Flow from={name(s.from_member)} to={name(s.to_member)} verb="paid" /><strong><Money paise={s.amount_paise} /></strong></div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="warning">Recorded · awaiting confirmation</StatusBadge>
              {canReview(s.to_member) ? <div className="flex flex-wrap gap-2">
                {[true, false].map((ok) => <Button key={String(ok)} tone={ok ? 'primary' : 'secondary'} disabled={rpc.isPending}
                  onClick={() => rpc.mutate({ fn: 'review_settlement', args: { p_settlement_id: s.id, p_approve: ok } })}>{ok ? 'Confirm receipt' : 'Reject payment'}</Button>)}
              </div> : <span className="text-sm text-(--muted)">Waiting for {members.find((m) => m.id === s.to_member)?.user_id ? name(s.to_member) : 'the group creator'}</span>}
            </div>
          </div>
        ))}
      </section>
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <section aria-labelledby="suggestions" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="suggestions" className={sectionTitle}>Suggested transfers</h3>
      <div className="flex flex-wrap gap-1 rounded-control border border-(--line) bg-(--surface) p-1" role="group" aria-label="Transfer calculation method">
        {(['exact', 'greedy'] as const).map((m) => (
          <Button key={m} aria-pressed={mode === m} tone={mode === m ? 'primary' : 'ghost'} onClick={() => setMode(m)}>
            {m === 'exact' ? 'Exact' : 'Greedy'} ({m === 'exact' ? exact.transfers.length : greedy.length})
          </Button>
        ))}
      </div>
      </div>
      {exact.mode === 'greedy' && <p className="text-sm text-(--muted)">More than 15 people have a balance, so Exact uses the greedy method.</p>}
      {saved > 0 && <p className="text-sm font-medium text-(--positive)">Exact uses {saved} fewer {saved === 1 ? 'transfer' : 'transfers'}.</p>}
      {pending.length > 0 && <p className="text-sm text-(--muted)">Suggestions assume pending payments will be confirmed. The group balance includes only confirmed payments.</p>}
      {pendingReversal && (
        <p role="alert" className="rounded-control bg-(--warning-soft) p-3 text-sm text-(--warning)">
          A pending payment exceeds what that person currently owes, so suggestions temporarily reverse the extra amount until it is reviewed.
        </p>
      )}
      {shown.length === 0 && pending.length > 0 && (
        <EmptyState icon="clock" title="Waiting for confirmation" description="There are no additional transfers suggested. Review the pending payments above." />
      )}
      {shown.length === 0 && pending.length === 0 && (
        <EmptyState icon="check" title="All settled up" description="No transfers are needed for this group." action={<ActionLink to={`/groups/${groupId}/expenses/new`}><Icon name="plus" />Add expense</ActionLink>} />
      )}

      {upi.error && <ErrorBox error={{ message: 'Couldn’t load UPI IDs. You can still record and review payments.' }} onRetry={() => upi.refetch()} />}
      {shown.length > 0 && <div className={`${panel} divide-y divide-(--line)`}>{shown.map((t) => {
        const id = `${t.from}:${t.to}:${t.amount_paise}`
        const payee = members.find((m) => m.id === t.to)!
        const vpa = upiRows.find((p) => p.id === payee.user_id)?.upi_id
        const link = vpa ? buildUpiLink(vpa, payee.display_name, t.amount_paise, group.name) : null
        const isPayer = me?.id === t.from
        const settleUrl = `${window.location.origin}/groups/${groupId}/settle`
        const remindText = me?.id === t.to
          ? `Hi ${name(t.from)}, you owe ${formatPaise(t.amount_paise)} for ${group.name}. Settle up here: ${settleUrl}`
          : `Reminder: ${name(t.from)} owes ${formatPaise(t.amount_paise)} to ${name(t.to)} for ${group.name}. Settle up here: ${settleUrl}`
        const remindUrl = `https://wa.me/?text=${encodeURIComponent(remindText)}`
        return (
          <div key={id} className="min-w-0 space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge tone={isPayer ? 'negative' : me?.id === t.to ? 'positive' : 'neutral'}>{isPayer ? 'Suggested · you pay' : me?.id === t.to ? 'Suggested · to you' : 'Suggested · group transfer'}</StatusBadge></div>
            <div className="flex flex-wrap items-center justify-between gap-3"><Flow from={name(t.from)} to={name(t.to)} verb="pays" /><strong className="text-xl tracking-tight"><Money paise={t.amount_paise} /></strong></div>
            {isPayer && link && vpa ? (
              <>
                <p className="break-all text-sm text-(--muted)">{vpa}</p>
                <div className="flex flex-wrap gap-2">
                  <a className="btn inline-flex w-auto! items-center gap-2 text-sm" href={link} onClick={() => setInitiated(id)}><Icon name="pay" />Pay in a UPI app</a>
                  <Button aria-expanded={qr === id} onClick={() => setQr(qr === id ? '' : id)}><Icon name="qr" />{qr === id ? 'Hide QR' : 'Show QR'}</Button>
                  <Button onClick={() => copy(vpa)}><Icon name="copy" />Copy UPI ID</Button>
                </div>
                {qr === id && <div className="rounded-panel border border-(--line) bg-(--bg) p-3"><QrPanel value={link} caption={`Scan with a UPI app to pay ${formatPaise(t.amount_paise)}`} /></div>}
                <p role="status" className="text-sm text-(--muted)">{initiated === id ? 'UPI app launch requested. Check the result in your UPI app before recording the payment.' : 'Opening a UPI app does not record or verify a payment.'}</p>
              </>
            ) : !link && payee.user_id === user.id && !upi.isPending && !upi.error ? (
              <ActionLink to="/profile" tone="ghost" className="px-0! text-(--accent)!">
                <Icon name="user" className="size-4" />{vpa ? 'Fix' : 'Add'} your UPI ID in Profile
              </ActionLink>
            ) : isPayer && !upi.error ? (
              <p className="text-sm text-(--muted)">
                {upi.isPending && payee.user_id ? 'Looking up the recipient’s UPI ID…' : !payee.user_id
                  ? `${payee.display_name} has not joined, so there is no UPI ID.`
                  : vpa
                    ? `${payee.display_name}'s saved UPI ID (${vpa}) looks invalid. Ask them to update it in Profile.`
                    : `${payee.display_name} has not added a UPI ID yet.`}
              </p>
            ) : null}
            {isPayer
              ? <Button disabled={rpc.isPending} onClick={() => setPaying(t)}>Record payment</Button>
              : <a className="btn-alt inline-flex w-auto! items-center gap-2 text-sm" href={remindUrl} target="_blank" rel="noopener noreferrer"><Icon name="chat" />Remind on WhatsApp</a>}
          </div>
        )
      })}</div>}
      </section>
      <ConfirmDialog open={!!paying} tone="primary" action="Record payment" disabled={rpc.isPending}
        title={paying ? `Record ${formatPaise(paying.amount_paise)} paid to ${name(paying.to)}?` : ''}
        onClose={() => setPaying(null)}
        onConfirm={() => {
          if (!paying) return
          record(paying).then((recorded) => { if (recorded) setPaying(null) }).catch(() => {})
        }}>
        <p className="text-sm text-(--muted)">
          {paying && (() => {
            const payee = members.find((m) => m.id === paying.to)
            const confirmsNow = payee?.user_id ? payee.user_id === user.id : isCreator
            return confirmsNow
              ? 'This counts as confirmed straight away. The app has no undo.'
              : `It will show as awaiting confirmation until ${payee?.user_id ? name(paying.to) : 'the group creator'} confirms it.`
          })()}
        </p>
        {rpc.error && <ErrorBox error={rpc.error} />}
      </ConfirmDialog>
      <form onSubmit={submit} onChange={() => setFormProblem('')} className={`${panel} space-y-3 p-4 sm:p-5`}>
        <h3 className={sectionTitle}>Record a payment</h3>
        <p className="text-sm text-(--muted)">Log money already sent by UPI, cash, or another method. This does not send money.</p>
        {(['from', 'to'] as const).map((k) => (
          <label key={k} className="block text-sm font-medium">{k === 'from' ? 'Who paid' : 'Who received'}<select className="input mt-2" required
            value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })}>
            <option value="">{k === 'from' ? 'Who paid?' : 'Who received?'}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select></label>
        ))}
        <label className="block text-sm font-medium">Amount (₹)<input className="input mt-2" inputMode="decimal" required placeholder="0.00"
          value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
        {formProblem && <p role="alert" className="text-sm text-(--negative)">{formProblem}</p>}
        <Button type="submit" disabled={rpc.isPending}>{rpc.isPending ? 'Please wait…' : 'Record payment'}</Button>
      </form>
      </div>

      <section aria-label="Past payments" className={`${panel} divide-y divide-(--line)`}>
      <h3 className={`${sectionTitle} p-4`}>Past payments</h3>
      {past.length === 0 && <p className="p-4 text-sm text-(--muted)">No confirmed or rejected payments yet.</p>}
      {past.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
          <span className="min-w-0">
            <Flow from={name(s.from_member)} to={name(s.to_member)} verb="paid" />
            <span className="mt-1 block text-sm text-(--muted)">{new Date(s.created_at).toLocaleDateString('en-IN')}</span>
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <strong><Money paise={s.amount_paise} /></strong>
            <StatusBadge tone={s.status === 'confirmed' ? 'positive' : 'negative'}>{s.status === 'confirmed' ? 'Confirmed' : 'Rejected'}</StatusBadge>
          </span>
        </div>
      ))}
      </section>
    </>
  )
}
