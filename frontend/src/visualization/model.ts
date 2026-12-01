import type { Observation, Snapshot } from '../services/types'
import { parseRange, periodInfo, type ChartKind, type Frequency, type TimeRange } from './periods'

export type SeriesRef = { datasetId: number; key: string }
export type Filters = TimeRange & { region: string; source: string; frequency: Frequency | '' }
export type ChartConfig = {
  version: 1
  selected: SeriesRef[]
  filters: Filters
  kind: ChartKind | 'pie'
  overrides?: Record<string, ChartKind | 'pie'>
  layout: 'grid' | 'stack'
  compare: boolean
  legend: boolean
}
export type SavedTemplate = { name: string; config: ChartConfig }

export const initialFilters: Filters = { start: '', end: '', region: '', source: '', frequency: '' }
export const initialConfig: ChartConfig = {
  version: 1, selected: [], filters: initialFilters, kind: 'line', layout: 'grid', compare: true, legend: true,
}

export type VisualSeries = {
  ref: SeriesRef
  name: string
  measure: string
  dataset: string
  unit: string
  region: string
  source: string
  method: string
  frequency: Frequency
  rows: Observation[]
}

export const refKey = ({datasetId, key}: SeriesRef) => JSON.stringify([datasetId,key])

export function snapshotSeries(snapshot: Snapshot): VisualSeries[] {
  const groups = new Map<string, VisualSeries>()
  for (const row of snapshot.rows) {
    const period = periodInfo(row.period)
    if (!period || !Number.isFinite(row.value)) continue
    const key = JSON.stringify([row.code,row.unit,row.region,row.source,row.method,period.frequency])
    let series = groups.get(key)
    if (!series) {
      series = { ref: { datasetId: snapshot.id, key }, name: row.name, dataset: snapshot.title, unit: row.unit,
        region: row.region, source: row.source, method: row.method,
        measure: /_(yoy|mom|qoq|share|index)$/.exec(row.code)?.[1] ?? row.kind ?? 'level', frequency: period.frequency, rows: [] }
      groups.set(key, series)
    }
    series.rows.push(row)
  }
  return [...groups.values()].map(series => ({ ...series, rows: [...series.rows].sort((a,b) => a.period.localeCompare(b.period)) }))
}

export function filterSeries(series: VisualSeries[], filters: Filters) {
  const range = parseRange(filters)
  if (!range.valid) return []
  return series.flatMap(item => {
    if ((filters.region && item.region !== filters.region) ||
        (filters.source && item.source !== filters.source) ||
        (filters.frequency && item.frequency !== filters.frequency)) return []
    return [{ ...item, rows: item.rows.filter(row => {
      const period = periodInfo(row.period)!
      return period.monthEnd >= (range.start ?? -Infinity) && period.monthStart <= (range.end ?? Infinity)
    }) }]
  })
}

export function groupCharts(series: VisualSeries[], compare: boolean) {
  const groups = new Map<string, VisualSeries[]>()
  for (const item of series) {
    // Exact basis matching is intentionally conservative; missing definitions stay isolated.
    const key = compare && item.method.trim()
      ? JSON.stringify([item.frequency,item.unit,item.measure,item.method.trim()])
      : refKey(item.ref)
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key,group)
  }
  return [...groups].map(([key, members]) => ({ key, members }))
}

export function observationDomain(series: VisualSeries[]) {
  let start = Infinity
  let end = -Infinity
  for (const item of series) for (const row of item.rows) {
    const period = periodInfo(row.period)!
    start = Math.min(start, period.monthStart)
    end = Math.max(end, period.monthEnd)
  }
  return start <= end ? { start, end } : undefined
}
