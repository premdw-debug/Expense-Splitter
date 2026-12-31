// Page frame, plus the guard for signed-in-only routes.
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { useTheme } from '../lib/theme'
import { useAuth } from './AuthProvider'
import { BrandMark, Icon } from './Icons'
import { Loading } from './Status'
import { Toaster } from './ui'

export function Layout() {
  const { user } = useAuth()
  const themeState = useTheme()
  const { theme, toggle } = themeState
  return (
    <div className="min-h-dvh md:pl-56">
      <header className="flex items-center justify-between gap-2 border-b border-(--line) bg-(--surface) px-4 py-2 md:fixed md:inset-y-0 md:left-0 md:w-56 md:flex-col md:items-stretch md:justify-start md:border-r md:border-b-0 md:py-5">
        <Link to="/" className="flex min-h-[44px] items-center gap-2 text-lg font-bold text-(--accent)"><BrandMark />Expense Splitter</Link>
        <div className="flex items-center gap-3 md:flex-1 md:flex-col md:items-stretch">
          {user && (
            <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-2 gap-2 border-t border-(--line) bg-(--surface) p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] md:static md:grid-cols-1 md:border-0 md:p-0">
              <NavLink to="/" end className="nav"><Icon name="users" />Groups</NavLink>
              <NavLink to="/profile" className="nav"><Icon name="user" />Profile</NavLink>
            </nav>
          )}
          <button type="button" onClick={toggle}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex size-[44px] items-center justify-center rounded-lg border border-(--line) text-(--text) md:mt-auto">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 break-words px-4 pt-5 pb-24 md:px-8 md:pb-10">
        <Outlet context={themeState} />
      </main>
      <Toaster />
    </div>
  )
}

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const { pathname } = useLocation()
  const context = useOutletContext()
  if (loading) return <Loading />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />
  return <Outlet context={context} />
}
