export type Frequency = 'annual' | 'quarterly' | 'monthly'
export type TimeRange = { start: string; end: string }
export type ChartPoint = { period: string; value: string }
export type ChartKind = 'line' | 'bar' | 'area'

export function periodInfo(text: string) {
  const match = /^(\d{4})(?:-(?:Q([1-4])|(0[1-9]|1[0-2])))?$/.exec(text)
  if (!match || Number(match[1]) === 0) return undefined
  const [,year,quarter,month] = match
  const span = month ? 1 : quarter ? 3 : 12
  const frequency: Frequency = month ? 'monthly' : quarter ? 'quarterly' : 'annual'
  const monthStart = Number(year) * 12 + (Number(month ?? quarter ?? 1) - 1) * span
  return { frequency, span, monthStart, monthEnd: monthStart + span - 1 }
}

export function parseRange(range: TimeRange) {
  const start = periodInfo(range.start)?.monthStart
  const end = periodInfo(range.end)?.monthEnd
  return {
    start, end,
    valid: (!range.start || start !== undefined) && (!range.end || end !== undefined) &&
      (start === undefined || end === undefined || start <= end),
  }
}

/** A dense axis retains genuine gaps without copying, interpolating or aggregating values. */
export function chartTimeline(series: ChartPoint[][], domain?: { start: number; end: number }) {
  const indexed = series.map(points => new Map(points.flatMap(point => {
    const period = periodInfo(point.period)
    return period && Number.isFinite(Number(point.value)) ? [[period.monthStart, Number(point.value)] as const] : []
  })))
  const periods = indexed.flatMap(points => [...points.keys()])
  const first = series.find(points => points.length)?.[0]
  const step = first && periodInfo(first.period)?.span
  if (!periods.length || !step) return { labels: [], values: indexed.map(() => []) }
  const start = Math.floor((domain?.start ?? Math.min(...periods)) / step) * step
  const end = Math.floor((domain?.end ?? Math.max(...periods)) / step) * step
  const months = Array.from({ length: (end - start) / step + 1 }, (_, index) => start + index * step)
  return {
    labels: months.map(month => {
      const year = String(Math.floor(month / 12)).padStart(4, '0')
      return step === 12 ? year : step === 3 ? year + '-Q' + (month % 12 / 3 + 1) :
        year + '-' + String(month % 12 + 1).padStart(2, '0')
    }),
    values: indexed.map(points => months.map(month => points.get(month) ?? null)),
  }
}
