// Toasts and the confirm dialog shared by the pages.
import { useSyncExternalStore, type ReactNode } from 'react'
import { Button, Modal, panel } from './Primitives'
import { Icon } from './Icons'
import { formatPaise } from '../lib/money'

type Toast = { id: number; text: string; bad: boolean }
const emptyToasts: Toast[] = []
let list: Toast[] = emptyToasts
let next = 0
const subs = new Set<() => void>()
const emit = (l: Toast[]) => { list = l; subs.forEach((f) => f()) }

export function toast(text: string, bad = false) {
  const id = ++next
  emit([...list, { id, text, bad }])
  setTimeout(() => emit(list.filter((t) => t.id !== id)), bad || text.length > 60 ? 7000 : 3500)
}

export function Toaster() {
  const items = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => list, () => emptyToasts)
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 space-y-2 sm:left-auto sm:w-88">
      {items.map((t) => (
        <p key={t.id} className={`${panel} flex items-start gap-3 p-3 text-sm shadow-dialog [overflow-wrap:anywhere] ${t.bad ? 'text-(--negative)' : 'text-(--text)'}`}>
          <Icon name={t.bad ? 'other' : 'check'} className={`size-5 ${t.bad ? '' : 'text-(--accent)'}`} />{t.text}
        </p>
      ))}
    </div>
  )
}

// Native modal dialog: browser traps focus, closes on Escape, and restores focus.
export function ConfirmDialog({ open, title, action, disabled, tone = 'danger', onConfirm, onClose, children }: {
  open: boolean; title: string; action: string; disabled?: boolean; tone?: 'danger' | 'primary'; onConfirm: () => void; onClose: () => void; children: ReactNode
}) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div className="space-y-3">{children}</div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button data-initial-focus onClick={onClose}>Cancel</Button>
        <Button tone={tone} disabled={disabled} onClick={onConfirm}>{action}</Button>
      </div>
    </Modal>
  )
}

// "Today", "Yesterday" or a full date, from a local YYYY-MM-DD
export function dayLabel(ymd: string) {
  const d = new Date()
  if (ymd === d.toLocaleDateString('en-CA')) return 'Today'
  d.setDate(d.getDate() - 1)
  if (ymd === d.toLocaleDateString('en-CA')) return 'Yesterday'
  return new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

export type Snapshot = {
  title: string; amount_paise: number; paid_by: string; split_type: string
  spent_on?: string; category?: string; shares: Record<string, number> | null
}

export function Diff({ before, after, memberName }: { before: Snapshot; after: Snapshot; memberName: (id: string) => string }) {
  const fields = [
    { label: 'Title', old: before.title, next: after.title },
    { label: 'Amount', old: formatPaise(before.amount_paise), next: formatPaise(after.amount_paise) },
    { label: 'Paid by', old: memberName(before.paid_by), next: memberName(after.paid_by), changed: before.paid_by !== after.paid_by },
    { label: 'Date', old: before.spent_on, next: after.spent_on },
    { label: 'Category', old: before.category, next: after.category },
    { label: 'Split method', old: before.split_type, next: after.split_type },
    ...Array.from(new Set([...Object.keys(before.shares ?? {}), ...Object.keys(after.shares ?? {})]), (id) => ({
      label: `Share for ${memberName(id)}`,
      old: before.shares?.[id] == null ? undefined : formatPaise(before.shares[id]),
      next: after.shares?.[id] == null ? undefined : formatPaise(after.shares[id]),
    })),
  ]
  return <details className="mt-3 rounded-control border border-(--line) bg-(--bg)">
    <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">Compare before and after</summary>
    <div className="space-y-3 border-t border-(--line) p-3">
      {fields.filter(({ old, next }) => old != null || next != null).map(({ label, old, next, ...field }, i) => {
        const changed = ('changed' in field && field.changed) || old !== next
        return <div key={i} className="space-y-1">
          <p className="text-sm font-semibold">{label}{changed ? '' : <span className="font-normal text-(--muted)"> · unchanged</span>}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="min-w-0 rounded-control bg-(--surface) p-2"><dt className="text-(--muted)">Before</dt><dd>{old ?? '—'}</dd></div>
            <div className={`min-w-0 rounded-control p-2 ${changed ? 'bg-(--accent-soft)' : 'bg-(--surface)'}`}><dt className="text-(--muted)">After</dt><dd>{next ?? '—'}</dd></div>
          </dl>
        </div>
      })}
    </div>
  </details>
}
