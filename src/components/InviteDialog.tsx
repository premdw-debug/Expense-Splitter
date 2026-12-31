// The invite modal, and the group header (with its Invite button) shared by the group tabs.
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '../lib/supabase'
import type { Group, Member } from '../types/db'
import { Icon } from './Icons'
import { BackLink, GroupNav, StaleBanner } from './Status'
import { toast, Toaster } from './ui'

// Native modal dialog, same pattern as ConfirmDialog
export function InviteDialog({ open, onClose, group, isCreator, busy, onResetCode }: {
  open: boolean
  onClose: () => void
  group: Pick<Group, 'id' | 'name' | 'invite_code' | 'invite_expires_at'>
  isCreator: boolean
  busy?: boolean
  onResetCode: (expiresInDays: number | null) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [days, setDays] = useState('7')
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const title = `Invite to ${group.name}`
  const link = `${window.location.origin}/join/${group.invite_code}`
  const waUrl = `https://wa.me/?text=${encodeURIComponent(`Join "${group.name}" on Expense Splitter!\nLink: ${link}\nCode: ${group.invite_code}`)}`
  const expires = group.invite_expires_at ? new Date(group.invite_expires_at) : null
  const expired = !!expires && expires.getTime() <= Date.now()

  async function copy() {
    try { await navigator.clipboard.writeText(link); toast('Link copied') }
    catch { toast(`Copy this link: ${link}`) }
  }

  // Padding lives on the inner div, so only a click on the backdrop targets the dialog itself
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="card m-auto max-h-[90dvh] w-[min(92vw,24rem)] overflow-y-auto p-0! break-words text-(--text) backdrop:bg-black/60 [&:not([open])]:hidden">
      {open && (
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <h2 className="min-w-0 self-center text-lg font-bold">{title}</h2>
            <button type="button" aria-label="Close" onClick={onClose}
              className="flex size-[44px] shrink-0 items-center justify-center rounded-lg border border-(--line)">
              <Icon name="x" />
            </button>
          </div>
          {expired ? (
            <p className="text-(--muted)">This invite has expired.{!isCreator && ' Ask the group creator for a new one.'}</p>
          ) : (
            <>
              <div className="mx-auto w-fit max-w-full rounded-xl border border-(--line) bg-white p-3 text-center">
                <QRCodeSVG value={link} size={200} marginSize={4} className="mx-auto h-auto max-w-full" />
                <small className="mt-1 block max-w-[200px] text-slate-600">Scan to join {group.name}</small>
              </div>
              <div className="text-center">
                <p className="select-all break-all font-mono text-2xl font-bold tracking-wider">{group.invite_code}</p>
                <p className="text-sm text-(--muted)">{expires ? `Works until ${expires.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Does not expire'}</p>
              </div>
              <a className="btn flex items-center justify-center gap-2" href={waUrl} target="_blank" rel="noopener noreferrer"><Icon name="chat" />Share on WhatsApp</a>
              <button type="button" className="btn-alt flex items-center justify-center gap-2" onClick={copy}><Icon name="copy" />Copy link</button>
            </>
          )}
          {isCreator && (
            <div className="space-y-2 border-t border-(--line) pt-3">
              <label className="block">New code works for
                <select className="input mt-1" value={days} onChange={(e) => setDays(e.target.value)}>
                  <option value="1">1 day</option><option value="7">7 days</option><option value="">Always</option>
                </select>
              </label>
              <button type="button" className="btn-alt" disabled={busy}
                onClick={() => onResetCode(days ? Number(days) : null)}>
                Make new code
              </button>
            </div>
          )}
        </div>
      )}
      {/* a modal dialog covers the page's toasts, so show them inside it too */}
      {open && <Toaster />}
    </dialog>
  )
}

// Back link, stale warning, group name with Invite, and the tabs: identical on every group tab
export function GroupHeader({ groupId, group, members, userId, onRetry, invite }: {
  groupId: string
  group: Group | null | undefined
  members: Member[]
  userId: string
  onRetry?: () => void // set when a background refetch failed
  invite?: [boolean, (open: boolean) => void] // lets a page open this same dialog
}) {
  const own = useState(false)
  const [open, setOpen] = invite ?? own
  const queryClient = useQueryClient()
  const reset = useMutation({
    mutationFn: async (days: number | null) => {
      const { error } = await supabase.rpc('reset_invite_code', { p_group_id: groupId, p_expires_in_days: days })
      if (error) throw error
    },
    onError: (e) => toast(e.message, true),
    onSuccess: () => {
      toast('New invite code ready')
      return queryClient.invalidateQueries({ queryKey: ['group', groupId] })
    },
  })
  const isCreator = group?.created_by === userId
  const pending = isCreator ? members.filter((m) => m.pending_user_id).length : 0

  return (
    <>
      <BackLink to="/">All groups</BackLink>
      {onRetry && <StaleBanner onRetry={onRetry} />}
      {group && (
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-bold">{group.name}</h1>
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
            className="btn-alt flex w-auto! shrink-0 items-center gap-1.5 px-3! py-2! text-sm">
            <Icon name="users" className="size-4" />Invite
          </button>
        </div>
      )}
      <GroupNav id={groupId} pending={pending} />
      {group && (
        <InviteDialog open={open} onClose={() => setOpen(false)} group={group} isCreator={isCreator}
          busy={reset.isPending} onResetCode={(days) => reset.mutate(days)} />
      )}
    </>
  )
}
