// CSV export for a group's expenses, member summary, and settlements.
import { computeBalances, paiseToInput } from './money'
import type { Expense, Member, Settlement, Split } from '../types/db'

const FORMULA_PREFIX = /^[=+\-@\t\r]/
const SAFE_NUMBER = /^-?\d+(?:\.\d+)?$/

export function csvCell(value: unknown): string {
  if (value == null) return ''
  let text = String(value)
  // Neutralize spreadsheet formula injection while keeping plain numbers (e.g. -13.33) numeric
  if (typeof value !== 'number' && FORMULA_PREFIX.test(text) && !SAFE_NUMBER.test(text)) text = `'${text}`
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

const row = (cells: unknown[]) => cells.map(csvCell).join(',')
const paiseNumber = (p: number) => paiseToInput(p)
type CsvMember = Pick<Member, 'id' | 'display_name'>
type CsvExpense = Pick<Expense, 'id' | 'paid_by' | 'amount_paise' | 'title' | 'category' | 'split_type' | 'spent_on' | 'deleted_at'> & {
  splits: Pick<Split, 'expense_id' | 'member_id' | 'share_paise'>[]
}

function memberHeaders(members: Pick<Member, 'display_name'>[]): string[] {
  const seen = new Map<string, number>()
  return members.map((m) => {
    const n = (seen.get(m.display_name) ?? 0) + 1
    seen.set(m.display_name, n)
    return n === 1 ? m.display_name : `${m.display_name} (${n})`
  })
}

function expenseTable(members: CsvMember[], expenses: CsvExpense[]) {
  const labels = memberHeaders(members)
  const nameById = new Map(members.map((m, i) => [m.id, labels[i]]))
  const liveExpenses = expenses.filter((e) => !e.deleted_at)
  const lines: string[] = [
    row(['Date', 'Title', 'Category', 'Paid by', 'Split type', 'Amount (INR)', ...labels.map((l) => `${l} share (INR)`)]),
  ]

  for (const e of liveExpenses) {
    const byMember = new Map(e.splits.map((s) => [s.member_id, s.share_paise]))
    lines.push(row([
      e.spent_on,
      e.title,
      e.category,
      nameById.get(e.paid_by) ?? 'Unknown',
      e.split_type,
      paiseNumber(e.amount_paise),
      ...members.map((m) => paiseNumber(byMember.get(m.id) ?? 0)),
    ]))
  }
  return { lines, nameById, liveExpenses }
}

export function buildFilteredExpensesCsv(groupName: string, members: CsvMember[], expenses: CsvExpense[]): string {
  return [row(['Group', groupName]), row(['Scope', 'Filtered expenses only — excludes settlements and group balances']), '', ...expenseTable(members, expenses).lines].join('\r\n') + '\r\n'
}

export function buildGroupCsv(
  groupName: string,
  members: CsvMember[],
  expenses: CsvExpense[],
  settlements: Pick<Settlement, 'from_member' | 'to_member' | 'amount_paise' | 'status' | 'created_at' | 'confirmed_at'>[],
): string {
  const { lines: expenseLines, nameById, liveExpenses } = expenseTable(members, expenses)
  const balances = computeBalances(members, liveExpenses, liveExpenses.flatMap((e) => e.splits), settlements)
  const lines = [row(['Group', groupName]), '', ...expenseLines]

  lines.push('', row(['Member Summary']), row(['Member', 'Paid (INR)', 'Share (INR)', 'Confirmed sent (INR)', 'Confirmed received (INR)', 'Net balance (INR)']))
  const paidTotals = new Map<string, number>()
  const shareTotals = new Map<string, number>()
  const sentTotals = new Map<string, number>()
  const recvTotals = new Map<string, number>()
  for (const e of liveExpenses) {
    paidTotals.set(e.paid_by, (paidTotals.get(e.paid_by) ?? 0) + e.amount_paise)
    for (const s of e.splits) shareTotals.set(s.member_id, (shareTotals.get(s.member_id) ?? 0) + s.share_paise)
  }
  for (const s of settlements) {
    if (s.status !== 'confirmed') continue
    sentTotals.set(s.from_member, (sentTotals.get(s.from_member) ?? 0) + s.amount_paise)
    recvTotals.set(s.to_member, (recvTotals.get(s.to_member) ?? 0) + s.amount_paise)
  }
  for (const m of members) {
    const bal = balances[m.id] ?? 0
    lines.push(row([
      nameById.get(m.id) ?? m.display_name,
      paiseNumber(paidTotals.get(m.id) ?? 0),
      paiseNumber(shareTotals.get(m.id) ?? 0),
      paiseNumber(sentTotals.get(m.id) ?? 0),
      paiseNumber(recvTotals.get(m.id) ?? 0),
      bal < 0 ? `-${paiseNumber(-bal)}` : paiseNumber(bal),
    ]))
  }

  const orderedSettlements = [...settlements].sort((a, b) => b.created_at.localeCompare(a.created_at))
  if (orderedSettlements.length > 0) {
    lines.push('', row(['Settlements']), row(['Date', 'From', 'To', 'Amount (INR)', 'Status']))
    for (const s of orderedSettlements) {
      lines.push(row([
        (s.confirmed_at ?? s.created_at).slice(0, 10),
        nameById.get(s.from_member) ?? 'Unknown',
        nameById.get(s.to_member) ?? 'Unknown',
        paiseNumber(s.amount_paise),
        s.status,
      ]))
    }
  }

  return lines.join('\r\n') + '\r\n'
}

export function csvFilename(groupName: string, date = new Date().toLocaleDateString('en-CA')): string {
  const slug = groupName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'group'
  return `${slug}-expenses-${date}.csv`
}

export function downloadCsv(filename: string, csv: string): void {
  // Prepend UTF-8 BOM so Excel opens non-ASCII names cleanly
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
