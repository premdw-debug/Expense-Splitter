// The invite modal, and the group header (with its Invite button) shared by the group tabs.
import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Group, Member } from '../types/db'
import { Icon } from './Icons'
import { BackLink, ErrorBox, GroupNav, StaleBanner } from './Status'
import { Button, Modal, PageHeading, QrPanel, StatusBadge } from './Primitives'

// Native modal dialog, same pattern as ConfirmDialog
export function InviteDialog({ open, onClose, group, isCreator, busy, error, resetDone, onResetCode }: {
  open: boolean
  onClose: () => void
  group: Pick<Group, 'id' | 'name' | 'invite_code' | 'invite_expires_at'>
  isCreator: boolean
  busy?: boolean
  error?: Error | null
  resetDone?: boolean
  onResetCode: (expiresInDays: number | null) => void
}) {
  const [days, setDays] = useState('7')
  const [copied, setCopied] = useState<'yes' | 'manual' | null>(null)
  useEffect(() => {
    setCopied(null)
  }, [open, group.invite_code])

  const title = `Invite to ${group.name}`
  const link = `${window.location.origin}/join/${group.invite_code}`
  const waUrl = `https://wa.me/?text=${encodeURIComponent(`Join "${group.name}" on Expense Splitter!\nLink: ${link}\nCode: ${group.invite_code}`)}`
  const expires = group.invite_expires_at ? new Date(group.invite_expires_at) : null
  const expired = !!expires && expires.getTime() <= Date.now()

  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied('yes') }
    catch { setCopied('manual') }
  }

  return (
    <Modal open={open} onClose={onClose} title={title} description="Share the link or let someone scan this code to join your group.">
          {expired ? (
            <p role="status" className="rounded-control bg-(--warning-soft) p-3 text-sm text-(--warning)">This invite has expired.{!isCreator && ' Ask the group creator for a new one.'}</p>
          ) : (
            <>
              <div className="rounded-panel border border-(--line) bg-(--bg) p-3"><QrPanel value={link} caption="Scan to open the group invite" /></div>
              <div className="space-y-1 text-center">
                <p className="text-sm font-medium text-(--muted)">Invite code</p>
                <p className="select-all break-all font-mono text-2xl font-bold tracking-wider">{group.invite_code}</p>
                <p className="text-sm text-(--muted)">{expires ? `Works until ${expires.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Does not expire'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button tone="primary" onClick={copy}><Icon name="copy" />Copy link</Button>
                <a className="btn-alt flex w-auto! items-center gap-2 text-sm" href={waUrl} target="_blank" rel="noopener noreferrer"><Icon name="chat" />Share on WhatsApp</a>
              </div>
              {copied === 'yes' && <p role="status" className="text-sm text-(--positive)">Invite link copied.</p>}
              {copied === 'manual' && <label className="block text-sm">Copy this link manually<input readOnly className="input mt-2" value={link} onFocus={(e) => e.target.select()} /></label>}
            </>
          )}
          {isCreator && (
            <div className="space-y-3 border-t border-(--line) pt-4">
              <p className="font-semibold">Replace invite code</p>
              <p className="text-sm text-(--muted)">Generating a new code invalidates the previous link and QR code.</p>
              <label className="block text-sm font-medium">New code expires after
                <select className="input mt-1" value={days} onChange={(e) => setDays(e.target.value)}>
                  <option value="1">1 day</option><option value="7">7 days</option><option value="">Never</option>
                </select>
              </label>
              <Button disabled={busy}
                onClick={() => onResetCode(days ? Number(days) : null)}>
                {busy ? 'Generating…' : 'Generate new code'}
              </Button>
              {error && <ErrorBox error={error} />}
              {resetDone && <p role="status" className="text-sm text-(--positive)">New invite code ready.</p>}
            </div>
          )}
    </Modal>
  )
}

// Back link, stale warning, group name with Invite, and the tabs: identical on every group tab
export function GroupHeader({ groupId, group, members, userId, onRetry, invite, actions }: {
  groupId: string
  group: Group | null | undefined
  members: Member[]
  userId: string
  onRetry?: () => void // set when a background refetch failed
  invite?: [boolean, (open: boolean) => void]
  actions?: React.ReactNode
}) {
  const own = useState(false)
  const [open, setOpen] = invite ?? own
  const location = useLocation()
  const queryClient = useQueryClient()
  const reset = useMutation({
    mutationFn: async (days: number | null) => {
      const { error } = await supabase.rpc('reset_invite_code', { p_group_id: groupId, p_expires_in_days: days })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
  })
  const isCreator = group?.created_by === userId
  const pending = isCreator ? members.filter((m) => m.pending_user_id).length : 0

  return (
    <>
      <div className="lg:hidden"><BackLink to="/">All groups</BackLink></div>
      {group && (
        <PageHeading title={group.name} description={`${members.length} ${members.length === 1 ? 'member' : 'members'}`} actions={<>
          {actions}
          <Button aria-haspopup="dialog" onClick={() => { reset.reset(); setOpen(true) }}><Icon name="users" className="size-4" />Invite</Button>
          <details key={location.key} className="relative">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control border border-(--field-line) bg-(--surface) px-3 text-sm font-semibold hover:bg-(--hover) [&::-webkit-details-marker]:hidden"><Icon name="other" className="size-4" />More</summary>
            <div className="absolute right-0 z-10 mt-2 w-44 max-w-[80vw] rounded-control border border-(--line) bg-(--surface) p-1 shadow-dialog max-[390px]:static">
              <Link to={`/groups/${groupId}?tab=settings`} className="flex min-h-11 items-center gap-2 rounded-control px-2 text-sm hover:bg-(--hover)"><Icon name="gear" className="size-4" />Group settings</Link>
            </div>
          </details>
        </>} />
      )}
      {onRetry && <StaleBanner onRetry={onRetry} />}
      {group && <GroupNav id={groupId} pending={pending} />}
      {group && (
        <InviteDialog open={open} onClose={() => setOpen(false)} group={group} isCreator={isCreator}
          busy={reset.isPending} error={reset.error} resetDone={reset.isSuccess} onResetCode={(days) => reset.mutate(days)} />
      )}
    </>
  )
}
