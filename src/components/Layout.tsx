// Page frame, plus the guard for signed-in-only routes.
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { Loading } from './Status'

export function Layout() {
  const { user } = useAuth()
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-8">
      <header className="flex items-center justify-between py-4">
        <Link to="/" className="flex min-h-[44px] items-center text-lg font-bold text-teal-900">Expense Splitter</Link>
        {user && <Link to="/profile" className="flex min-h-[44px] items-center font-medium underline">Profile</Link>}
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
