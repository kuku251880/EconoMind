import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { desktop } from '../services/desktop'
import { Action, ArchiveForm, Evidence, Feedback, useDesktopTask } from './desktopControls'
import { ChartState } from '../ChartState'
import { useLanguage } from '../i18n'
import type { Dataset, LocalAccount, Observation, ResearchPlan, RestoredItem } from '../services/types'
import { parseRange, type ChartKind, type Frequency } from '../visualization/periods'
import { filterSeries, groupCharts, initialConfig, observationDomain, refKey, type ChartConfig, type Filters, type VisualSeries } from '../visualization/model'
import { useVisualData } from '../visualization/useVisualData'
import { useTemplates } from '../visualization/useTemplates'

const SeriesChart = lazy(() => import('../SeriesChart'))
const CompositionChart = lazy(() => import('../visualization/CompositionChart'))
const frequencies = ['annual','quarterly','monthly'] as const
const kinds = ['line','bar','area'] as const

export default function DesktopVisualization({catalog, account, restored, legacyDisplay, plan, onArchive}: {
  catalog: Dataset[]; account: LocalAccount | null; restored?: ChartConfig
  legacyDisplay?: RestoredItem['legacyDisplay']; plan: ResearchPlan | null; onArchive: (config: ChartConfig) => void
}) {
  const {t} = useLanguage()
  const [params] = useSearchParams()
  const scope = params.get('scope') === '1' ? plan : null
  const initialChart = scope ? undefined : restored
  const task = useDesktopTask()
  const defaultId = catalog.find(item => item.topic === 'gdp')?.id ?? catalog[0]?.id
  const [dataset,setDataset] = useState(initialChart?.selected[0]?.datasetId ?? scope?.series[0]?.[0] ?? defaultId)
  const [config,setConfig] = useState(initialChart ?? initialConfig)
  const [initialized,setInitialized] = useState(!!initialChart)
  const [name,setName] = useState('')
  const [savedName,setSavedName] = useState('')
  const [notice,setNotice] = useState('')
  const {templates, busy, error: templateError, save} = useTemplates()
  const ids = [...(dataset === undefined ? [] : [dataset]), ...config.selected.map(item => item.datasetId), ...(!initialized ? scope?.series.map(([id]) => id) ?? [] : [])]
  const {series,error,retry,loading} = useVisualData(ids)
  const candidates = useMemo(() => series?.filter(item => item.ref.datasetId === dataset) ?? [], [series,dataset])
  useEffect(() => {
    if (!series || initialized) return
    const first = candidates.find(item => item.rows[0]?.code === 'gdp') ?? candidates[0]
    if (scope) {
      const selected = series.filter(item => scope.series.some(([id, [code, region, unit, frequency]]) =>
        item.ref.datasetId === id && item.rows[0]?.code === code && item.region === region && item.unit === unit &&
        item.frequency === (frequency === 12 ? 'monthly' : frequency === 4 ? 'quarterly' : 'annual')))
      if (selected.length) {
        const chartGroups = groupCharts(selected, true)
        const overrides: NonNullable<ChartConfig['overrides']> = {}
        for (const group of chartGroups) {
          const { unit, frequency } = group.members[0]
          const saved = legacyDisplay?.charts[unit + '/' + (frequency === 'monthly' ? 12 : frequency === 'quarterly' ? 4 : 1)]
          if (saved === 'area' || saved === 'line' || saved === 'bar' || saved === 'pie') overrides[group.key] = saved
        }
        setConfig(current => ({ ...current, selected: selected.map(item => item.ref), overrides,
          kind: legacyDisplay?.mode ?? current.kind, filters: { ...current.filters, start: scope.start, end: scope.end } }))
      }
    } else if (first) setConfig(current => ({...current, selected:[first.ref]}))
    setInitialized(true)
  }, [series, candidates, initialized, scope, legacyDisplay])

  const chosen = useMemo(() => {
    const wanted = new Set(config.selected.map(refKey))
    return (series ?? []).filter(item => wanted.has(refKey(item.ref)))
  }, [series,config.selected])
  const filtered = useMemo(() => filterSeries(chosen,config.filters), [chosen,config.filters])
  const groups = useMemo(() => groupCharts(filtered,config.compare), [filtered,config.compare])
  const domain = useMemo(() => observationDomain(filtered), [filtered])
  const privateSelection = config.selected.some(ref => catalog.some(item => ref.datasetId === item.id && item.private))
  const chartLabel = (kind: ChartKind | 'pie') => ({
    line: t('折线图', 'Line chart'), bar: t('柱状图', 'Bar chart'),
    area: t('面积图', 'Area chart'), pie: t('产业构成图', 'Industry composition'),
  })[kind]
  const valid = parseRange(config.filters).valid
  const frequencyName = (freq: Frequency) => ({
    annual:t('年度','Annual'), quarterly:t('季度','Quarterly'), monthly:t('月度','Monthly'),
  })[freq]
  const updateFilter = <K extends keyof Filters>(field: K, value: Filters[K]) =>
    setConfig(current => ({...current,filters:{...current.filters,[field]:value}}))

  function toggle(item: VisualSeries) {
    const key = refKey(item.ref)
    setConfig(current => ({...current,selected: current.selected.some(ref=>refKey(ref)===key)
      ? current.selected.filter(ref=>refKey(ref)!==key) : [...current.selected,item.ref]}))
  }

  async function saveCurrent() {
    const result = await save(name,config)
    if (result) {
      setSavedName(result.name)
      setNotice(t('模板已保存。','Template saved.'))
    }
  }

  return <section className="desktop-page space-y-5">
    <header>
      <h1 className="desktop-page-title">{t('可视化中心','Visualization')}</h1>
      <p className="mt-2 text-sm text-muted">{t('为同一时间范围配置多个图表，逐期核对数据来源。','Explore multiple charts over one range and inspect each release.')}</p>
    </header>
    <section className="desktop-panel p-4" aria-label={t('全局筛选','Global filters')}>
      <h2 className="mb-3 font-semibold">{t('全局筛选','Global filters')}</h2>
      <div className="visual-fields">
        <label>{t('起始期次','Start period')}<input placeholder="2015" value={config.filters.start} onChange={event=>updateFilter('start',event.target.value.trim())}/></label>
        <label>{t('结束期次','End period')}<input placeholder="2025-Q4" value={config.filters.end} onChange={event=>updateFilter('end',event.target.value.trim())}/></label>
        <label>{t('地区','Region')}<select value={config.filters.region} onChange={event=>updateFilter('region',event.target.value)}>
          <option value="">{t('全部','All')}</option>{[...new Set([...chosen.map(item=>item.region),config.filters.region])].filter(Boolean).map(value=><option key={value}>{value}</option>)}
        </select></label>
        <label>{t('数据频率','Frequency')}<select value={config.filters.frequency} onChange={event=>updateFilter('frequency',event.target.value as Filters['frequency'])}>
          <option value="">{t('全部','All')}</option>{frequencies.map(value=><option key={value} value={value}>{frequencyName(value)}</option>)}
        </select></label>
        <label>{t('数据来源','Source')}<select value={config.filters.source} onChange={event=>updateFilter('source',event.target.value)}>
          <option value="">{t('全部','All')}</option>{[...new Set([...chosen.map(item=>item.source),config.filters.source])].filter(Boolean).map(value=><option key={value}>{value}</option>)}
        </select></label>
      </div>
      <p className="mt-2 text-xs text-muted">{t('期次格式：2025、2025-Q4 或 2025-12。','Period formats: 2025, 2025-Q4 or 2025-12.')}</p>
      {!valid && <p role="alert" className="mt-2 text-sm text-neg">{t('请检查期次格式及先后顺序。','Check the period format and order.')}</p>}
      <label className="mt-4 block text-sm">{t('指标目录','Indicator catalog')} <select value={dataset ?? ''} onChange={event=>setDataset(Number(event.target.value))}>
        {catalog.map(item=><option key={item.id} value={item.id}>{item.title} · v{item.id}</option>)}
      </select></label>
      <div className="visual-indicators mt-2">
        {candidates.map(item=><label key={refKey(item.ref)} title={item.method}>
          <input type="checkbox" checked={config.selected.some(ref=>refKey(ref)===refKey(item.ref))} onChange={()=>toggle(item)}/>
          <span>{item.name}<small className="block text-muted">{item.unit} · {item.region} · {frequencyName(item.frequency)}</small></span>
        </label>)}
      </div>
      {chosen.length>0 && <div className="mt-3 flex flex-wrap gap-2" aria-label={t('已选指标','Selected indicators')}>
        {chosen.map(item=><button key={refKey(item.ref)} type="button" className="desktop-action bg-raised" onClick={()=>toggle(item)}>{item.name} · v{item.ref.datasetId} ×</button>)}
      </div>}
      {series && !loading && chosen.length<config.selected.length && <p role="status" className="mt-2 text-sm text-muted">{t('部分版本中的指标已不可用。','Some saved indicator versions are unavailable.')}</p>}
    </section>

    <section className="desktop-panel p-4" aria-label={t('图表配置','Chart configuration')}>
      <h2 className="mb-3 font-semibold">{t('图表配置','Chart configuration')}</h2>
      <div className="visual-fields">
        <label>{t('图型','Chart type')}<select value={config.kind} onChange={event=>setConfig({...config,kind:event.target.value as ChartConfig['kind'],overrides:{}})}>
          {([...kinds, 'pie'] as const).map(kind => <option key={kind} value={kind}>{chartLabel(kind)}</option>)}
        </select></label>
        <label>{t('布局','Layout')}<select value={config.layout} onChange={event=>setConfig({...config,layout:event.target.value as ChartConfig['layout']})}>
          <option value="grid">{t('网格','Grid')}</option><option value="stack">{t('单列','Single column')}</option>
        </select></label>
        <label><span>{t('比较','Comparison')}</span><span><input type="checkbox" checked={config.compare} onChange={event=>setConfig({...config,compare:event.target.checked})}/> {t('合并同单位、同频率、同口径的序列','Combine compatible series')}</span></label>
        <label><span>{t('图例','Legend')}</span><span><input type="checkbox" checked={config.legend} onChange={event=>setConfig({...config,legend:event.target.checked})}/> {t('显示图例','Show legend')}</span></label>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="visual-field">{t('图表模板','Chart templates')}<select value={savedName} onChange={event=>{setSavedName(event.target.value);setNotice('')}}>
          <option value="">{t('选择模板','Select template')}</option>{templates.map(item=><option key={item.name}>{item.name}</option>)}
        </select></label>
        <button type="button" className="desktop-action" disabled={!savedName || busy} onClick={()=>{
          const item=templates.find(template=>template.name===savedName)
          if (!item) return
          setInitialized(true);setConfig(item.config);setDataset(item.config.selected[0]?.datasetId ?? defaultId)
          setName(item.name);setNotice(t('模板已加载。','Template loaded.'))
        }}>{t('加载模板','Load template')}</button>
        <label className="visual-field">{t('模板名称','Template name')}<input value={name} maxLength={80} onChange={event=>{setName(event.target.value);setNotice('')}}/></label>
        <button type="button" className="desktop-action bg-raised" disabled={!valid || !name.trim() || busy || privateSelection} onClick={()=>void saveCurrent()}>
          {templates.some(item=>item.name===name.trim()) ? t('更新模板','Update template') : t('保存模板','Save template')}
        </button>
      </div>
      {privateSelection && <p className="mt-2 text-sm">{t('私有数据组合可在账号中保存为仪表盘。', 'Save private data combinations as dashboards in your account.')}</p>}
      {account && <ArchiveForm kinds={['仪表盘']} disabled={task.pending || !valid || !chosen.length} onSave={(kind, title) => void task.run(async () => {
        await desktop.saveItem(kind, title, null, '', config)
        onArchive(config)
        task.setNotice(t('仪表盘已保存。', 'Dashboard saved.'))
      })} />}
      <Feedback task={task} />
      {notice && <p role="status" className="mt-2 text-sm text-muted">{notice}</p>}
      {templateError && <p role="alert" className="mt-2 text-sm text-neg">{templateError}</p>}
    </section>

    {loading && series && <p role="status" className="text-sm text-muted">{t("正在读取所选版本…","Reading selected versions…")}</p>}
    {error ? <ChartState error message={error} action={<button className="desktop-action" onClick={retry}>{t('重试','Retry')}</button>}/> :
      !series ? <ChartState message={t('正在读取观测…','Loading observations…')}/> :
      !valid || !groups.length ? <ChartState message={t('当前筛选没有可显示的序列。','No series match these filters.')}/> :
      config.kind === 'pie' ? <CompositionPanel series={filtered} legend={config.legend} /> :
      <div className={'grid gap-4 ' + (config.layout==='grid' && groups.length>1 ? 'xl:grid-cols-2' : '')}>
        {groups.map(group => <ChartPanel key={group.key} series={group.members} domain={domain}
          kind={config.overrides?.[group.key] ?? config.kind} legend={config.legend}
          chooseKind={kind => setConfig(current => ({ ...current, overrides: { ...current.overrides, [group.key]: kind } }))}
          chartLabel={chartLabel} />)}
      </div>}
  </section>
}

function ChartPanel({series,domain,kind,legend,chooseKind,chartLabel}: {
  series: VisualSeries[]; domain?: {start:number;end:number}; kind:ChartConfig['kind']; legend:boolean
  chooseKind: (kind: ChartConfig['kind']) => void; chartLabel: (kind: ChartConfig['kind']) => string
}) {
  const {t} = useLanguage()
  const [picked,setPicked] = useState<{ref:string; period:string}>()
  const points = useMemo(()=>series.map(item=>item.rows.map(row=>({period:row.period,value:String(row.value)}))),[series])
  const names = useMemo(()=>series.map(item=>series.filter(peer=>peer.name===item.name).length>1
    ? item.name + ' · ' + item.region + ' · v' + item.ref.datasetId : item.name),[series])
  const comparisons = useMemo(()=>names.slice(1).map((name,index)=>({name,points:points[index+1]})),[names,points])
  const select = useCallback((period:string,index:number)=>{
    if (series[index]) setPicked({ref:refKey(series[index].ref),period})
  },[series])
  const active = series.find(item=>refKey(item.ref)===picked?.ref)
  const row = active?.rows.find(item=>item.period===picked?.period)
  const primary = series[0]
  return <article className="desktop-panel desktop-chart-panel min-w-0" data-visual-chart={kind} data-series-count={series.length}>
    <h2 className="text-lg font-semibold">{series.length===1 ? primary.name : t('同口径指标比较','Comparable indicators')}</h2>
    <p className="mt-1 text-sm text-muted">{primary.unit} · {primary.frequency==='annual' ? t('年度','Annual') : primary.frequency==='quarterly' ? t('季度','Quarterly') : t('月度','Monthly')}</p>
    <label className="visual-field">{t('此图样式', 'This panel style')}<select value={kind} onChange={event => chooseKind(event.target.value as ChartConfig['kind'])}>
      {([...kinds, 'pie'] as const).map(value => <option key={value} value={value}>{chartLabel(value)}</option>)}
    </select></label>
    {kind === 'pie' ? <CompositionPanel series={series} legend={legend} /> : <Suspense fallback={<ChartState message={t('正在加载图表…','Loading chart…')}/>}>
      <SeriesChart kind={kind} unit={primary.unit} name={names[0]} points={points[0]}
        comparisons={comparisons.length ? comparisons : undefined} showLegend={legend} domain={domain} onPeriodSelect={select}/>
    </Suspense>}
    {series.map((item,index)=><details key={refKey(item.ref)} className="mt-2 border-t border-line pt-2 text-sm">
      <summary>{names[index]} · v{item.ref.datasetId} · {item.source}</summary>
      <p className="my-2 text-muted">{item.method || t('暂无口径说明。','No methodology available.')}</p>
      <label className="visual-field">{t('查看逐期证据','Inspect observation')}<select value={active===item ? picked?.period ?? '' : ''} onChange={event=>event.target.value ? select(event.target.value,index) : setPicked(undefined)}>
        <option value="">{t('选择期次','Select period')}</option>{item.rows.map(data=><option key={data.period} value={data.period}>{data.period} · {data.value}</option>)}
      </select></label>
    </details>)}
    {row && active && <ObservationEvidence row={row} version={active.ref.datasetId}/>}
  </article>
}

function ObservationEvidence({row,version}: {row:Observation;version:number}) {
  const {t} = useLanguage()
  return <aside className="desktop-evidence mt-3 text-sm" aria-label={t('来源证据','Source evidence')}>
    <p className="font-semibold">{row.name} · {row.period} · {row.value} {row.unit}</p>
    <p className="mt-1">{row.source} · {row.date} · v{version}</p>
    <p className="mt-1 text-muted">{row.method}</p>
    {/^https?:\/\//.test(row.url) && <a className="mt-2 inline-block text-brand-text underline" href={row.url} target="_blank" rel="noreferrer">{t('打开原表','Open original release')}</a>}
  </aside>
}


function CompositionPanel({ series, legend }: { series: VisualSeries[]; legend: boolean }) {
  const { t } = useLanguage()
  const [pickedPeriod, setPickedPeriod] = useState('')
  const [selectedCode, setSelectedCode] = useState('')
  const first = series[0]?.rows[0]
  const valid = first && series.length === 3 &&
    new Set(series.map(item => item.rows[0]?.code)).size === 3 &&
    series.every(item => item.ref.datasetId === series[0].ref.datasetId && item.unit === first.unit &&
      item.region === first.region && item.rows[0]?.kind === 'level' &&
      ['primary', 'secondary', 'tertiary'].includes(item.rows[0].code))
  const byPeriod = useMemo(() => {
    const periods = new Map<string, Observation[]>()
    if (!valid) return periods
    for (const item of series) for (const row of item.rows) {
      const rows = periods.get(row.period) ?? []
      rows.push(row)
      periods.set(row.period, rows)
    }
    for (const [period, rows] of periods) {
      if (rows.length !== 3 || rows.some(row => row.value < 0 || !row.url || row.url !== rows[0].url) ||
        rows.reduce((sum, row) => sum + row.value, 0) <= 0) periods.delete(period)
    }
    return periods
  }, [series, valid])
  const periods = [...byPeriod.keys()].sort().reverse()
  const period = byPeriod.has(pickedPeriod) ? pickedPeriod : periods[0]
  const rows = byPeriod.get(period)
  const selected = rows?.find(row => row.code === selectedCode)
  if (!rows) return <ChartState message={t('请选择同一版本、同一期原表的第一、第二、第三产业增加值。', 'Select all three industries from the same published version and period.')} />
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  return <article className="desktop-panel desktop-chart-panel" data-visual-chart="pie">
    <h2>{t('第一、第二和第三产业构成', 'Composition by industry')}</h2>
    <label className="visual-field">{t('构成图期次', 'Composition period')}<select value={period} onChange={event => setPickedPeriod(event.target.value)}>
      {periods.map(value => <option key={value}>{value}</option>)}
    </select></label>
    <Suspense fallback={<ChartState message={t('正在加载图表…', 'Loading chart…')} />}>
      <CompositionChart rows={rows} legend={legend} onSelect={index => setSelectedCode(rows[index].code)} />
    </Suspense>
    <div className="desktop-tools">{rows.map(row => <Action key={row.code} onClick={() => setSelectedCode(row.code)}>
      {row.name} · {(100 * row.value / total).toFixed(1)}%
    </Action>)}</div>
    {selected && <Evidence row={selected} version={series[0].ref.datasetId} />}
  </article>
}
