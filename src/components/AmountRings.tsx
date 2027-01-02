type Ring = { fraction: number; color: string }

// Paired with visible currency labels; SVG is a visual cue, not a separate data source.
export function AmountRings({ rings, className = '' }: { rings: Ring[]; className?: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 112 112" fill="none" className={className}>
    {rings.map(({ fraction, color }, index) => {
      const radius = 47 - index * 13
      const arc = Math.min(1, Math.max(0, fraction)) * 100
      return <g key={radius} strokeWidth="7">
        <circle cx="56" cy="56" r={radius} stroke="var(--chart-track)" />
        {arc > 0 && <circle cx="56" cy="56" r={radius} pathLength="100" stroke={color}
          transform="rotate(-90 56 56)" strokeDasharray={`${arc} 100`} strokeLinecap={arc >= 2 && arc <= 98 ? 'round' : 'butt'} />}
      </g>
    })}
  </svg>
}
