// All money is whole paise. No floating-point rupee arithmetic anywhere.
import type { Expense, Member, Settlement, Split } from '../types/db'
export type Share = { member_id: string; share_paise: number }

export function parseRupees(text: string, allowZero = false): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim())
  const paise = m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : NaN
  if (!Number.isSafeInteger(paise) || (paise === 0 && !allowZero))
    throw new Error('Enter a positive amount with at most 2 decimals')
  return paise
}
export const paiseToInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, '0')}`
export function formatPaise(p: number): string {
  const [rupees, paise] = paiseToInput(Math.abs(p)).split('.')
  return `${p < 0 ? '-' : ''}₹${Number(rupees).toLocaleString('en-IN')}.${paise}`
}
/** The fixed order for leftover paise: created_at, then id. */
export const byJoinOrder = (a: Member, b: Member) =>
  a.id === b.id ? 0 : a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1

export function splitEqual(amount: number, ids: string[]): Share[] {
  if (!ids.length) throw new Error('Pick at least one member')
  const extra = amount % ids.length
  const base = (amount - extra) / ids.length
  return ids.map((member_id, i) => ({ member_id, share_paise: base + (i < extra ? 1 : 0) }))
}
export function splitExact(amount: number, entries: Share[]): Share[] {
  if (entries.some((e) => !Number.isSafeInteger(e.share_paise) || e.share_paise < 0))
    throw new Error('Shares cannot be negative')
  const total = entries.reduce((sum, e) => sum + e.share_paise, 0)
  if (total !== amount) throw new Error(`Shares add up to ${formatPaise(total)}, not ${formatPaise(amount)}`)
  return entries
}
/** Entries must be in join order. Percentages may have up to 2 decimals. */
export function splitPercent(amount: number, entries: { member_id: string; percent: number }[]): Share[] {
  const rows = entries.map((e) => {
    const bp = Math.round(e.percent * 100) // hundredths of a percent
    if (!(e.percent >= 0) || Math.abs(e.percent * 100 - bp) > 1e-6) throw new Error('Invalid percentage')
    return { member_id: e.member_id, bp }
  })
  if (rows.reduce((s, r) => s + r.bp, 0) !== 10000) throw new Error('Percentages must add up to 100')
  // BigInt: amount × percentage can exceed the safe integer range
  const parts = rows.map((r) => {
    const n = BigInt(amount) * BigInt(r.bp)
    return { member_id: r.member_id, share_paise: Number(n / 10000n), rest: Number(n % 10000n) }
  })
  const left = amount - parts.reduce((s, p) => s + p.share_paise, 0)
  // sort is stable, so ties keep join order
  ;[...parts].sort((a, b) => b.rest - a.rest).slice(0, left).forEach((p) => p.share_paise++)
  return parts.map(({ member_id, share_paise }) => ({ member_id, share_paise }))
}
/** Entries must be in join order. Share weights may be non-negative with up to 2 decimals (e.g. 2:1:1 or 1.5:1). */
export function splitShares(amount: number, entries: { member_id: string; shares: number }[]): Share[] {
  if (!entries.length) throw new Error('Pick at least one member')
  const rows = entries.map((e) => {
    const w = Math.round(e.shares * 100)
    if (!Number.isFinite(e.shares) || e.shares < 0 || !Number.isSafeInteger(w) || Math.abs(e.shares * 100 - w) > 1e-6)
      throw new Error('Invalid share value (non-negative, up to 2 decimals)')
    return { member_id: e.member_id, w: BigInt(w) }
  })
  const totalWeight = rows.reduce((s, r) => s + r.w, 0n)
  if (totalWeight <= 0n) throw new Error('Total shares must be greater than zero')
  const parts = rows.map((r) => {
    const n = BigInt(amount) * r.w
    return { member_id: r.member_id, share_paise: Number(n / totalWeight), rest: n % totalWeight }
  })
  const left = amount - parts.reduce((s, p) => s + p.share_paise, 0)
  // sort is stable, so ties keep join order
  ;[...parts].sort((a, b) => (b.rest > a.rest ? 1 : b.rest < a.rest ? -1 : 0))
    .slice(0, left).forEach((p) => p.share_paise++)
  return parts.map(({ member_id, share_paise }) => ({ member_id, share_paise }))
}
/** Positive = others owe this member. */
export function computeBalances(
  members: Pick<Member, 'id'>[],
  expenses: Pick<Expense, 'id' | 'paid_by' | 'amount_paise' | 'deleted_at'>[],
  splits: Pick<Split, 'expense_id' | 'member_id' | 'share_paise'>[],
  settlements: Pick<Settlement, 'from_member' | 'to_member' | 'amount_paise' | 'status'>[],
): Record<string, number> {
  const bal: Record<string, number> = Object.fromEntries(members.map((m) => [m.id, 0]))
  const live = new Set<string>()
  for (const e of expenses) if (!e.deleted_at) { live.add(e.id); bal[e.paid_by] += e.amount_paise }
  for (const s of splits) if (live.has(s.expense_id)) bal[s.member_id] -= s.share_paise
  for (const s of settlements) if (s.status === 'confirmed') {
    bal[s.from_member] += s.amount_paise
    bal[s.to_member] -= s.amount_paise
  }
  return bal
}
