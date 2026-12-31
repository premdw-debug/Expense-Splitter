import { describe, expect, it } from 'vitest'
import { exactSettleUp, greedySettleUp, type Balances, type Transfer } from './settleUp'

const make = (...v: number[]): Balances => Object.fromEntries(v.map((x, i) => [`m${i}`, x]))
function expectSettled(balances: Balances, transfers: Transfer[]) {
  const b = { ...balances }
  for (const t of transfers) {
    expect(t.amount_paise).toBeGreaterThan(0)
    b[t.from] += t.amount_paise
    b[t.to] -= t.amount_paise
  }
  expect(Object.values(b).every((v) => v === 0)).toBe(true)
}
function both(balances: Balances) {
  const greedy = greedySettleUp(balances)
  const exact = exactSettleUp(balances)
  expectSettled(balances, greedy)
  expectSettled(balances, exact.transfers)
  return { greedy, exact }
}

describe('settle up', () => {
  it('demo case: greedy 4, exact 3', () => {
    const r = both(make(600, 400, -400, -300, -300))
    expect(r.greedy).toHaveLength(4)
    expect(r.exact.transfers).toHaveLength(3)
  })
  it('handles all zero, two people and ties', () => {
    expect(both(make(0, 0, 0)).exact.transfers).toEqual([])
    expect(both(make(1, -1)).greedy).toEqual([{ from: 'm1', to: 'm0', amount_paise: 1 }])
    expect(both(make(500, 500, -500, -500)).exact.transfers).toHaveLength(2)
  })
  it('uses exact at 15 and falls back above it', () => {
    expect(both(make(...Array(14).fill(100), -1400)).exact.mode).toBe('exact')
    expect(both(make(...Array(8).fill(100), ...Array(8).fill(-100))).exact.mode).toBe('greedy')
  })
  it('settles many pseudo-random groups, exact never worse', () => {
    for (let t = 1; t <= 100; t++) {
      const v = Array.from({ length: t % 9 }, (_, i) => ((t * 37 + i * 91) % 21) - 10)
      const r = both(make(...v, -v.reduce((a, b) => a + b, 0)))
      expect(r.exact.transfers.length).toBeLessThanOrEqual(r.greedy.length)
    }
  })
  it('rejects balances that do not sum to zero', () => expect(() => greedySettleUp(make(1))).toThrow())
})
