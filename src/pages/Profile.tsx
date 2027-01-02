import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { parseOptionalUpiId } from '../lib/upi'
import type { useTheme } from '../lib/theme'
import type { Profile as ProfileRow } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { Avatar, Icon } from '../components/Icons'
import { ErrorBox, Loading } from '../components/Status'
import { toast } from '../components/ui'
import { Button, PageHeading, StatusBadge, panel, sectionTitle } from '../components/Primitives'

export default function Profile() {
  const user = useAuth().user!
  const { theme, toggle } = useOutletContext<ReturnType<typeof useTheme>>()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<{ field: 'name' | 'upi'; message: string } | null>(null)
  const key = ['profile', user.id]
  const profile = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      if (error) throw error
      return data as ProfileRow
    },
  })

  const save = useMutation({
    mutationFn: async (changes: { name: string; upi_id: string | null }) => {
      // .single() turns "no row updated" into a visible error
      const { error } = await supabase.from('profiles').update(changes).eq('id', user.id).select().single()
      if (error) throw error
    },
    onSuccess: () => {
      toast('Profile saved')
      return Promise.all([queryClient.invalidateQueries({ queryKey: key }), queryClient.invalidateQueries({ queryKey: ['upi'] })])
    },
  })
  const signOut = useMutation({ mutationFn: async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  } })

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const name = String(form.get('name')).trim()
    if (!name) {
      setFormError({ field: 'name', message: 'Enter your name.' })
      return
    }
    try {
      const upi_id = parseOptionalUpiId(String(form.get('upi')))
      setFormError(null)
      save.mutate({ name, upi_id })
    } catch (err) {
      setFormError({ field: 'upi', message: (err as Error).message })
    }
  }

  if (profile.isPending) return <Loading />
  if (profile.error) return <ErrorBox error={profile.error} onRetry={() => profile.refetch()} />

  return (
    <>
      <PageHeading title="Profile" description="Manage your display name, receiving details, and appearance." />
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {/* remount when saved values change, so the inputs never show stale data */}
      <form key={JSON.stringify([profile.data.name, profile.data.upi_id])} onSubmit={submit} onChange={() => setFormError(null)} className={`${panel} space-y-5 p-4 sm:p-6`}>
        <section className="space-y-3" aria-labelledby="personal-details">
          <h2 id="personal-details" className={sectionTitle}>Personal details</h2>
          <div className="flex items-center gap-3"><Avatar name={profile.data.name} /><span className="min-w-0 font-semibold">{profile.data.name || 'Your profile'}</span></div>
          <label className="block text-sm font-medium">Display name
            <input className="input mt-2" name="name" required defaultValue={profile.data.name} aria-invalid={formError?.field === 'name'} aria-describedby={formError?.field === 'name' ? 'name-error' : undefined} />
          </label>
          {formError?.field === 'name' && <p id="name-error" role="alert" className="text-sm text-(--negative)">{formError.message}</p>}
        </section>
        <section className="space-y-3 border-t border-(--line) pt-4" aria-labelledby="receiving-payments">
          <div className="flex flex-wrap items-center gap-2"><h2 id="receiving-payments" className={sectionTitle}>Receiving payments</h2><StatusBadge tone={profile.data.upi_id ? 'positive' : 'neutral'}>{profile.data.upi_id ? 'UPI ID saved' : 'Optional'}</StatusBadge></div>
          <label className="block text-sm font-medium">UPI ID
            <input className="input mt-2" name="upi" placeholder="name@bank" autoCapitalize="none" spellCheck={false} defaultValue={profile.data.upi_id ?? ''} aria-invalid={formError?.field === 'upi'} aria-describedby={formError?.field === 'upi' ? 'upi-hint upi-error' : 'upi-hint'} />
          </label>
          <p id="upi-hint" className="text-sm text-(--muted)">People in your groups can use this ID to pay you. Leave it blank to remove it.</p>
          {formError?.field === 'upi' && <p id="upi-error" role="alert" className="text-sm text-(--negative)">{formError.message}</p>}
        </section>
        {save.error && <ErrorBox error={save.error} />}
        <Button type="submit" tone="primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</Button>
      </form>
      <div className="space-y-4">
      <section className={`${panel} space-y-3 p-4 sm:p-5`}>
        <h2 className={sectionTitle}>Appearance</h2>
        <p className="text-sm text-(--muted)">This device is using {theme} mode.</p>
        <Button onClick={toggle}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          Switch to {theme === 'dark' ? 'light' : 'dark'} mode
        </Button>
      </section>
      <section className={`${panel} space-y-3 p-4 sm:p-5`}>
        <h2 className={sectionTitle}>Account session</h2>
        <p className="text-sm text-(--muted)">Sign out of Expense Splitter on this device.</p>
        {signOut.error && <ErrorBox error={signOut.error} />}
        <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>{signOut.isPending ? 'Signing out…' : 'Sign out'}</Button>
      </section>
      </div>
      </div>
    </>
  )
}
