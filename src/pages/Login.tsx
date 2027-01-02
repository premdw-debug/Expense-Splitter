import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { safeNext } from '../lib/redirect'
import { useAuth } from '../components/AuthProvider'
import { BrandMark, Icon } from '../components/Icons'
import { ErrorBox, Loading } from '../components/Status'
import { Button, panel } from '../components/Primitives'

export default function Login() {
  const { user, loading } = useAuth()
  const next = safeNext(useSearchParams()[0].get('next'))
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState<'google' | 'email' | null>(null)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<{ message: string } | null>(null)

  if (loading) return <Loading />
  if (user) return <Navigate to={next} replace />

  const redirectTo = window.location.origin + next

  async function google() {
    setBusy('google')
    setError(null)
    try {
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
      if (error) setError(error)
    } catch { setError({ message: 'Could not start Google sign-in. Try again.' }) }
    finally { setBusy(null) }
  }

  async function magicLink(e: FormEvent) {
    e.preventDefault()
    setBusy('email')
    setError(null)
    setSent(false)
    try {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })
      setError(error)
      setSent(!error)
    } catch { setError({ message: 'Could not send the sign-in link. Try again.' }) }
    finally { setBusy(null) }
  }

  return (
    <div className="mx-auto grid max-w-5xl items-center gap-6 md:grid-cols-2 md:gap-8">
      <section aria-label="About Expense Splitter" className="relative isolate min-w-0 space-y-4 overflow-hidden rounded-panel border border-(--line) bg-(--accent-soft) p-5 sm:p-8 md:p-10 dark:bg-(image:--feature) dark:shadow-panel dark:md:pb-32">
        <BrandMark className="size-10" />
        <p className="max-w-[17ch] text-page font-semibold tracking-[-0.045em] text-balance">Shared expenses made simple</p>
        <p className="max-w-sm text-sm leading-relaxed text-(--muted) sm:text-base">Keep one record of what everyone paid, how it was split, and what still needs settling.</p>
        <ul className="hidden space-y-3 border-t border-(--line) pt-4 text-sm font-medium md:block">
          {[['users', 'Track expenses by group'], ['wallet', 'See exactly who owes what'], ['check', 'Record payments and confirm receipt']].map(([icon, label]) => <li key={label} className="flex items-center gap-3"><Icon name={icon} className="size-4 text-(--accent)" />{label}</li>)}
        </ul>
        <svg viewBox="0 0 360 108" fill="none" aria-hidden="true" className="pointer-events-none absolute right-0 bottom-0 -z-10 hidden w-[min(100%,23rem)] dark:md:block">
          <path d="M0 84.5H360M0 48.5H360M70.5 0V108M154.5 0V108M238.5 0V108M322.5 0V108" stroke="var(--line)" strokeDasharray="3 5" />
          <path d="M0 67h58c36 0 58-20 80-20h36c33 0 51 22 72 22h17c27 0 39-24 60-24h37" stroke="var(--field-line)" strokeWidth="1.5" />
          <path d="M0 86h62c38 0 51-19 75-19h36c33 0 54-28 74-28h20c29 0 37-19 57-19h36" stroke="var(--accent)" strokeWidth="2" />
          <circle cx="137" cy="67" r="4.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
          <circle cx="247" cy="39" r="4.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
          <circle cx="324" cy="20" r="4.5" fill="var(--accent)" />
        </svg>
      </section>
      <div className={`${panel} min-w-0 space-y-4 p-5 sm:p-8`}>
      <div><h1 className="text-2xl font-semibold tracking-tight">Sign in</h1><p className="mt-1 text-sm text-(--muted)">Use Google or get a passwordless link by email.</p></div>
      <Button className="w-full" disabled={busy !== null} onClick={google}>{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</Button>
      <div className="flex items-center gap-3 text-sm text-(--muted)"><span className="h-px flex-1 bg-(--line)" />or use your email<span className="h-px flex-1 bg-(--line)" /></div>
      <form onSubmit={magicLink} className="space-y-3">
        <label className="block text-sm font-medium">Email
          <input className="input mt-2" type="email" required autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => { setEmail(e.target.value); setSent(false) }} />
        </label>
        <Button tone="primary" type="submit" className="w-full" disabled={busy !== null}>{busy === 'email' ? 'Sending…' : 'Email me a sign-in link'}</Button>
      </form>
      {sent && <p role="status" className="rounded-control bg-(--accent-soft) p-3 text-sm text-(--positive)"><strong className="block">Check your email</strong>Use the sign-in link sent to {email}.</p>}
      {error && <ErrorBox error={error} />}
      </div>
    </div>
  )
}
