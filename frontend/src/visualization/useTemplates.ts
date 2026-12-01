import { useEffect, useState } from 'react'
import { desktop } from '../services/desktop'
import type { ChartConfig, SavedTemplate } from './model'

export function useTemplates() {
  const [templates, setTemplates] = useState<SavedTemplate[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let active = true
    void desktop.visualizationTemplates().then(items => { if (active) setTemplates(items) },
      reason => { if (active) setError(String(reason)) }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [])
  async function save(name: string, config: ChartConfig) {
    setBusy(true)
    setError('')
    try {
      const saved = await desktop.saveVisualizationTemplate(name, config)
      setTemplates(current => [...current.filter(item => item.name !== saved.name), saved])
      return saved
    } catch (reason) {
      setError(String(reason))
    } finally { setBusy(false) }
  }
  return { templates, error, busy, save }
}
