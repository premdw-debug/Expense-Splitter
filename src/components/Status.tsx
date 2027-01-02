// Loading, error, back-link and group-tab pieces shared by the pages.
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from './Icons'
import { ActionLink, Button, EmptyState, StatusBadge, panel } from './Primitives'

export const BackLink = ({ to, children }: { to: string; children: ReactNode }) =>
  <ActionLink to={to} tone="ghost" className="px-2!"><Icon name="left" className="size-4" />{children}</ActionLink>

export const Loading = () => (
  <div role="status" className={`${panel} space-y-3 p-4`}>
    <span className="text-sm font-medium text-(--muted)">Loading…</span>
    {[10, 24, 20, 20].map((h, i) => (
      <div key={i} aria-hidden="true" className="animate-pulse rounded-xl bg-(--line) motion-reduce:animate-none" style={{ height: h * 4 }} />
    ))}
  </div>
)

export function ErrorBox({ error, onRetry }: { error: { message: string }; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-(--negative-soft) p-3 text-sm text-(--negative)">
      <p className="min-w-0 [overflow-wrap:anywhere]"><strong className="block">Something went wrong</strong>{error.message}</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  )
}

export function StaleBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-(--warning-soft) px-3 py-2 text-sm text-(--warning)">
      <span>Couldn’t refresh latest data. Showing last loaded version.</span>
      <Button onClick={onRetry}>Retry</Button>
    </div>
  )
}

export function Recovery({ title = 'Page not found', description = 'This page may have moved or the link may no longer be valid.', to = '/', action = 'Back to groups' }: {
  title?: string; description?: string; to?: string; action?: string
}) {
  return <div role="region" aria-label={title}><EmptyState icon="search" title={title} description={description} action={<ActionLink to={to}>{action}</ActionLink>} /></div>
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
            : pathname.startsWith(`${base}/balance/`) ? 'members' : 'expenses'

  const tabs: [string, string, string, string][] = [
    ['expenses', 'Expenses', base, 'receipt'],
    ['members', 'Members', `${base}?tab=members`, 'users'],
    ['settle', 'Settle up', `${base}/settle`, 'swap'],
    ['history', 'Activity', `${base}/activity`, 'clock'],
  ]

  return (
    <nav aria-label="Group" className="grid grid-cols-2 gap-1 rounded-panel border border-(--line) bg-(--surface) p-1 sm:flex">
      {tabs.map(([key, label, to, icon]) => (
        <Link key={key} to={to} className="nav gap-1.5! px-2! text-sm hover:bg-(--hover)" aria-current={activeKey === key ? (pathname === base || pathname === to ? 'page' : 'location') : undefined}>
          <Icon name={icon} className="size-4" />{label}
          {key === 'members' && pending > 0 && (
            <StatusBadge tone="warning">{pending}<span className="sr-only"> pending claims</span></StatusBadge>
          )}
        </Link>
      ))}
    </nav>
  )
}
