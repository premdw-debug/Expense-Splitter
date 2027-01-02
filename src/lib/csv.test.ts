import { describe, expect, it } from 'vitest'
import { buildFilteredExpensesCsv, buildGroupCsv, csvCell, csvFilename } from './csv'

describe('csv', () => {
  it('quotes special characters and neutralizes spreadsheet formulas', () => {
    expect(csvCell('Canteen, "Night"')).toBe('"Canteen, ""Night"""')
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(csvCell('+cmd')).toBe("'+cmd")
    expect(csvCell('-cmd')).toBe("'-cmd")
    expect(csvCell('-100')).toBe('-100')
    expect(csvCell('-13.33')).toBe('-13.33')
    expect(csvCell('@evil')).toBe("'@evil")
    expect(csvCell(null)).toBe('')
    expect(csvCell('Plain text')).toBe('Plain text')
  })

  it('builds a clean filename slug', () => {
    expect(csvFilename('Goa Trip 2026!', '2026-12-31')).toBe('goa-trip-2026-expenses-2026-12-31.csv')
    expect(csvFilename('   ', '2026-12-31')).toBe('group-expenses-2026-12-31.csv')
  })

  it('exports the filtered expense rows without a misleading balance or payments section', () => {
    const csv = buildFilteredExpensesCsv('Room 204', [{ id: 'm1', display_name: 'Amit' }], [{
      id: 'e1', title: '=1+1', amount_paise: 500, category: 'food', split_type: 'equal', spent_on: '2026-12-30',
      paid_by: 'm1', deleted_at: null, splits: [{ expense_id: 'e1', member_id: 'm1', share_paise: 500 }],
    }])
    expect(csv).toContain('Filtered expenses only')
    expect(csv).toContain("2026-12-30,'=1+1,food,Amit,equal,5.00,5.00")
    expect(csv).not.toMatch(/Member Summary|Net balance|Settlements,|Status/)
  })

  it('exports expenses, duplicate member disambiguation, summary, and settlements', () => {
    const members = [
      { id: 'm1', display_name: 'Amit' },
      { id: 'm2', display_name: 'Amit' },
    ]
    const expenses = [
      {
        id: 'e1',
        paid_by: 'm1',
        amount_paise: 10000,
        title: 'Tea, Samosa',
        category: 'food',
        split_type: 'shares' as const,
        spent_on: '2026-12-30',
        deleted_at: null,
        splits: [
          { expense_id: 'e1', member_id: 'm1', share_paise: 6667 },
          { expense_id: 'e1', member_id: 'm2', share_paise: 3333 },
        ],
      },
      {
        id: 'e2',
        paid_by: 'm1',
        amount_paise: 5000,
        title: 'Deleted bill',
        category: 'general',
        split_type: 'equal' as const,
        spent_on: '2026-12-30',
        deleted_at: '2026-12-31T00:00:00Z',
        splits: [],
      },
    ]
    const settlements = [
      {
        from_member: 'm2',
        to_member: 'm1',
        amount_paise: 2000,
        status: 'confirmed' as const,
        created_at: '2026-12-31T05:00:00Z',
        confirmed_at: '2026-12-31T06:00:00Z',
      },
    ]

    const csv = buildGroupCsv('Room 204', members, expenses, settlements)
    expect(csv).toContain('Date,Title,Category,Paid by,Split type,Amount (INR),Amit share (INR),Amit (2) share (INR)')
    expect(csv).toContain('2026-12-30,"Tea, Samosa",food,Amit,shares,100.00,66.67,33.33')
    expect(csv).not.toContain('Deleted bill')
    expect(csv).toContain('Amit,100.00,66.67,0.00,20.00,13.33')
    expect(csv).toContain('Amit (2),0.00,33.33,20.00,0.00,-13.33')
    expect(csv).toContain('2026-12-31,Amit (2),Amit,20.00,confirmed')
  })
})
