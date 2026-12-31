// Validation and deep-link builder for UPI Virtual Payment Addresses (VPAs).
const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/

export function isValidUpiId(value: string): boolean {
  return UPI_ID_RE.test(value.trim())
}

/** Returns null for blank input, trimmed VPA if valid, or throws a readable error. */
export function parseOptionalUpiId(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (!isValidUpiId(trimmed)) throw new Error('Enter a valid UPI ID like name@bank')
  return trimmed
}

/** Builds a upi://pay deep link, or returns null if the VPA is invalid. */
export function buildUpiLink(
  vpa: string,
  payeeName: string,
  amountPaise: number,
  note: string,
): string | null {
  const clean = vpa.trim()
  if (!isValidUpiId(clean) || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) return null
  const pa = encodeURIComponent(clean).replace('%40', '@')
  const am = `${Math.trunc(amountPaise / 100)}.${String(amountPaise % 100).padStart(2, '0')}`
  const pn = encodeURIComponent(payeeName.trim().slice(0, 50))
  const tn = encodeURIComponent(note.trim().slice(0, 40))
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`
}
