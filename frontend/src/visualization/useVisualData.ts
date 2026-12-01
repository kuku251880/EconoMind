import { useEffect, useState } from 'react'
import { visualSnapshot } from '../services/visualization'
import { snapshotSeries, type VisualSeries } from './model'

type State = { key: string; pending?: boolean; series?: VisualSeries[]; error?: string }

export function useVisualData(ids: number[]) {
  const [state, setState] = useState<State>()
  const [attempt, setAttempt] = useState(0)
  const key = [...new Set(ids)].sort((a,b) => a-b).join(',')
  useEffect(() => {
    let active = true
    setState(current => ({key, pending: true, series:current?.series}))
    const datasets = key ? key.split(',').map(Number) : []
    void Promise.all(datasets.map(visualSnapshot)).then(snapshots => {
      if (active) setState({ key, series: snapshots.flatMap(snapshotSeries) })
    }, error => {
      if (active) setState({ key, error: error instanceof Error ? error.message : String(error) })
    })
    return () => { active = false }
  }, [key,attempt])
  return { loading: state?.key !== key || Boolean(state?.pending), series: state?.series, error: state?.key === key ? state.error : undefined, retry: () => setAttempt(count => count+1) }
}
