// Invite preview. Uses only the safe RPC, so non-members see just names.
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { InvitePreview } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { Avatar, Icon } from '../components/Icons'
import { ErrorBox, Loading, Recovery } from '../components/Status'
import { ActionLink, Button, PageHeading, StatusBadge, panel, sectionTitle } from '../components/Primitives'

export default function Join() {
  const { inviteCode } = useParams()
  const { user } = useAuth()
  const invite = useQuery({
    queryKey: ['invite', inviteCode],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_group_by_invite_code', { p_invite_code: inviteCode })
      if (error) throw error
      return data as InvitePreview | null
    },
  })

  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [customName, setCustomName] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [statusError, setStatusError] = useState<Error | null>(null)
  const newName = customName ?? (user?.user_metadata.full_name ?? '')
  async function openIfMember(id: string) {
    setChecking(true)
    setStatusError(null)
    try {
      // RLS only returns the group for an accepted member; a pending claim grants no access.
      const { data, error } = await supabase.from('groups').select('id').eq('id', id).maybeSingle()
      if (error) setStatusError(error)
      else if (data) navigate(`/groups/${id}`)
    } catch { setStatusError(new Error('Could not check membership. Try again.')) }
    finally { setChecking(false) }
  }
  const join = useMutation({
    mutationFn: async (choice: { p_claim_member_id?: string; p_display_name?: string }) => {
      const { data, error } = await supabase.rpc('request_join_group', { p_invite_code: inviteCode, ...choice })
      if (error) throw error
      return data as { group_id: string; status: 'joined' | 'pending_approval' | 'already_exists' }
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries() // group list and invite names changed
      if (result.status === 'joined') navigate(`/groups/${result.group_id}`)
      else if (result.status === 'already_exists') await openIfMember(result.group_id)
    },
  })

  if (invite.isPending) return <Loading />
  if (invite.error) return <ErrorBox error={invite.error} onRetry={() => invite.refetch()} />
  if (!invite.data && !join.data) return <Recovery title="Invite unavailable" description="This invite is invalid or has expired. Ask a group member for a current invite." />

  const name = invite.data?.name
  const names = invite.data?.unclaimed_members ?? []
  const waiting = join.data?.status === 'pending_approval' || join.data?.status === 'already_exists'
  const signin = `/login?next=${encodeURIComponent(`/join/${inviteCode ?? ''}`)}`
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="grid size-11 place-items-center rounded-control bg-(--accent-soft) text-(--accent)"><Icon name="users" /></div>
      <PageHeading title={name ? `Join ${name}` : 'Group invitation'} description="Accept the invite to see the shared ledger and take part in expenses." />
      {waiting ? (
        <section className={`${panel} space-y-3 p-4 sm:p-6`}>
          <StatusBadge tone="warning">{checking ? 'Checking membership' : statusError ? 'Could not check membership' : 'Awaiting approval'}</StatusBadge>
          <p role="status" className="text-sm text-(--muted)">{checking ? 'Checking whether you can open the group…' : statusError ? 'Your access could not be verified.' : 'The group creator needs to approve your name claim before you can see the ledger.'}</p>
          {statusError && <ErrorBox error={statusError} />}
          <div className="flex flex-wrap gap-2"><Button onClick={() => { if (join.data) void openIfMember(join.data.group_id) }} disabled={checking}>Check access</Button><ActionLink to="/">Back to groups</ActionLink></div>
        </section>
      ) : (
        <>
          {names.length > 0 && <section className={`${panel} space-y-2 p-4 sm:p-6`}>
          <h2 className={sectionTitle}>Claim an existing name</h2>
          <p className="text-sm text-(--muted)">Choose your name if someone already added you. Claims need the group creator’s approval.</p>
          {names.map((m) => (
            <Button key={m.id} className="w-full flex-wrap justify-start!" aria-label={`Claim ${m.display_name}${m.has_pending_claim ? ', awaiting approval' : ''}`} disabled={!user || m.has_pending_claim || join.isPending}
              onClick={() => join.mutate({ p_claim_member_id: m.id })}>
              <Avatar name={m.display_name} size="sm" /><span className="min-w-0 text-left">{m.display_name}</span>{m.has_pending_claim && <StatusBadge tone="warning">Awaiting approval</StatusBadge>}
            </Button>
          ))}
          {!user && <ActionLink tone="ghost" className="px-0!" to={signin}>Sign in to claim your name</ActionLink>}
          {join.isPending && join.variables?.p_claim_member_id && <p role="status" className="text-sm text-(--muted)">Submitting claim…</p>}
          </section>}
          {user ? (
            <form className={`${panel} space-y-3 p-4 sm:p-6`} onSubmit={(e) => { e.preventDefault(); if (newName.trim()) join.mutate({ p_display_name: newName }) }}>
              <h2 className={sectionTitle}>Join as a new member</h2>
              <label className="block text-sm font-medium">Your name in this group
                <input className="input mt-2" required value={newName} onChange={(e) => setCustomName(e.target.value)} />
              </label>
              <Button type="submit" tone="primary" disabled={join.isPending || !newName.trim()}>{join.isPending && join.variables?.p_display_name ? 'Joining…' : 'Join group'}</Button>
            </form>
          ) : (
            <ActionLink tone="primary" to={signin}>Sign in to join</ActionLink>
          )}
        </>
      )}
      {join.error && <ErrorBox error={join.error} />}
    </div>
  )
}
