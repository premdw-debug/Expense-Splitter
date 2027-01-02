// Page frame, plus the guard for signed-in-only routes.
import { useState, useSyncExternalStore } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useMatch, useOutletContext } from 'react-router-dom'
import { useTheme } from '../lib/theme'
import { useGroups } from '../lib/useGroups'
import { useAuth } from './AuthProvider'
import { BrandMark, Icon } from './Icons'
import { ErrorBox, Loading } from './Status'
import { Toaster } from './ui'
import { Button, Modal } from './Primitives'

type ThemeState = ReturnType<typeof useTheme>
const navItem = 'flex min-h-11 min-w-11 items-center gap-3 rounded-control px-3 text-sm font-medium text-(--muted) hover:bg-(--hover) hover:text-(--text)'
const selected = 'bg-(--accent-soft) text-(--accent)! hover:bg-(--accent-soft)! dark:shadow-[inset_2px_0_0_var(--accent)]'
function subscribeNetwork(notify: () => void) {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => { window.removeEventListener('online', notify); window.removeEventListener('offline', notify) }
}
function OfflineNotice() {
  const online = useSyncExternalStore(subscribeNetwork, () => navigator.onLine, () => true)
  return online ? null : <p role="status" className="rounded-control bg-(--warning-soft) p-3 text-sm text-(--warning)"><strong>You’re offline.</strong> Reconnect before making changes. Saved data may be out of date.</p>
}

function Brand() {
  return (
    <Link to="/" className="inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-control text-sm font-bold tracking-tight">
      <BrandMark className="size-8" /><span>Expense Splitter</span>
    </Link>
  )
}

function Appearance({ theme, toggle, expanded = false }: ThemeState & { expanded?: boolean }) {
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <Button tone="ghost" aria-label={label} title={label} onClick={toggle}
      className={expanded ? 'w-full justify-start! gap-3! px-3!' : 'shrink-0 px-0!'}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      {expanded && <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>}
    </Button>
  )
}

function WorkspaceFrame({ userId, themeState }: { userId: string; themeState: ThemeState }) {
  const { pathname } = useLocation()
  const groupId = useMatch('/groups/:groupId/*')?.params.groupId
  const groups = useGroups(userId)
  const activeGroup = groups.data?.find((group) => group.id === groupId)
  const [switching, setSwitching] = useState(false)
  const isDashboard = pathname === '/'
  const isProfile = pathname === '/profile'
  const groupLinks = (close?: () => void) => (
    groups.data?.length ? (
      <ul className="space-y-1">
        {groups.data.map((group) => (
          <li key={group.id}>
            <Link to={`/groups/${group.id}`} onClick={close}
              aria-current={groupId === group.id ? 'location' : undefined}
              className={`${navItem} ${groupId === group.id ? selected : ''}`}>
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-(--hover) text-xs font-bold text-(--text)" aria-hidden="true">{Array.from(group.name.trim())[0]?.toUpperCase() || 'G'}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{group.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    ) : groups.isPending ? <p role="status" className="px-3 py-2 text-sm text-(--muted)">Loading groups…</p>
      : groups.error ? <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />
      : <p className="px-3 py-2 text-sm text-(--muted)">No groups yet.</p>
  )

  return (
    <div className="min-h-dvh lg:pl-64">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-(--surface) focus:p-3">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-(--line) bg-(--surface) lg:flex dark:bg-(--shell)">
        <div className="px-5 pt-5 pb-6"><Brand /></div>
        <nav aria-label="Workspace" className="flex min-h-0 flex-1 flex-col px-3">
          <Link to="/" aria-current={isDashboard ? 'page' : undefined} className={`${navItem} ${isDashboard || groupId ? selected : ''} ${groupId ? 'dark:bg-transparent dark:text-(--muted)! dark:shadow-none dark:hover:bg-(--hover)!' : ''}`}><Icon name="users" />Groups</Link>
          <div className="mt-6 min-h-0 flex-1 overflow-y-auto pb-3">
            <p className="mb-2 px-3 text-sm font-semibold text-(--muted)">Your groups</p>
            {groupLinks()}
          </div>
          <div className="space-y-1 border-t border-(--line) pt-3 pb-4">
            <NavLink to="/profile" className={({ isActive }) => `${navItem} ${isActive ? selected : ''}`}><Icon name="user" />Profile</NavLink>
            <Appearance {...themeState} expanded />
          </div>
        </nav>
      </aside>
      <header className="border-b border-(--line) bg-(--surface) dark:bg-(--shell)">
        <div className="mx-auto flex min-h-16 max-w-[85rem] items-center justify-between gap-1 px-3 sm:gap-4 sm:px-6 lg:hidden">
          <Brand />
          <nav aria-label="Workspace" className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            <Button tone="ghost" aria-label="Switch group" title="Switch group" aria-haspopup="dialog" className="px-0! sm:px-3!" onClick={() => setSwitching(true)}>
              <Icon name="users" /><span className="hidden sm:inline">Groups</span>
            </Button>
            <NavLink to="/profile" aria-label="Profile" title="Profile" className={({ isActive }) => `${navItem} justify-center px-0! sm:px-3! ${isActive ? selected : ''}`}>
              <Icon name="user" /><span className="hidden sm:inline">Profile</span>
            </NavLink>
            <Appearance {...themeState} />
          </nav>
        </div>
        <nav aria-label="Breadcrumb" className="mx-auto hidden min-h-16 max-w-[85rem] min-w-0 items-center gap-2 px-8 text-sm lg:flex xl:px-10">
          <span className="text-(--muted)">Workspace</span><Icon name="right" className="size-4 text-(--muted)" />
          {isProfile ? <span aria-current="page" className="font-semibold">Profile</span>
            : isDashboard ? <span aria-current="page" className="font-semibold">Groups</span>
            : <Link to="/" className="inline-flex min-h-11 items-center rounded-control text-(--muted) hover:underline">Groups</Link>}
          {groupId && <><Icon name="right" className="size-4 text-(--muted)" /><span className="min-w-0 py-2 font-semibold [overflow-wrap:anywhere]">{activeGroup?.name ?? 'Group'}</span></>}
        </nav>
      </header>
      <main id="main-content" tabIndex={-1} className={`mx-auto min-w-0 space-y-5 px-4 pt-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8 xl:px-10 [overflow-wrap:anywhere] ${isDashboard || groupId ? 'max-w-[85rem]' : 'max-w-5xl'}`}>
        <OfflineNotice />
        <Outlet context={themeState} />
      </main>
      <Modal open={switching} title="Switch group" onClose={() => setSwitching(false)}>
        <Link to="/" onClick={() => setSwitching(false)} className={navItem}><Icon name="users" />All groups</Link>
        {groupLinks(() => setSwitching(false))}
      </Modal>
    </div>
  )
}

export function Layout() {
  const { user } = useAuth()
  const themeState = useTheme()
  const { pathname } = useLocation()
  const publicPage = pathname.toLowerCase() === '/login' || pathname.toLowerCase().startsWith('/join/')
  return (
    <>
      {user && !publicPage ? <WorkspaceFrame userId={user.id} themeState={themeState} /> : (
        <div className="min-h-dvh">
          <header className="border-b border-(--line) bg-(--surface) dark:bg-(--shell)">
            <div className="mx-auto flex min-h-16 max-w-[85rem] items-center justify-between gap-3 px-4 sm:px-8">
              <Brand /><Appearance {...themeState} />
            </div>
          </header>
          <main className="mx-auto max-w-5xl space-y-4 px-4 pt-8 pb-12 sm:px-8 sm:pt-14 [overflow-wrap:anywhere]"><OfflineNotice /><Outlet context={themeState} /></main>
        </div>
      )}
      <Toaster />
    </>
  )
}

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const { pathname, search } = useLocation()
  const context = useOutletContext()
  if (loading) return <Loading />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />
  return <Outlet context={context} />
}
