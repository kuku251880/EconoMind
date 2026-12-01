import { useId } from 'react'

export interface SparkPoint {
  label: string
  value: number
}

/**
 * A 1.5px trend line drawn from real observations only.
 *
 * Inline SVG rather than a chart instance: these have 2–12 points, and four
 * ECharts instances on the home page would cost more than the whole rest of the
 * page. Missing observations are never interpolated — the caller passes only
 * periods that exist in the release.
 */
export function Sparkline({
  points,
  label,
  height = 44,
}: {
  points: SparkPoint[]
  label: string
  height?: number
}) {
  const gradientId = useId()
  if (points.length < 2) return null

  const width = 200
  const pad = 3
  const values = points.map(point => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const coords = points.map((point, index) => {
    const x = pad + (index * (width - pad * 2)) / (points.length - 1)
    const y = height - pad - ((point.value - min) / span) * (height - pad * 2)
    return [Number(x.toFixed(2)), Number(y.toFixed(2))] as const
  })
  const line = coords.map(([x, y], index) => (index ? 'L' : 'M') + x + ' ' + y).join(' ')
  const area = line + ' L' + coords.at(-1)![0] + ' ' + (height - 1) + ' L' + coords[0][0] + ' ' + (height - 1) + ' Z'
  const last = coords.at(-1)!

  return (
    <svg
      viewBox={'0 0 ' + width + ' ' + height}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className="mt-3 block w-full overflow-visible"
      style={{ height }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--eco-brand)" stopOpacity="0.14" />
          <stop offset="100%" stopColor="var(--eco-brand)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1={height - 0.5} x2={width} y2={height - 0.5} stroke="var(--eco-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <path d={area} fill={'url(#' + gradientId + ')'} />
      <path
        d={line}
        fill="none"
        stroke="var(--eco-brand)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill="var(--eco-brand)">
        <title>{points.at(-1)!.label}</title>
      </circle>
    </svg>
  )
}
