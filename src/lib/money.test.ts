import { describe, expect, it } from 'vitest'
import { computeBalances, formatPaise, parseRupees, splitEqual, splitExact, splitPercent, splitShares } from './money'

const ids = ['a', 'b', 'c']
const members = ids.map((id) => ({ id }))
const shares = (x: { share_paise: number }[]) => x.map((s) => s.share_paise)
const expense = { id: 'e', paid_by: 'a', amount_paise: 10000, deleted_at: null as string | null }
const splits = splitEqual(10000, ['b', 'c']).map((s) => ({ ...s, expense_id: 'e' })) // payer excluded
const paid = { from_member: 'b', to_member: 'a', amount_paise: 5000, status: 'confirmed' as const }
const total = (b: Record<string, number>) => Object.values(b).reduce((x, y) => x + y, 0)

describe('money', () => {
  it('parses without float errors', () => {
    expect(parseRupees('0.29')).toBe(29)
    expect(parseRupees('1234567890.12')).toBe(123456789012)
    for (const bad of ['0', '-1', 'NaN', '1.234', '', '1e3', '999999999999999999'])
      expect(() => parseRupees(bad)).toThrow()
    expect(formatPaise(-10000005)).toBe('-₹1,00,000.05')
  })
  it('splits equally', () => {
    expect(shares(splitEqual(10000, ids))).toEqual([3334, 3333, 3333])
    expect(shares(splitEqual(1, ids))).toEqual([1, 0, 0])
  })
  it('checks exact splits', () => {
    expect(() => splitExact(100, [{ member_id: 'a', share_paise: 99 }])).toThrow()
    expect(() => splitExact(100, [{ member_id: 'a', share_paise: -1 }, { member_id: 'b', share_paise: 101 }])).toThrow()
  })
  it('splits by percent with largest remainder', () => {
    const p = (...v: number[]) => v.map((percent, i) => ({ member_id: ids[i], percent }))
    expect(shares(splitPercent(10000, p(33.33, 33.33, 33.34)))).toEqual([3333, 3333, 3334])
    expect(shares(splitPercent(101, p(50, 50)))).toEqual([51, 50])
    expect(shares(splitPercent(1, p(33.33, 33.33, 33.34)))).toEqual([0, 0, 1])
    expect(shares(splitPercent(9_000_000_000_000_000, p(50, 50)))).toEqual([4_500_000_000_000_000, 4_500_000_000_000_000])
    expect(() => splitPercent(100, p(50, 49))).toThrow()
  })
  it('splits by shares with exact BigInt largest remainder', () => {
    const w = (...v: number[]) => v.map((shares, i) => ({ member_id: ids[i], shares }))
    expect(shares(splitShares(10000, w(2, 1, 1)))).toEqual([5000, 2500, 2500])
    expect(shares(splitShares(10000, w(1, 1, 1)))).toEqual([3334, 3333, 3333])
    expect(shares(splitShares(10000, w(2, 1, 0)))).toEqual([6667, 3333, 0])
    expect(shares(splitShares(1000, w(1.5, 0.5, 2)))).toEqual([375, 125, 500])
    expect(shares(splitShares(9_000_000_000_000_000, w(2, 1, 0)))).toEqual([6_000_000_000_000_000, 3_000_000_000_000_000, 0])
    expect(() => splitShares(100, w(0, 0, 0))).toThrow('greater than zero')
    expect(() => splitShares(100, w(-1, 2))).toThrow('Invalid share')
    expect(() => splitShares(100, w(1.234, 1))).toThrow('Invalid share')
  })
  it('keeps balances summing to zero through edits and deletes', () => {
    const before = computeBalances(members, [expense], splits, [paid])
    expect(before).toEqual({ a: 5000, b: 0, c: -5000 })
    const edited = computeBalances(members, [{ ...expense, amount_paise: 6000 }],
      splits.map((s) => ({ ...s, share_paise: 3000 })), [paid])
    expect(edited).toEqual({ a: 1000, b: 2000, c: -3000 })
    const deleted = computeBalances(members, [{ ...expense, deleted_at: 'now' }], splits, [paid])
    expect(deleted).toEqual({ a: -5000, b: 5000, c: 0 })
    for (const b of [before, edited, deleted]) expect(total(b)).toBe(0)
  })
  it('ignores unconfirmed settlements', () => {
    expect(computeBalances(members, [], [], [{ ...paid, status: 'pending' }])).toEqual({ a: 0, b: 0, c: 0 })
  })
})
