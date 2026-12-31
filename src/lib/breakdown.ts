// The line items behind one member's balance. Mirrors the rules in computeBalances.
import type { Expense, Settlement, Split } from '../types/db'

export interface BreakdownItem {
  kind: 'expense' | 'settlement'
  id: string
  date: string // YYYY-MM-DD
  title: string
  delta_paise: number // positive = others owe this member more
  paid_paise?: number
  share_paise?: number
  other_member?: string // the other side of a settlement
}

// Timestamps become the viewer's local calendar date, to match spent_on
const localDate = (t: string) => new Date(t).toLocaleDateString('en-CA')

export function computeBreakdown(
  memberId: string,
  expenses: Pick<Expense, 'id' | 'paid_by' | 'amount_paise' | 'deleted_at' | 'title' | 'spent_on' | 'created_at'>[],
  splits: Pick<Split, 'expense_id' | 'member_id' | 'share_paise'>[],
  settlements: Pick<Settlement, 'id' | 'from_member' | 'to_member' | 'amount_paise' | 'status' | 'created_at' | 'confirmed_at'>[],
): BreakdownItem[] {
  const shares = new Map<string, number>()
  for (const s of splits)
    if (s.member_id === memberId) shares.set(s.expense_id, (shares.get(s.expense_id) ?? 0) + s.share_paise)

  const rows: (BreakdownItem & { at: string })[] = []
  for (const e of expenses) {
    const paid = e.paid_by === memberId ? e.amount_paise : 0
    const share = shares.get(e.id) ?? 0
    if (e.deleted_at || (e.paid_by !== memberId && share === 0)) continue
    rows.push({ kind: 'expense', id: e.id, date: e.spent_on, at: e.created_at, title: e.title,
      paid_paise: paid, share_paise: share, delta_paise: paid - share })
  }
  for (const s of settlements) {
    const sent = s.from_member === memberId
    if (s.status !== 'confirmed' || (!sent && s.to_member !== memberId)) continue
    const at = s.confirmed_at ?? s.created_at
    rows.push({ kind: 'settlement', id: s.id, date: localDate(at), at, title: sent ? 'Payment sent' : 'Payment received',
      delta_paise: sent ? s.amount_paise : -s.amount_paise, other_member: sent ? s.to_member : s.from_member })
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
  return rows.map(({ at: _, ...item }) => item)
}
