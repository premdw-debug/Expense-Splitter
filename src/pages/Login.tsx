import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { safeNext } from '../lib/redirect'
import { useAuth } from '../components/AuthProvider'
import { ErrorBox, Loading } from '../components/Status'

export default function Login() {
  const { user, loading } = useAuth()
  const next = safeNext(useSearchParams()[0].get('next'))
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<{ message: string } | null>(null)

  if (loading) return <Loading />
  if (user) return <Navigate to={next} replace />

  const redirectTo = window.location.origin + next

  async function google() {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
    setError(error)
  }

  async function magicLink(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })
    setBusy(false)
    setError(error)
    setSent(!error)
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Sign in</h1>
      <button className="btn" onClick={google}>Continue with Google</button>
      <form onSubmit={magicLink} className="space-y-2">
        <input className="input" type="email" required aria-label="Email" placeholder="you@example.com"
          value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-alt" disabled={busy}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
      </form>
      {sent && <p role="status">Check your email for the sign-in link.</p>}
      {error && <ErrorBox error={error} />}
    </>
  )
}
