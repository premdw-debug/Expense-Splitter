// Invite preview. Uses only the safe RPC, so non-members see just names.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { InvitePreview } from '../types/db'
import { useAuth } from '../components/AuthProvider'
import { Avatar, BrandMark } from '../components/Icons'
import { ErrorBox, Loading } from '../components/Status'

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
  const newName = customName ?? (user?.user_metadata.full_name ?? '')
  const join = useMutation({
    mutationFn: async (choice: { p_claim_member_id?: string; p_display_name?: string }) => {
      const { data, error } = await supabase.rpc('request_join_group', { p_invite_code: inviteCode, ...choice })
      if (error) throw error
      return data as { group_id: string; status: 'joined' | 'pending_approval' | 'already_exists' }
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries() // group list and invite names changed
      if (result.status !== 'pending_approval') navigate(`/groups/${result.group_id}`)
    },
  })

  if (invite.isPending) return <Loading />
  if (invite.error) return <ErrorBox error={invite.error} onRetry={() => invite.refetch()} />
  if (!invite.data) return <p className="card">This invite link or code is not valid, or it has expired. Ask your friend for a new one.</p>

  const { name, unclaimed_members: names } = invite.data
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <BrandMark className="mx-auto size-12" />
      <h1 className="text-center text-2xl font-bold">Join {name}</h1>
      {join.data?.status === 'pending_approval' ? (
        <p role="status" className="card">Claim sent. The group creator needs to approve it.</p>
      ) : (
        <>
          {names.length > 0 && <h2 className="font-bold">Are you one of these?</h2>}
          {!user && names.length > 0 && (
            <Link className="inline-flex min-h-[44px] items-center font-semibold text-(--accent) underline"
              to={`/login?next=${encodeURIComponent(`/join/${inviteCode ?? ''}`)}`}>
              Sign in to claim your name
            </Link>
          )}
          {names.map((m) => (
            <button key={m.id} type="button" className="btn-alt flex items-center justify-center gap-2" disabled={!user || m.has_pending_claim || join.isPending}
              onClick={() => join.mutate({ p_claim_member_id: m.id })}>
              <Avatar name={m.display_name} size="sm" />{m.display_name}{m.has_pending_claim && ' (awaiting approval)'}
            </button>
          ))}
          {user ? (
            <form className="card space-y-2" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) join.mutate({ p_display_name: newName }) }}>
              <label className="block">Or join as someone new
                <input className="input mt-1" required value={newName} onChange={(e) => setCustomName(e.target.value)} placeholder="Your name" />
              </label>
              <button className="btn" disabled={join.isPending}>{join.isPending ? 'Joining…' : 'Join group'}</button>
            </form>
          ) : (
            <Link className="btn block text-center" to={`/login?next=${encodeURIComponent(`/join/${inviteCode ?? ''}`)}`}>
              Sign in to join
            </Link>
          )}
        </>
      )}
      {join.error && <ErrorBox error={join.error} />}
    </div>
  )
}
