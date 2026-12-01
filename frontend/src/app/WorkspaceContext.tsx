import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { DatasetRecord, Filters, IndicatorCode } from '../api'
import { catalog } from '../catalog'

/*
 * The research scope is the one piece of state that must survive navigation:
 * the dataset, indicator and period range a user has chosen to study.
 *
 * It used to live inside the single dashboard component. Lifting it here keeps
 * the behaviour identical while letting every module read the same scope, which
 * is what DESIGN.md already requires from the desktop build.
 */

export const defaultFilters: Filters = { datasetId: '', code: 'gdp', start: '2024-Q1', end: '2025-Q1' }

export interface Selection {
  source: string
  codes: IndicatorCode[]
}

interface WorkspaceValue {
  selection: Selection | null
  draft: Filters
  filters: Filters | null
  setDraft: (next: Filters) => void
  analyze: (next: Filters, source: string, codes: IndicatorCode[]) => void
  explore: (record: DatasetRecord) => void
  /** Start a fresh range for a scope that is already selected. */
  run: (next: Filters) => void
  reset: () => void
  title: string | null
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<Selection | null>(null)
  const [draft, setDraft] = useState<Filters>(defaultFilters)
  const [filters, setFilters] = useState<Filters | null>(null)

  const analyze = useCallback((next: Filters, source: string, codes: IndicatorCode[]) => {
    setSelection({ source, codes })
    setDraft(next)
    setFilters(next)
  }, [])

  const explore = useCallback(
    (record: DatasetRecord) => {
      if (!record.first_period || !record.last_period || record.codes.length === 0) return
      setDraft(current => {
        const next: Filters = {
          datasetId: String(record.id),
          code: record.codes.includes(current.code) ? current.code : record.codes[0],
          start: record.first_period!,
          end: record.last_period!,
        }
        setSelection({ source: record.source, codes: record.codes })
        setFilters(next)
        return next
      })
    },
    [],
  )

  const run = useCallback((next: Filters) => {
    setDraft(next)
    setFilters(next)
  }, [])

  const reset = useCallback(() => {
    setSelection(null)
    setFilters(null)
    setDraft(defaultFilters)
  }, [])

  const title = useMemo(() => {
    const entry = catalog.find(item => item.source === selection?.source)
    return entry ? entry.title[0] : selection?.source ?? null
  }, [selection])

  const value = useMemo(
    () => ({ selection, draft, filters, setDraft, analyze, explore, run, reset, title }),
    [selection, draft, filters, analyze, explore, run, reset, title],
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return value
}
