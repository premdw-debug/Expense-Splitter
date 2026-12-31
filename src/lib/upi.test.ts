import { describe, expect, it } from 'vitest'
import { buildUpiLink, isValidUpiId, parseOptionalUpiId } from './upi'

describe('upi', () => {
  it('validates common UPI IDs and rejects invalid ones', () => {
    for (const ok of ['rahul@okaxis', '9876543210@ybl', 'hostel.room_42@upi', 'a.b-c@oksbi'])
      expect(isValidUpiId(ok)).toBe(true)
    for (const bad of ['', 'rahul', 'rahul@', '@ybl', 'a@b', 'rahul name@ybl', 'rahul@123', 'a@b.c'])
      expect(isValidUpiId(bad)).toBe(false)
  })

  it('parses optional UPI IDs cleanly', () => {
    expect(parseOptionalUpiId('')).toBeNull()
    expect(parseOptionalUpiId('   ')).toBeNull()
    expect(parseOptionalUpiId('  rahul@okicici  ')).toBe('rahul@okicici')
    expect(() => parseOptionalUpiId('not-a-upi')).toThrow('valid UPI ID')
  })

  it('builds safe upi://pay links only for valid VPAs and positive amounts', () => {
    expect(buildUpiLink('rahul@okaxis', 'Rahul Kumar', 12345, 'Hostel Dinner')).toBe(
      'upi://pay?pa=rahul@okaxis&pn=Rahul%20Kumar&am=123.45&cu=INR&tn=Hostel%20Dinner',
    )
    expect(buildUpiLink('bad-vpa', 'Rahul', 100, 'Test')).toBeNull()
    expect(buildUpiLink('rahul@okaxis', 'Rahul', 0, 'Test')).toBeNull()
    expect(buildUpiLink('rahul@okaxis', 'Rahul', -50, 'Test')).toBeNull()
  })
})
