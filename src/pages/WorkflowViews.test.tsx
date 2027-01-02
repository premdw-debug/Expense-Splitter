import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Route, Routes, StaticRouter } from 'react-router-dom'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import SettleUp from './SettleUp'
import Breakdown from './Breakdown'
import Expense from './Expense'
import Group from './Group'
import Activity from './Activity'
import { Diff } from '../components/ui'
import { Layout } from '../components/Layout'
import Home from './Home'
import Profile from './Profile'
import type { Expense as ExpenseRow, Group as GroupRow, Member, Settlement, Split } from '../types/db'

const session = vi.hoisted(() => ({ id: 'payer-user', user_metadata: {} }))
vi.mock('../components/AuthProvider', () => ({ useAuth: () => ({ user: session, loading: false }) }))
vi.mock('../lib/supabase', () => ({ supabase: {} }))

const created_at = '2026-01-01T12:00:00Z'
const group: GroupRow = { id: 'group-1', name: 'A shared group', invite_code: 'ABCD2345', invite_expires_at: null, created_by: 'receiver-user', created_at }
const members: Member[] = [
  { id: 'payer', group_id: group.id, user_id: 'payer-user', pending_user_id: null, display_name: 'Payer', created_at },
  { id: 'receiver', group_id: group.id, user_id: 'receiver-user', pending_user_id: null, display_name: 'Receiver', created_at },
]
const expense: ExpenseRow & { splits: Split[] } = {
  id: 'expense-1', group_id: group.id, paid_by: 'receiver', title: 'Shared dinner', category: 'food',
  amount_paise: 60000, split_type: 'equal', spent_on: '2026-01-01', created_by: 'receiver-user',
  created_at, updated_at: created_at, deleted_at: null, request_key: 'expense-request',
  splits: members.map((member) => ({ member_id: member.id, expense_id: 'expense-1', share_paise: 30000, input_value: null })),
}
const payment: Settlement = {
  id: 'payment-1', group_id: group.id, from_member: 'payer', to_member: 'receiver', amount_paise: 30000,
  status: 'pending', created_by: 'payer-user', created_at, confirmed_at: null, confirmed_by: null, request_key: 'payment-request',
}

function render(path: string, user = 'payer-user', settlements: Settlement[] = [], shell = false, expenses = [expense]) {
  session.id = user
  vi.stubGlobal('window', { location: { origin: 'https://example.test' } })
  vi.stubGlobal('crypto', { randomUUID: () => 'test-request-key' })
  const client = new QueryClient()
  client.setQueryData(['group', group.id, user], { group, members, expenses, settlements })
  client.setQueryData(['upi', members.map((m) => m.user_id)], [{ id: 'receiver-user', upi_id: 'receiver@upi' }])
  client.setQueryData(['group', group.id, 'activity'], { pages: [[]], pageParams: [0] })
  client.setQueryData(['group', group.id, 'history', expense.id], [])
  client.setQueryData(['profile', user], { id: user, name: 'A long example display name for responsive layout verification', upi_id: 'example@upi', created_at })
  client.setQueryData(['groups', user], [group, { ...group, id: 'another-group', name: 'A longer group name for shared accommodation and travel expenses with friends' }])
  client.setQueryData(['totals', user], { owed: 54000000, owe: 30000, byGroup: { [group.id]: -30000, 'another-group': 54000000 } })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}>
    <StaticRouter location={path}>
      <Routes><Route element={shell ? <Layout /> : undefined}>
        <Route path="/" element={<Home />} />
        <Route path="/groups/:groupId" element={<Group />} />
        <Route path="/groups/:groupId/settle" element={<SettleUp />} />
        <Route path="/groups/:groupId/balance/:memberId" element={<Breakdown />} />
        <Route path="/groups/:groupId/expenses/new" element={<Expense />} />
        <Route path="/groups/:groupId/expenses/:expenseId" element={<Expense />} />
        <Route path="/groups/:groupId/activity" element={<Activity />} />
        <Route path="/profile" element={<Profile />} />
      </Route></Routes>
    </StaticRouter>
  </QueryClientProvider>)
  client.clear()
  return html
}

afterEach(() => vi.unstubAllGlobals())
afterAll(async () => {
  // Opt-in, static component QA. Never loaded by the application or included in the build.
  const directory = import.meta.env.VITE_EXPENSE_SPLITTER_LAYOUT_FIXTURES as string | undefined
  if (!directory) return
  const { mkdir, writeFile } = await vi.importActual<{
    mkdir: (path: string, options: { recursive: boolean }) => Promise<unknown>
    writeFile: (path: string, data: string) => Promise<void>
  }>('node:fs/promises')
  const fixtures = {
    groups: '/', ledger: '/groups/group-1', members: '/groups/group-1?tab=members', settings: '/groups/group-1?tab=settings',
    expense: '/groups/group-1/expenses/new', edit: '/groups/group-1/expenses/expense-1', settlement: '/groups/group-1/settle',
    balance: '/groups/group-1/balance/payer', activity: '/groups/group-1/activity', profile: '/profile',
    filtered: '/groups/group-1?category=food&payer=receiver', pending: '/groups/group-1/settle',
  }
  await mkdir(directory, { recursive: true })
  try {
    for (const [name, route] of Object.entries(fixtures)) {
      const markup = render(route, 'payer-user', name === 'pending' ? [payment] : [], true,
        name === 'edit' ? [{ ...expense, amount_paise: 60001 }] : [expense])
      await writeFile(`${directory}/${name}.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/index.css?direct"><title>Layout fixture: ${name}</title></head><body>${markup}</body></html>`)
    }
  } finally { vi.unstubAllGlobals() }
})

describe('protected workspace views (isolated rendering with fixtures)', () => {
  it('renders both confirmed personal balance and group spending beside existing ledger links', () => {
    const html = render('/groups/group-1')
    expect(html).toContain('Your confirmed balance')
    expect(html).toContain('Group spending')
    expect(html).toContain('Shared dinner')
    expect(html).toContain('href="/groups/group-1/expenses/expense-1"')
    expect(html).toContain('href="/groups/group-1?tab=settings"')
  })

  it('combines inclusive dates, category and payer, without changing group spending', () => {
    const other = { ...expense, id: 'other', title: 'Early lunch', spent_on: '2025-12-31', amount_paise: 2000 }
    const wrongCategory = { ...expense, id: 'cat', title: 'Bus ticket', category: 'travel', amount_paise: 1500 }
    const wrongPayer = { ...expense, id: 'by', title: 'Late snack', paid_by: 'payer', amount_paise: 500 }
    const html = render('/groups/group-1?from=2026-01-01&to=2026-01-01&category=food&payer=receiver', 'payer-user', [], false,
      [expense, other, wrongCategory, wrongPayer])
    expect(html).toContain('1 of 4 expenses')
    expect(html).toContain('Shared dinner')
    expect(html).toContain('₹640.00')
    expect(html).not.toMatch(/Early lunch|Bus ticket|Late snack/)
    expect(html).toContain('Export full CSV')
    expect(html).toContain('Export filtered expenses')
  })

  it('distinguishes a filter with no matches from an invalid range', () => {
    expect(render('/groups/group-1?category=rent')).toContain('No matching expenses')
    const invalid = render('/groups/group-1?from=2026-01-02&to=2026-01-01')
    expect(invalid).toContain('From date must be on or before To date.')
    expect(invalid).not.toContain('Shared dinner')
  })

  it('provides UPI and payment recording to the payer, but no UPI launch to the receiver', () => {
    const payer = render('/groups/group-1/settle')
    const receiver = render('/groups/group-1/settle', 'receiver-user')
    expect(payer).toContain('href="upi://pay?')
    expect(payer).toContain('Show QR')
    expect(payer).toContain('Opening a UPI app does not record or verify a payment.')
    expect(receiver).not.toContain('href="upi://pay?')
    expect(receiver).toContain('Remind on WhatsApp')
  })

  it('shows recorded payments as pending with receipt confirmation reserved for the receiver', () => {
    const payer = render('/groups/group-1/settle', 'payer-user', [payment])
    const receiver = render('/groups/group-1/settle', 'receiver-user', [payment])
    expect(payer).toContain('awaiting confirmation')
    expect(payer).not.toContain('Confirm receipt')
    expect(receiver).toContain('Confirm receipt')
    expect(payer).not.toContain('href="upi://pay?')
  })

  it('keeps the confirmed ledger separate from pending payments and reconciles confirmed payments', () => {
    const pending = render('/groups/group-1/balance/payer', 'payer-user', [payment])
    const confirmed = render('/groups/group-1/balance/payer', 'payer-user', [{ ...payment, status: 'confirmed', confirmed_at: created_at }])
    expect(pending).toContain('Confirmed payments sent')
    expect(pending).not.toContain('Payment sent to Receiver')
    expect(confirmed).toContain('Payment sent to Receiver')
    expect(confirmed).toContain('Settled')
  })

  it('shows a rejected payment in history and restores the suggested transfer', () => {
    const html = render('/groups/group-1/settle', 'payer-user', [{ ...payment, status: 'rejected' }])
    expect(html).toContain('Rejected')
    expect(html).toContain('href="upi://pay?')
    expect(html).not.toContain('Confirm receipt')
  })

  it('renders all four split modes and reviews allocations on create and edit routes', () => {
    const create = render('/groups/group-1/expenses/new')
    const edit = render('/groups/group-1/expenses/expense-1')
    for (const label of ['Equal', 'Exact ₹', 'Percent', 'Shares', 'Review and save']) expect(create).toContain(label)
    expect(edit).toContain('Fully allocated')
    expect(edit).toContain('Delete expense')
    expect(edit).not.toContain('+1 paisa')
  })

  it('shows each rounded equal share and identifies who receives the leftover paisa', () => {
    const html = render('/groups/group-1/expenses/expense-1', 'payer-user', [], false, [{ ...expense, amount_paise: 60001 }])
    expect(html).toContain('Final shares')
    expect(html).toContain('₹300.01')
    expect(html).toContain('₹300.00')
    expect(html.match(/\+1 paisa/g)).toHaveLength(1)
    expect(html).toContain('Leftover paise go one each in group join order.')
  })

  it('explains weighted rounding using the fractional share rule', () => {
    const weighted = { ...expense, amount_paise: 10000, split_type: 'shares' as const,
      splits: expense.splits.map((split, i) => ({ ...split, input_value: i ? 2 : 1 })) }
    const html = render('/groups/group-1/expenses/expense-1', 'payer-user', [], false, [weighted])
    expect(html).toContain('₹33.33')
    expect(html).toContain('₹66.67')
    expect(html.match(/\+1 paisa/g)).toHaveLength(1)
    expect(html).toContain('largest fractional shares first')
  })

  it('preserves member and creator-specific management screens and recovery', () => {
    expect(render('/groups/group-1?tab=members')).toContain('Payer')
    expect(render('/groups/group-1?tab=settings')).toContain('Leave group')
    expect(render('/groups/group-1?tab=settings', 'receiver-user')).toContain('Delete group')
    expect(render('/groups/group-1/expenses/missing')).toContain('Expense unavailable')
  })

  it('includes the Activity deleted filter and compares dated expense snapshots', () => {
    expect(render('/groups/group-1/activity')).toContain('Deleted')
    const before = { title: 'Old title', amount_paise: 100, paid_by: 'payer', split_type: 'equal', shares: { payer: 100 } }
    const after = { ...before, title: 'New title', spent_on: '2026-01-02', category: 'food' }
    const html = renderToStaticMarkup(<Diff before={before} after={after} memberName={(id) => id} />)
    for (const value of ['Before', 'After', 'Old title', 'New title', '2026-01-02', 'food']) expect(html).toContain(value)
  })
})
