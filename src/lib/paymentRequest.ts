// Retain a payment's request key on failure, and block overlapping submissions
// before React has had a chance to render disabled controls.
export function createPaymentRecorder(makeKey: () => string) {
  const retryKeys = new Map<string, string>()
  let pending = false
  return async (paymentId: string, send: (key: string) => Promise<unknown>): Promise<boolean> => {
    if (pending) return false
    const key = retryKeys.get(paymentId) ?? makeKey()
    retryKeys.set(paymentId, key)
    pending = true
    try {
      await send(key)
      retryKeys.delete(paymentId)
      return true
    } finally {
      pending = false
    }
  }
}
