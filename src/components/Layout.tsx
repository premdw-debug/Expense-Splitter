// Page frame, plus the guard for signed-in-only routes.
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useTheme } from '../lib/theme'
import { useAuth } from './AuthProvider'
import { Loading } from './Status'

export function Layout() {
  const { user } = useAuth()
  const { theme, toggle } = useTheme()
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-8">
      <header className="flex items-center justify-between gap-2 py-4">
        <Link to="/" className="flex min-h-[44px] items-center text-lg font-bold text-teal-900 dark:text-teal-300">Expense Splitter</Link>
        <div className="flex items-center gap-3">
          <button type="button" onClick={toggle} aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex min-h-[44px] items-center rounded-lg border border-teal-900/20 px-3 text-sm font-medium text-teal-900 dark:border-slate-700 dark:text-slate-200">
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          {user && <Link to="/profile" className="flex min-h-[44px] items-center font-medium underline">Profile</Link>}
        </div>
      </header>
      <main className="space-y-4 break-words"><Outlet /></main>
    </div>
  )
}

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const { pathname } = useLocation()
  if (loading) return <Loading />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />
  return <Outlet />
}
