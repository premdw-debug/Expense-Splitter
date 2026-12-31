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

export default function Profile() {
  const user = useAuth().user!
  const { theme, toggle } = useOutletContext<ReturnType<typeof useTheme>>()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<{ message: string } | null>(null)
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
    onError: (e) => toast(e.message, true),
    onSuccess: () => { toast('Profile saved'); return queryClient.invalidateQueries({ queryKey: key }) },
  })

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    try {
      const name = String(form.get('name')).trim()
      if (!name) throw new Error('Enter your name')
      const upi_id = parseOptionalUpiId(String(form.get('upi')))
      setFormError(null)
      save.mutate({ name, upi_id })
    } catch (err) {
      setFormError({ message: (err as Error).message })
    }
  }

  if (profile.isPending) return <Loading />
  if (profile.error) return <ErrorBox error={profile.error} onRetry={() => profile.refetch()} />

  return (
    <>
      <h1 className="text-2xl font-bold">Profile</h1>
      {/* remount when saved values change, so the inputs never show stale data */}
      <form key={JSON.stringify([profile.data.name, profile.data.upi_id])} onSubmit={submit} className="space-y-3">
        <fieldset className="card">
          <legend className="font-bold">Personal details</legend>
          <div className="my-2 flex items-center gap-3"><Avatar name={profile.data.name} /><span className="min-w-0 font-semibold">{profile.data.name}</span></div>
          <label className="block">Name
            <input className="input mt-1" name="name" required defaultValue={profile.data.name} />
          </label>
        </fieldset>
        <fieldset className="card">
          <legend className="font-bold">Receiving payments</legend>
          <label className="block">UPI ID (optional)
            <input className="input mt-1" name="upi" placeholder="name@bank" defaultValue={profile.data.upi_id ?? ''} />
          </label>
          <small className="mt-1 block text-(--muted)">Group members use this to pay you.</small>
        </fieldset>
        <button className="btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</button>
      </form>
      {(formError || save.error) && <ErrorBox error={(formError || save.error)!} />}
      <section className="card space-y-2">
        <h2 className="font-bold">Theme</h2>
        <button type="button" className="btn-alt flex items-center justify-center gap-2" onClick={toggle}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          Switch to {theme === 'dark' ? 'light' : 'dark'} mode
        </button>
      </section>
      <section className="card space-y-2">
        <h2 className="font-bold">Account session</h2>
        <button type="button" className="btn-alt" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </section>
    </>
  )
}
