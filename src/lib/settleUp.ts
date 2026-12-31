// Turns balances (paise, positive = is owed) into "who pays whom".
export type Transfer = { from: string; to: string; amount_paise: number }
export type Balances = Record<string, number>
export const EXACT_LIMIT = 15

function nonZero(balances: Balances): [string, number][] {
  const all = Object.entries(balances)
  if (all.some(([, v]) => !Number.isSafeInteger(v)) || all.reduce((s, [, v]) => s + v, 0) !== 0)
    throw new Error('Balances must be whole paise and add up to zero')
  return all.filter(([, v]) => v !== 0)
}

/** Largest debtor pays largest creditor until everyone is at zero. At most n - 1 transfers. */
export function greedySettleUp(balances: Balances): Transfer[] {
  const left = nonZero(balances)
  const out: Transfer[] = []
  while (left.some(([, v]) => v !== 0)) {
    const debtor = left.reduce((a, b) => (b[1] < a[1] ? b : a))
    const creditor = left.reduce((a, b) => (b[1] > a[1] ? b : a))
    const amount = Math.min(-debtor[1], creditor[1])
    debtor[1] += amount
    creditor[1] -= amount
    out.push({ from: debtor[0], to: creditor[0], amount_paise: amount })
  }
  return out
}

/**
 * A zero-sum group of size s settles in s - 1 transfers, so n people in k groups need n - k.
 * best[mask] = the most zero-sum groups the people in `mask` can be split into. O(n · 2^n).
 */
export function exactSettleUp(balances: Balances): { mode: 'exact' | 'greedy'; transfers: Transfer[] } {
  const people = nonZero(balances)
  const n = people.length
  if (n > EXACT_LIMIT) return { mode: 'greedy', transfers: greedySettleUp(balances) }
  const sum = new Array<number>(1 << n).fill(0)
  const best = new Array<number>(1 << n).fill(0)
  const dropped = new Array<number>(1 << n).fill(0) // which person to remove to stay optimal
  for (let mask = 1; mask < 1 << n; mask++) {
    let top = -1
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue
      const rest = mask ^ (1 << i)
      sum[mask] = sum[rest] + people[i][1]
      if (best[rest] > top) { top = best[rest]; dropped[mask] = i }
    }
    best[mask] = top + (sum[mask] === 0 ? 1 : 0)
  }
  // Walk back from everyone. Each time the remainder sums to zero, one group is complete.
  const transfers: Transfer[] = []
  let group: [string, number][] = []
  for (let mask = (1 << n) - 1; mask; ) {
    const i = dropped[mask]
    group.push(people[i])
    mask ^= 1 << i
    if (sum[mask] === 0) {
      transfers.push(...greedySettleUp(Object.fromEntries(group)))
      group = []
    }
  }
  return { mode: 'exact', transfers }
}
