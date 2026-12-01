import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLanguage } from '../i18n'
import type { ItemKind, Observation, SeriesKey } from '../services/types'

export const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 })
export const message = (error: unknown) => error instanceof Error ? error.message : String(error)

export function researchKey(row: Observation): SeriesKey {
  const frequency = row.period.includes('Q') ? 4 : row.period.includes('-') ? 12 : 1
  return [row.code, row.region, row.unit, frequency]
}

export function useDesktopTask() {
  const running = useRef(false)
  const active = useRef(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const run = useCallback(async (operation: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setPending(true)
    setError('')
    setNotice('')
    try {
      await operation()
    } catch (failure) {
      if (active.current) setError(message(failure))
    } finally {
      running.current = false
      if (active.current) setPending(false)
    }
  }, [])
  return { pending, error, notice, setNotice, run }
}

export function Feedback({ task }: { task: ReturnType<typeof useDesktopTask> }) {
  const { t } = useLanguage()
  return <>
    {task.pending && <p role="status">{t('正在处理…', 'Working…')}</p>}
    {task.notice && <p role="status">{task.notice}</p>}
    {task.error && <p role="alert">{task.error}</p>}
  </>
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="desktop-panel desktop-feature-panel"><h2>{title}</h2>{children}</section>
}

export function Action({ children, onClick, disabled, type = 'button' }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'
}) {
  return <button className="desktop-action" disabled={disabled} onClick={onClick} type={type}>{children}</button>
}

export function Evidence({ row, version }: { row: Observation; version: number }) {
  const { t } = useLanguage()
  return <aside className="desktop-evidence" aria-label={t('来源证据', 'Source evidence')}>
    <strong>{row.name} · {row.period} · {amount.format(row.value)} {row.unit}</strong>
    <p>{row.region} · {row.source} · {row.date} · v{version}</p>
    <p>{row.method}</p>
    {/^https?:\/\//i.test(row.url) && <a href={row.url} target="_blank" rel="noreferrer">{t('打开官方原表', 'Open original release')}</a>}
  </aside>
}

export function ArchiveForm({ kinds, onSave, disabled }: {
  kinds: ItemKind[]; onSave: (kind: ItemKind, title: string) => void; disabled?: boolean
}) {
  const { t } = useLanguage()
  const [title, setTitle] = useState('')
  const names = { '方案': t('存为方案', 'Save view'), '收藏': t('收藏指标', 'Favorite'),
    '仪表盘': t('保存仪表盘', 'Save dashboard'), '报告': t('保存历史报告', 'Save report') }
  return <div className="desktop-tools">
    <label>{t('保存名称', 'Save as')}<input value={title} maxLength={120} onChange={event => setTitle(event.target.value)} /></label>
    {kinds.map(kind => <Action key={kind} disabled={disabled || !title.trim()} onClick={() => onSave(kind, title)}>{names[kind]}</Action>)}
  </div>
}
