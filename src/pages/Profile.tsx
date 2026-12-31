import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { parseOptionalUpiId } from '../lib/upi'
import type { Profile as ProfileRow } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { ErrorBox, Loading } from '../components/Status'

export default function Profile() {
  const user = useAuth().user!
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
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
        <label className="block">Name<input className="input" name="name" required defaultValue={profile.data.name} /></label>
        <label className="block">UPI ID (optional)<input className="input" name="upi" placeholder="name@bank" defaultValue={profile.data.upi_id ?? ''} /></label>
        <button className="btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</button>
      </form>
      {save.isSuccess && !formError && <p role="status">Profile saved.</p>}
      {(formError || save.error) && <ErrorBox error={(formError || save.error)!} />}
      <button className="btn-alt" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </>
  )
}
