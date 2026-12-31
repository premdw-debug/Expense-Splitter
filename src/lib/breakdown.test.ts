import { describe, expect, it } from 'vitest'
import { computeBreakdown } from './breakdown'
import { computeBalances } from './money'

const members = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
const exp = (id: string, paid_by: string, amount_paise: number, spent_on: string, deleted_at: string | null = null) =>
  ({ id, paid_by, amount_paise, spent_on, deleted_at, title: id, created_at: `${spent_on}T10:00:00Z` })
const split = (expense_id: string, member_id: string, share_paise: number) => ({ expense_id, member_id, share_paise })
const pay = (id: string, from_member: string, to_member: string, amount_paise: number, status: 'pending' | 'confirmed' | 'rejected') =>
  ({ id, from_member, to_member, amount_paise, status, created_at: '2026-01-05T10:00:00Z', confirmed_at: null })

const expenses = [
  exp('included', 'a', 1000, '2026-01-03'), // payer has a share
  exp('excluded', 'b', 901, '2026-01-01'), // payer has no share
  exp('edited', 'c', 500, '2026-01-04'), // only its current values exist
  exp('deleted', 'a', 9999, '2026-01-02', '2026-01-06T00:00:00Z'),
]
const splits = [
  split('included', 'a', 334), split('included', 'b', 333), split('included', 'c', 333),
  split('excluded', 'a', 451), split('excluded', 'c', 450),
  split('edited', 'a', 500), split('edited', 'b', 0),
  split('deleted', 'b', 9999),
]
const settlements = [pay('ok', 'c', 'a', 200, 'confirmed'), pay('wait', 'b', 'a', 100, 'pending'), pay('no', 'a', 'b', 50, 'rejected')]

describe('computeBreakdown', () => {
  it('always sums to computeBalances', () => {
    const balances = computeBalances(members, expenses, splits, settlements)
    for (const { id } of members) {
      const sum = computeBreakdown(id, expenses, splits, settlements).reduce((s, i) => s + i.delta_paise, 0)
      expect(sum).toBe(balances[id])
    }
  })
  it('keeps only relevant items, oldest first', () => {
    const ids = (m: string) => computeBreakdown(m, expenses, splits, settlements).map((i) => i.id)
    expect(ids('a')).toEqual(['excluded', 'included', 'edited', 'ok'])
    expect(ids('b')).toEqual(['excluded', 'included']) // zero share in 'edited'
    expect(ids('d')).toEqual([])
  })
})
