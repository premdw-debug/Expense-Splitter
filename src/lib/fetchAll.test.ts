import { expect, it } from 'vitest'
import { fetchAll } from './fetchAll'

it('reads every row even when the server cap is below the page size', async () => {
  const all = Array.from({ length: 1201 }, (_, i) => i)
  const rows = await fetchAll(async (from, to) =>
    ({ data: all.slice(from, Math.min(to + 1, from + 500)), error: null, count: all.length }))
  expect(rows).toEqual(all)
})
