import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { formatPaise } from '../lib/money'
import { Icon } from './Icons'

const buttonBase = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control px-4 py-2.5 text-sm font-semibold motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-60'
const buttonTones = {
  primary: 'border border-(--accent) bg-(--accent) text-(--on-accent) enabled:hover:brightness-95',
  secondary: 'border border-(--field-line) bg-(--surface) text-(--text) enabled:hover:bg-(--hover)',
  ghost: 'text-(--muted) enabled:hover:bg-(--hover) enabled:hover:text-(--text)',
  danger: 'border border-(--danger-fill) bg-(--danger-fill) text-(--on-danger) enabled:hover:brightness-95',
}

export function Button({ tone = 'secondary', type = 'button', className = '', ...props }: ComponentProps<'button'> & { tone?: keyof typeof buttonTones }) {
  return <button {...props} type={type} className={`${buttonBase} ${buttonTones[tone]} ${className}`} />
}

export function ActionLink({ tone = 'secondary', className = '', ...props }: LinkProps & { tone?: 'primary' | 'secondary' | 'ghost' }) {
  return <Link {...props} className={`${buttonBase} ${buttonTones[tone]} hover:brightness-95 ${className}`} />
}

export const panel = 'min-w-0 rounded-panel border border-(--line) bg-(--surface) shadow-panel'
export const sectionTitle = 'text-lg font-semibold tracking-tight'

export function PageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-page font-semibold tracking-[-0.045em]">{title}</h1>
      {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-(--muted) sm:text-base">{description}</p>}
    </div>
    {actions && <div className="flex max-w-full flex-wrap gap-2">{actions}</div>}
  </header>
}

export function EmptyState({ icon = 'receipt', title, description, action }: { icon?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className={`${panel} flex flex-col items-center gap-3 px-4 py-8 text-center sm:py-10`}>
    <span className="grid size-11 place-items-center rounded-control bg-(--accent-soft) text-(--accent)"><Icon name={icon} /></span>
    <div><p className="font-semibold">{title}</p>{description && <p className="mt-1 max-w-md text-sm leading-relaxed text-(--muted)">{description}</p>}</div>
    {action}
  </div>
}

export function QrPanel({ value, caption }: { value: string; caption: string }) {
  return <figure className="mx-auto w-fit max-w-full rounded-panel bg-white p-3 text-center text-[#101b2a]">
    <QRCodeSVG value={value} size={216} marginSize={4} aria-hidden="true" className="mx-auto h-auto max-w-full" />
    <figcaption className="mt-1 max-w-54 text-sm">{caption}</figcaption>
  </figure>
}

export function Modal({ open, title, description, onClose, children }: {
  open: boolean; title: string; description?: string; onClose: () => void; children: ReactNode
}) {
  const titleId = useId()
  const descriptionId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (open && dialog && !dialog.open) {
      dialog.showModal()
      dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    }
    if (!open && dialog?.open) dialog.close()
  }, [open])

  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose()
      } }}
      className="m-auto max-h-[calc(100dvh_-_32px)] w-[min(28rem,calc(100%_-_32px))] max-w-none overflow-y-auto rounded-panel border border-(--line) bg-(--surface) p-0 text-(--text) shadow-dialog backdrop:bg-[#080f19]/60">
      {open && (
        <div className="space-y-5 p-4 sm:p-6">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0 pt-1">
              <h2 id={titleId} className="text-xl font-semibold tracking-tight">{title}</h2>
              {description && <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-(--muted)">{description}</p>}
            </div>
            <Button tone="ghost" className="shrink-0 px-0!" aria-label="Close dialog" onClick={onClose}><Icon name="x" /></Button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  )
}

export function Money({ paise, signed = false }: { paise: number; signed?: boolean }) {
  return <span className="tabular-nums [overflow-wrap:anywhere]">{signed && paise > 0 ? '+' : ''}{formatPaise(paise)}</span>
}

export function StatusBadge({ tone = 'neutral', children }: { tone?: 'positive' | 'negative' | 'neutral' | 'warning'; children: ReactNode }) {
  const styles = {
    positive: 'bg-(--positive-soft) text-(--positive)',
    negative: 'bg-(--negative-soft) text-(--negative)',
    neutral: 'bg-(--hover) text-(--muted)',
    warning: 'bg-(--warning-soft) text-(--warning)',
  }
  return <span className={`inline-flex w-fit max-w-full rounded-full px-2.5 py-1 text-xs font-semibold ${styles[tone]}`}>{children}</span>
}
