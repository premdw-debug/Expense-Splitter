import { describe, expect, it, vi } from 'vitest'
import { createPaymentRecorder } from './paymentRequest'

describe('recording a payment', () => {
  it('blocks a rapid second submission before the first request finishes', async () => {
    const record = createPaymentRecorder(() => 'original-key')
    let finish!: () => void
    const send = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const initial = record('payer:recipient:30000', send)
    await expect(record('payer:recipient:30000', send)).resolves.toBe(false)
    expect(send).toHaveBeenCalledExactlyOnceWith('original-key')
    finish()
    await expect(initial).resolves.toBe(true)
  })

  it('reuses a failed payment’s key, but a later separate payment can use a new key', async () => {
    const key = vi.fn().mockReturnValueOnce('first').mockReturnValueOnce('second')
    const send = vi.fn().mockRejectedValueOnce(new Error('Connection interrupted')).mockResolvedValue(undefined)
    const record = createPaymentRecorder(key)
    await expect(record('payer:recipient:30000', send)).rejects.toThrow('Connection interrupted')
    await expect(record('payer:recipient:30000', send)).resolves.toBe(true)
    await expect(record('payer:recipient:30000', send)).resolves.toBe(true)
    expect(send.mock.calls).toEqual([['first'], ['first'], ['second']])
  })
})
