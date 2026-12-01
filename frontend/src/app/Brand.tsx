/**
 * Brand mark: four bars on a 1px idea of a baseline, the tallest in brand colour.
 * SVG so it stays crisp at any density and inherits the theme.
 */
export function BrandMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <rect x="0.5" y="12" width="2.6" height="5.5" rx="1" fill="currentColor" opacity="0.3" />
      <rect x="5.1" y="9" width="2.6" height="8.5" rx="1" fill="currentColor" opacity="0.5" />
      <rect x="9.7" y="5.5" width="2.6" height="12" rx="1" fill="currentColor" opacity="0.75" />
      <rect x="14.3" y="1" width="2.2" height="16.5" rx="1.1" fill="var(--eco-brand)" />
    </svg>
  )
}

/**
 * The wordmark is set rather than drawn: Inter with tight tracking, and a
 * separately coloured "Mind" is avoided — one colour keeps it quiet.
 */
export function Wordmark() {
  return <span className="text-[15px] font-semibold tracking-[-0.02em] text-text">EconoMind</span>
}

export function BrandLockup({ markSize = 18 }: { markSize?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="text-brand">
        <BrandMark size={markSize} />
      </span>
      <Wordmark />
    </span>
  )
}
