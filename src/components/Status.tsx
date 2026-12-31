// Loading, error and back-link pieces shared by the pages.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export const BackLink = ({ to, children }: { to: string; children: ReactNode }) =>
  <Link to={to} className="inline-flex min-h-[44px] items-center font-medium underline">{children}</Link>
export const Loading = () => <p role="status" className="py-6 text-center text-slate-600">Loading…</p>

export function ErrorBox({ error, onRetry }: { error: { message: string }; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
      <p>Something went wrong: {error.message}</p>
      {onRetry && <button onClick={onRetry} className="mt-1 min-h-[44px] font-semibold underline">Try again</button>}
    </div>
  )
}
