// Inline SVG icons, initial avatars and category tiles. No external assets.
const PATHS: Record<string, string> = {
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14.5a7 7 0 0 1 4 6.5',
  user: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  left: 'M19 12H5M11 6l-6 6 6 6', right: 'M9 6l6 6-6 6', arrow: 'M5 12h14M13 6l6 6-6 6',
  receipt: 'M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3ZM9 8h6M9 12h6',
  swap: 'M4 8h15l-4-4M20 16H5l4 4', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M5 5l1.4 1.4M17.6 17.6 19 19M2 12h2M20 12h2M5 19l1.4-1.4M17.6 6.4 19 5',
  moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16', chat: 'M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4Z',
  qr: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h3v3h-3ZM21 14v7h-7', copy: 'M9 9h11v11H9ZM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  pay: 'M3 6h18v12H3ZM3 10h18M7 15h3',
  wallet: 'M4 7V6a2 2 0 0 1 2-2h12v3M5 7h14a2 2 0 0 1 2 2v10H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM21 11h-6a2 2 0 0 0 0 4h6',
  inbound: 'M18 6 6 18M6 10v8h8', outbound: 'M6 18 18 6M10 6h8v8',
  enter: 'M14 4h5v16h-5M3 12h12m-4-4 4 4-4 4',
  check: 'm5 12 4 4L19 6',
  general: 'M3 12V4h8l10 10-7 7ZM8 8h.01', food: 'M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-4 3-3 9 0 10v8',
  groceries: 'M5 8h14l-1 13H6ZM9 10V6a3 3 0 0 1 6 0v4', travel: 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12ZM12 7v4M10 9h4',
  rent: 'M3 11l9-8 9 8M5 10v11h14V10M10 21v-6h4v6', utilities: 'M13 2 4 14h7l-1 8 9-12h-7Z',
  fun: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4ZM14 7v10', other: 'M5 12h.01M12 12h.01M19 12h.01',
}

export const Icon = ({ name, className = 'size-5' }: { name: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name] ?? PATHS.other} />
  </svg>
)

export const BrandMark = ({ className = 'size-7' }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">
    <rect width="100" height="100" rx="23" className="fill-[#006b63] dark:fill-[#65d6c2]" />
    <path d="M73 24H38.5a11.5 11.5 0 0 0 0 23H73Z" className="fill-[#fcfefd] dark:fill-[#0d2924]" />
    <path d="M27 52h34.5a11.5 11.5 0 0 1 0 23H27Z" className="fill-[#b2e2d6] dark:fill-[#245e54]" />
  </svg>
)

// Keep each member's color stable, with a quieter tint on charcoal surfaces.
const TONES = [
  'bg-teal-700 dark:bg-[#223a36] dark:text-[#a1e6d6]',
  'bg-blue-700 dark:bg-[#283343] dark:text-[#afcbf4]',
  'bg-violet-700 dark:bg-[#362e45] dark:text-[#d5c1f4]',
  'bg-rose-700 dark:bg-[#3f2d34] dark:text-[#f1bac7]',
  'bg-amber-800 dark:bg-[#3c3228] dark:text-[#f0d19b]',
  'bg-emerald-800 dark:bg-[#26392f] dark:text-[#ade2bf]',
  'bg-fuchsia-800 dark:bg-[#3a2e42] dark:text-[#e8bdec]',
  'bg-slate-600 dark:bg-[#323339] dark:text-[#d2d0dc]',
]

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words
  const initials = ends.map((w) => Array.from(w)[0]).join('').toUpperCase() || '?'
  const hash = Array.from(name).reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 0)
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${TONES[hash % TONES.length]} ${size === 'sm' ? 'size-7 text-xs' : 'size-10 text-sm'}`}>
      {initials}
    </span>
  )
}

export const CATEGORY_STYLE: Record<string, { tile: string; bar: string }> = {
  general: { tile: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200', bar: 'bg-slate-500 dark:bg-slate-300' },
  food: { tile: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300', bar: 'bg-orange-500 dark:bg-orange-300' },
  groceries: { tile: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', bar: 'bg-emerald-600 dark:bg-emerald-300' },
  travel: { tile: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300', bar: 'bg-blue-500 dark:bg-blue-300' },
  rent: { tile: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300', bar: 'bg-violet-500 dark:bg-violet-300' },
  utilities: { tile: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300', bar: 'bg-amber-500 dark:bg-amber-300' },
  fun: { tile: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300', bar: 'bg-pink-500 dark:bg-pink-300' },
  other: { tile: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300', bar: 'bg-cyan-600 dark:bg-cyan-300' },
}

export const CategoryIcon = ({ category }: { category: string }) => (
  <span aria-hidden="true" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-lg ${(CATEGORY_STYLE[category] ?? CATEGORY_STYLE.other).tile}`}>
    <Icon name={category} />
  </span>
)
