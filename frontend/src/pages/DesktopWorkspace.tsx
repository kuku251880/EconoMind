import { Maximize2, Minus, Copy, X } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { useLanguage, LanguageToggle } from '../i18n'
import { ThemeToggleButton } from '../ThemeToggle'
import { modules } from '../app/modules'
import { OverviewPage } from './OverviewPage'
import { desktop } from '../services/desktop'
import { clearVisualSnapshots } from '../services/visualization'
import { Action, message, researchKey } from './desktopControls'
import type { ChartConfig } from '../visualization/model'
import type { Dataset, LocalAccount, Observation, ResearchPlan, RestoredItem, Snapshot, WindowAction } from '../services/types'
import '../design/desktop.css'

const DesktopVisualization = lazy(() => import('./DesktopVisualization'))
const DesktopData = lazy(() => import('./DesktopData'))
const DesktopResearch = lazy(() => import('./DesktopResearch'))
const ResearchScope = lazy(() => import('./DesktopResearch').then(module => ({ default: module.ResearchScope })))
const DesktopAccount = lazy(() => import('./DesktopAccounts').then(module => ({ default: module.DesktopAccount })))
const DesktopSystem = lazy(() => import('./DesktopAccounts').then(module => ({ default: module.DesktopSystem })))
const SeriesChart = lazy(() => import('../SeriesChart'))

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })
const keyFor = (row: Observation) => JSON.stringify(researchKey(row))

function WindowControls() {
  const { t } = useLanguage()
  const [maximized, setMaximized] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const zoom = (event: Event) => setMaximized((event as CustomEvent<boolean>).detail)
    document.addEventListener('economind-window-zoom', zoom)
    return () => document.removeEventListener('economind-window-zoom', zoom)
  }, [])
  const actions = [
    ['minimize', t('最小化', 'Minimize'), Minus],
    ['toggle-maximize', maximized ? t('还原', 'Restore') : t('最大化', 'Maximize'), maximized ? Copy : Maximize2],
    ['close', t('关闭', 'Close'), X],
  ] as const
  function control(action: WindowAction) {
    setError('')
    desktop.windowControl(action).catch(() => setError(t('窗口操作失败', 'Window action failed')))
  }
  return <>
    {error && <span role="alert" className="text-sm text-neg">{error}</span>}
    <div className="flex items-stretch self-stretch">
      {actions.map(([action, label, Icon]) => <button type="button" key={action} aria-label={label}
        title={label} className="desktop-window-button" data-action={action} onClick={() => control(action)}>
        <Icon size={15} aria-hidden="true" />
      </button>)}
    </div>
  </>
}

export function DesktopWorkspace() {
  const { t } = useLanguage()
  const [identity, setIdentity] = useState({ generation: 0, account: null as LocalAccount | null })
  const assignAccount = useCallback((account: LocalAccount | null) => {
    clearVisualSnapshots()
    setIdentity(current => ({ generation: current.generation + 1, account }))
  }, [])
  useEffect(() => {
    let active = true
    desktop.accountStatus().then(account => { if (active && account) assignAccount(account) }).catch(() => {})
    return () => { active = false }
  }, [assignAccount])
  return <DesktopSession key={identity.generation} account={identity.account} onIdentity={assignAccount}
    onProfile={account => setIdentity(current => ({ ...current, account }))} />
}

function DesktopSession({ account, onIdentity, onProfile }: {
  account: LocalAccount | null; onIdentity: (account: LocalAccount | null) => void
  onProfile: (account: LocalAccount) => void
}) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<Dataset[]>()
  const [error, setError] = useState('')
  const [scope, setScope] = useState<{ plan: ResearchPlan; revision: number }>()
  const [notes, setNotes] = useState('')
  const [chart, setChart] = useState<ChartConfig>()
  const [legacyDisplay, setLegacyDisplay] = useState<RestoredItem['legacyDisplay']>()
  const scopeKey = useRef('')
  const noteRevision = useRef(0)
  const request = useRef(0)
  const refresh = useCallback(async () => {
    const generation = ++request.current
    try {
      const items = await desktop.catalog()
      if (request.current === generation) { setCatalog(items); setError('') }
    } catch (failure) {
      if (request.current === generation) setError(message(failure))
      throw failure
    }
  }, [])
  useEffect(() => {
    void refresh().catch(() => {})
    const timer = window.setInterval(() => void refresh().catch(() => {}), 60_000)
    return () => { ++request.current; window.clearInterval(timer) }
  }, [refresh])
  const initial = catalog?.find(item => item.topic === 'gdp')
  const defaultPlan = useMemo<ResearchPlan | null>(() => initial ? {
    series: [[initial.id, ['gdp', '中国', '亿元', 4]]], start: '', end: '',
  } : null, [initial?.id])
  const plan = scope?.plan ?? defaultPlan
  const planKey = JSON.stringify(plan)
  const currentRevision = noteRevision.current
  scopeKey.current = planKey

  function apply(next: ResearchPlan, resetDraft = false) {
    if (scopeKey.current !== JSON.stringify(next)) {
      noteRevision.current++
      setNotes('')
    }
    scopeKey.current = JSON.stringify(next)
    setScope(current => ({ plan: next, revision: (current?.revision ?? 0) + Number(resetDraft) }))
  }

  function restore(item: RestoredItem) {
    noteRevision.current++
    if (item.plan) {
      scopeKey.current = JSON.stringify(item.plan)
      setScope(current => ({ plan: item.plan!, revision: (current?.revision ?? 0) + 1 }))
    }
    setNotes(item.notes)
    setChart(item.chart ?? undefined)
    setLegacyDisplay(item.legacyDisplay)
    if (item.kind === '仪表盘') {
      if (!item.chart && item.plan) {
        navigate('/visualization?scope=1')
      } else navigate('/visualization')
    } else if (item.kind === '报告') navigate('/reports')
    else navigate('/analysis?scope=1&dataset=' + (item.plan?.series[0]?.[0] ?? ''))
  }

  function appendNote(question: string, answer: string) {
    if (scopeKey.current === planKey && noteRevision.current === currentRevision) setNotes(previous => [previous, question + '\n' + answer].filter(Boolean).join('\n\n'))
  }

  const loading = <p role="status" className="p-6">{t('正在读取数据…', 'Reading data…')}</p>
  const unavailable = error ? <div className="p-6"><p role="alert">{error}</p>
    <Action onClick={() => void refresh().catch(() => {})}>{t('重试', 'Retry')}</Action></div> : loading
  return <div className="desktop-workspace min-h-screen bg-canvas text-text">
    <header className="flex items-center gap-2 border-b border-line pl-6">
      <NavLink to="/" className="font-semibold">EconoMind</NavLink>
      <div className="pywebview-drag-region min-h-12 flex-1 select-none" aria-hidden="true" />
      <div className="flex items-center gap-2"><ThemeToggleButton /><LanguageToggle /></div>
      <WindowControls />
    </header>
    <div className="mx-auto grid max-w-[1500px] md:grid-cols-[155px_minmax(0,1fr)]">
      <nav className="flex flex-wrap content-start gap-1 border-b border-line p-3 md:flex-col md:border-b-0 md:border-r">
        <NavLink end to="/">{t('总览','Overview')}</NavLink>
        <NavLink to="/data">{t('数据中心','Data center')}</NavLink>
        <NavLink to="/analysis">{t('经济分析','Analysis')}</NavLink>
        {modules.filter(module => !['data','analysis'].includes(module.id)).map(module =>
          <NavLink key={module.id} to={module.path}>{t(...module.title)}</NavLink>)}
      </nav>
      <main className="min-w-0">
        <Suspense fallback={loading}>
          <Routes>
            <Route index element={<OverviewPage />} />
            <Route path="data" element={catalog ? <DesktopData catalog={catalog} account={account} refresh={refresh} apply={apply} /> : unavailable} />
            <Route path="analysis" element={catalog ? <SeriesWorkspace catalog={catalog} account={account} plan={plan}
              apply={apply} scopeRevision={scope?.revision ?? 0} /> : unavailable} />
            <Route path="visualization" element={catalog ? <DesktopVisualization catalog={catalog} account={account}
              restored={chart} legacyDisplay={legacyDisplay} plan={plan} onArchive={setChart} /> : unavailable} />
            {(['assistant', 'forecast', 'reports'] as const).map(mode =>
              <Route key={mode} path={mode} element={catalog ? <DesktopResearch key={mode + planKey} mode={mode}
                plan={plan} account={account} notes={notes} appendNote={appendNote} /> : unavailable} />)}
            <Route path="account" element={<DesktopAccount account={account} onIdentity={onIdentity} onProfile={onProfile} onRestore={restore} />} />
            <Route path="system" element={<DesktopSystem account={account} refresh={refresh} />} />
            <Route path="*" element={<p role="status" className="p-6">{t('找不到此页面。','Page not found.')}</p>} />
          </Routes>
        </Suspense>
      </main>
    </div>
  </div>
}

function SeriesWorkspace({ catalog, account, plan, apply, scopeRevision }: {
  catalog: Dataset[]; account: LocalAccount | null; plan: ResearchPlan | null
  apply: (plan: ResearchPlan, resetDraft?: boolean) => void; scopeRevision: number
}) {
  const { t } = useLanguage()
  const [params, setParams] = useSearchParams()
  const showScope = params.get('scope') === '1'
  const id = Number(params.get('dataset')) || catalog.find(item => item.topic === 'gdp')?.id || catalog[0]?.id
  const [result, setResult] = useState<{ id: number; data?: Snapshot; error?: string }>()
  const [selected, setSelected] = useState('')
  const [evidence, setEvidence] = useState<Observation>()
  useEffect(() => {
    if (!id) return
    let active = true
    desktop.snapshot(id).then(data => { if (active) setResult({ id, data }) }, reason => { if (active) setResult({ id, error: String(reason) }) })
    return () => { active = false }
  }, [id])
  const current = result?.id === id ? result : undefined
  const groups = useMemo(() => {
    const grouped = new Map<string, Observation[]>()
    for (const row of current?.data?.rows ?? []) {
      const key = keyFor(row)
      const list = grouped.get(key)
      if (list) list.push(row)
      else grouped.set(key, [row])
    }
    return grouped
  }, [current?.data])
  const rows = useMemo(() => {
    const series = groups.get(selected) ?? [...groups.values()].find(rows => rows[0].code === 'gdp') ?? groups.values().next().value ?? []
    return [...series].sort((a,b) => a.period.localeCompare(b.period))
  }, [groups, selected])
  const points = useMemo(() => rows.map(row => ({ period: row.period, value: String(row.value) })), [rows])
  const latest = rows.at(-1)
  return <section className="desktop-page">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <h1 className="desktop-page-title">{t('经济分析','Economic analysis')}</h1>
      <label>{t('数据集','Dataset')} <select value={id ?? ''} onChange={event => {
        setSelected(''); setEvidence(undefined); setParams({ dataset: event.target.value })
      }}>{catalog.map(item => <option key={item.id} value={item.id}>{item.title} · v{item.id}</option>)}</select></label>
    </div>
    {current?.error ? <p role="alert">{current.error}</p> : !current && id ? <p role="status">{t('正在读取观测…','Reading observations…')}</p> : !latest ? <p role="status">{t('没有观测记录。','No observations.')}</p> :
      <>
        <section className="desktop-panel desktop-chart-panel">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">{latest.name}</h2>
              <p className="mt-2 text-sm text-muted">{latest.period} · {t('最新一期','Latest observation')}</p>
              <p className="mt-1 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{number.format(latest.value)} <span className="text-base font-medium text-muted">{latest.unit}</span></p>
            </div>
            <label>{t('指标','Indicator')} <select value={keyFor(latest)} onChange={event => { setSelected(event.target.value); setEvidence(undefined) }}>
              {[...groups].map(([key,[row]]) => <option key={key} value={key}>{row.name} · {row.region} · {row.unit}</option>)}
            </select></label>
          </div>
          <Suspense fallback={<p className="desktop-chart-placeholder" role="status">{t('正在加载图表…','Loading chart…')}</p>}>
            <SeriesChart label={t('指标走势','Indicator trend')} name={latest.name} unit={latest.unit} points={points} />
          </Suspense>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
            <span>{groups.size} {t('项指标','indicators')} · {rows.length} {t('条观测','observations')}</span>
            <button type="button" className="desktop-action" onClick={() => setEvidence(evidence ? undefined : latest)} aria-expanded={!!evidence}>{evidence ? t('收起证据','Hide evidence') : t('查看证据','View evidence')}</button>
          </div>
          {evidence && <aside id="desktop-evidence" aria-label={t('来源证据','Source evidence')} className="desktop-evidence mt-3 text-sm">
            <p className="font-medium">{evidence.period} · {number.format(evidence.value)} {evidence.unit}</p>
            <p className="mt-2">{evidence.source} · {evidence.date} · v{id}</p>
            <p className="mt-1 text-muted">{evidence.method}</p>
            {/^https?:\/\//.test(evidence.url) && <a className="mt-2 inline-block text-brand-text underline" href={evidence.url} target="_blank" rel="noreferrer">{t('打开原表','Open original release')}</a>}
          </aside>}
        </section>
        <section className="desktop-panel mt-5 overflow-hidden">
          <h2 className="px-5 pt-4 font-semibold">{t('观测明细','Observations')}</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr><th scope="col">{t('期次','Period')}</th><th scope="col">{t('观测值','Value')}</th><th scope="col">{t('来源','Source')}</th></tr></thead>
            <tbody>{[...rows].reverse().map(row => <tr key={row.period}><th scope="row">{row.period}</th><td>{number.format(row.value)} {row.unit}</td><td><button type="button" className="desktop-action" onClick={() => { setEvidence(row); requestAnimationFrame(() => document.getElementById('desktop-evidence')?.scrollIntoView({ block: 'nearest' })) }}>{row.source || t('证据','Evidence')}</button></td></tr>)}</tbody>
          </table></div>
        </section>
      </>}
    <div className="desktop-tools">
      {latest && id && <Action onClick={() => {
        apply({ series: [[id, researchKey(latest)]], start: '', end: '' }, true)
        const next = new URLSearchParams(params)
        next.set('scope', '1')
        setParams(next)
      }}>{t('用当前指标研究', 'Use current indicator for research')}</Action>}
      <Action onClick={() => {
        const next = new URLSearchParams(params)
        if (showScope) next.delete('scope')
        else next.set('scope', '1')
        setParams(next)
      }}>{showScope ? t('收起多指标研究范围', 'Hide multi-series scope') : t('多指标分析与研究范围', 'Multi-series analysis and research scope')}</Action>
    </div>
    {showScope && <Suspense fallback={<p role="status">{t('正在加载研究范围…', 'Loading research scope…')}</p>}>
      <ResearchScope key={scopeRevision} catalog={catalog} plan={plan} defaultDataset={id} apply={apply} account={account} />
    </Suspense>}
  </section>
}
