import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { BalanceOverview, GroupBalanceRow } from './Home'

// These render tests never mount the data-fetching page or connect to Supabase.
vi.mock('../lib/supabase', () => ({ supabase: {} }))

describe('Groups dashboard balance presentation', () => {
  it('shows offsetting amounts separately even when net is zero', () => {
    const html = renderToStaticMarkup(<BalanceOverview totals={{ owed: 12345678, owe: 12345678 }} pending={false} />)
    expect(html).toContain('Net balance')
    expect(html).toContain('₹0.00')
    expect(html.match(/₹1,23,456\.78/g)).toHaveLength(2)
    expect(html).not.toMatch(/settled/i)
  })

  it('does not present an unavailable balance as zero', () => {
    const html = renderToStaticMarkup(<BalanceOverview pending={false} />)
    expect(html.match(/Unavailable/g)).toHaveLength(3)
    expect(html).not.toContain('₹0.00')
    expect(html).not.toContain('stroke-dasharray')
  })

  it('draws the dark overview rings in the same proportions as the displayed balances', () => {
    const html = renderToStaticMarkup(<BalanceOverview totals={{ owed: 7500, owe: 2500 }} pending={false} />)
    expect(html).toContain('stroke-dasharray="75 100"')
    expect(html).toContain('stroke-dasharray="25 100"')
    expect(html).toContain('₹75.00')
    expect(html).toContain('₹25.00')
  })

  it('presents a long group name and its full payable balance in a deep link', () => {
    const group = { id: 'group-id', name: 'International exchange students shared accommodation and weekend travel' }
    const html = renderToStaticMarkup(<StaticRouter location="/"><GroupBalanceRow group={group} balance={-987654321} /></StaticRouter>)
    expect(html).toContain(group.name)
    expect(html).toContain('href="/groups/group-id"')
    expect(html).toContain('You owe')
    expect(html).toContain('₹98,76,543.21')
  })
})
