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
            title={theme === 'dark' ? 'Dark mode (click for light)' : 'Light mode (click for dark)'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex size-[44px] items-center justify-center rounded-lg border border-teal-900/20 text-teal-900 dark:border-slate-700 dark:text-slate-200">
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
              </svg>
            )}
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
