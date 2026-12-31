// Toasts and the confirm dialog shared by the pages.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'

type Toast = { id: number; text: string; bad: boolean }
let list: Toast[] = []
let next = 0
const subs = new Set<() => void>()
const emit = (l: Toast[]) => { list = l; subs.forEach((f) => f()) }

export function toast(text: string, bad = false) {
  const id = ++next
  emit([...list, { id, text, bad }])
  setTimeout(() => emit(list.filter((t) => t.id !== id)), bad || text.length > 60 ? 7000 : 3500)
}

export function Toaster() {
  const items = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => list)
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 space-y-2 md:bottom-4 md:left-auto md:w-80">
      {items.map((t) => (
        <p key={t.id} className={`card break-words shadow-lg ${t.bad ? 'border-red-600! text-red-700 dark:text-red-300' : ''}`}>
          {t.text}
        </p>
      ))}
    </div>
  )
}

// Native modal dialog: browser traps focus, closes on Escape, and restores focus.
export function ConfirmDialog({ open, title, action, disabled, tone = 'danger', onConfirm, onClose, children }: {
  open: boolean; title: string; action: string; disabled?: boolean; tone?: 'danger' | 'primary'; onConfirm: () => void; onClose: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="card m-auto w-[min(92vw,24rem)] text-(--text) backdrop:bg-black/60 [&:not([open])]:hidden">
      <div className="space-y-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {children}
        <div className="flex gap-2">
          <button type="button" className="btn-alt" onClick={onClose}>Cancel</button>
          <button type="button" className={tone === 'danger' ? 'btn border-red-700! bg-red-700! text-white!' : 'btn'} disabled={disabled} onClick={onConfirm}>{action}</button>
        </div>
      </div>
    </dialog>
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

export const Diff = ({ before, after }: { before: string; after: string }) => (
  <dl className="grid gap-2 pt-1 text-sm sm:grid-cols-2">
    {([['Before', before, 'border-red-500'], ['After', after, 'border-teal-600']] as const).map(([label, text, edge]) => (
      <div key={label} className={`min-w-0 rounded-lg border-l-4 bg-(--bg) p-2 ${edge}`}>
        <dt className="font-semibold">{label}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
)
