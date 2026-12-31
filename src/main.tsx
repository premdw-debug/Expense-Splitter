// Entry point: wires up data caching, routing and auth, then lists the routes.
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './components/AuthProvider'
import { Layout, ProtectedRoute } from './components/Layout'
import Login from './pages/Login'
import Home from './pages/Home'
import Group from './pages/Group'
import Expense from './pages/Expense'
import SettleUp from './pages/SettleUp'
import Join from './pages/Join'
import Profile from './pages/Profile'
import Breakdown from './pages/Breakdown'
import Activity from './pages/Activity'
import './index.css'

// 'always': fail right away when offline. The default would pause writes and replay them later.
const queryClient = new QueryClient({
  defaultOptions: { queries: { networkMode: 'always' }, mutations: { networkMode: 'always' } },
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker not registered', e))
  })
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/login" element={<Login />} />
            {/* Public: people need to see the invite before signing in */}
            <Route path="/join/:inviteCode" element={<Join />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<Home />} />
              <Route path="/groups/:groupId" element={<Group />} />
              <Route path="/groups/:groupId/expenses/new" element={<Expense />} />
              <Route path="/groups/:groupId/expenses/:expenseId" element={<Expense />} />
              <Route path="/groups/:groupId/settle" element={<SettleUp />} />
              <Route path="/groups/:groupId/balance/:memberId" element={<Breakdown />} />
              <Route path="/groups/:groupId/activity" element={<Activity />} />
              <Route path="/profile" element={<Profile />} />
            </Route>
            <Route path="*" element={<p>Page not found. <Link to="/" className="underline">Go home</Link></p>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </QueryClientProvider>,
)
