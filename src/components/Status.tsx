// Loading, error, back-link and group-tab pieces shared by the pages.
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from './Icons'

export const BackLink = ({ to, children }: { to: string; children: ReactNode }) =>
  <Link to={to} className="inline-flex min-h-[44px] items-center gap-1 font-medium text-(--accent) underline"><Icon name="left" className="size-4" />{children}</Link>

export const Loading = () => (
  <div role="status" className="space-y-3 py-2">
    <span className="sr-only">Loading…</span>
    {[10, 24, 20, 20].map((h, i) => (
      <div key={i} aria-hidden="true" className="animate-pulse rounded-xl bg-(--line) motion-reduce:animate-none" style={{ height: h * 4 }} />
    ))}
  </div>
)

export function ErrorBox({ error, onRetry }: { error: { message: string }; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-800 dark:bg-red-950/60 dark:text-red-200">
      <p>Something went wrong: {error.message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="mt-1 min-h-[44px] min-w-[44px] font-semibold underline">Try again</button>}
    </div>
  )
}

export function StaleBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status" className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/50 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/50 dark:text-amber-200">
      <span>Couldn’t refresh latest data. Showing last loaded version.</span>
      <button type="button" onClick={onRetry} className="min-h-[44px] min-w-[44px] shrink-0 font-semibold underline">Retry</button>
    </div>
  )
}

export function GroupNav({ id, pending = 0 }: { id: string; pending?: number }) {
  const { pathname, search } = useLocation()
  const base = `/groups/${id}`
  const params = new URLSearchParams(search)
  const rawTab = params.get('tab')
  const activeKey =
    pathname === `${base}/settle` ? 'settle'
      : pathname === `${base}/activity` ? 'history'
        : pathname === base && rawTab === 'members' ? 'members'
          : pathname === base && rawTab === 'settings' ? 'settings'
            : 'expenses'

  const tabs: [string, string, string, string][] = [
    ['expenses', 'Expenses', base, 'receipt'],
    ['members', 'Members', `${base}?tab=members`, 'users'],
    ['settle', 'Settle up', `${base}/settle`, 'swap'],
    ['history', 'History', `${base}/activity`, 'clock'],
    ['settings', 'Settings', `${base}?tab=settings`, 'gear'],
  ]

  return (
    <nav aria-label="Group" className="flex gap-1 overflow-x-auto border-b border-(--line) p-1 pb-2">
      {tabs.map(([key, label, to, icon]) => (
        <Link key={key} to={to} className="nav relative flex-1 flex-col gap-0.5! px-1! py-1 text-xs" aria-current={activeKey === key ? 'page' : undefined}>
          <Icon name={icon} />{label}
          {key === 'members' && pending > 0 && (
            <span className="absolute top-0 right-1 min-w-4 rounded-full bg-amber-800 px-1 text-center text-[11px] leading-4 text-white">
              {pending}<span className="sr-only"> pending claims</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  )
}
