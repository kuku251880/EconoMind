import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useLanguage } from '../i18n'
import { desktop } from '../services/desktop'
import type { Dataset, ForecastResult, LocalAccount, Observation, ResearchPlan, ResearchResult, SeriesKey, Snapshot } from '../services/types'
import { Action, amount, ArchiveForm, Evidence, Feedback, message, Panel, researchKey, useDesktopTask } from './desktopControls'

const SeriesChart = lazy(() => import('../SeriesChart'))

export function ResearchScope({ catalog, plan, defaultDataset, apply, account }: {
  catalog: Dataset[]; plan: ResearchPlan | null; defaultDataset?: number
  apply: (plan: ResearchPlan) => void; account: LocalAccount | null
}) {
  const { t } = useLanguage()
  const task = useDesktopTask()
  const [dataset, setDataset] = useState<number>()
  const id = dataset ?? defaultDataset ?? plan?.series[0]?.[0] ?? catalog[0]?.id
  const [snapshot, setSnapshot] = useState<{ id: number; data?: Snapshot; error?: string }>()
  const [draft, setDraft] = useState<ResearchPlan>(() => plan ?? { series: [], start: '', end: '' })
  const [result, setResult] = useState<ResearchResult>()
  const [analysisError, setAnalysisError] = useState('')
  useEffect(() => {
    if (!plan) return
    let active = true
    desktop.analysis(plan).then(data => {
      if (active) { setResult(data); setAnalysisError('') }
    }, error => { if (active) setAnalysisError(message(error)) })
    return () => { active = false }
  }, [plan])
  useEffect(() => {
    if (!id) return
    let active = true
    desktop.snapshot(id).then(data => { if (active) setSnapshot({ id, data }) },
      error => { if (active) setSnapshot({ id, error: message(error) }) })
    return () => { active = false }
  }, [id])
  const options = useMemo(() => {
    const unique = new Map<string, { name: string; key: SeriesKey }>()
    if (snapshot?.id !== id) return unique
    for (const row of snapshot?.data?.rows ?? []) {
      const key = researchKey(row)
      unique.set(JSON.stringify(key), { key, name: row.name })
    }
    return unique
  }, [snapshot, id])
  const chosen = new Set(draft.series.map(ref => JSON.stringify(ref)))
  return <Panel title={t('多指标分析与研究范围', 'Multi-series analysis and research scope')}>
    <Feedback task={task} />
    {analysisError && <p role="alert">{analysisError}</p>}
    <form className="desktop-form" onSubmit={event => {
      event.preventDefault()
      void task.run(async () => {
        const data = await desktop.analysis(draft)
        apply(draft)
        setResult(data)
      })
    }}>
      <div className="desktop-form-columns">
        <label>{t('比较数据集', 'Comparison dataset')}<select value={id ?? ''} onChange={event => setDataset(Number(event.target.value))}>
          {catalog.map(item => <option key={item.id} value={item.id}>{item.title} · v{item.id}</option>)}
        </select></label>
        <label>{t('开始期次', 'From period')}<input value={draft.start} maxLength={7} placeholder="2023-Q1" onChange={event => setDraft({ ...draft, start: event.target.value.trim() })} /></label>
        <label>{t('结束期次', 'Through period')}<input value={draft.end} maxLength={7} placeholder="2026-Q3" onChange={event => setDraft({ ...draft, end: event.target.value.trim() })} /></label>
      </div>
      {snapshot?.id === id && snapshot?.error && <p role="alert">{snapshot.error}</p>}
      <fieldset className="desktop-fieldset">
        <legend>{t('选择序列', 'Select series')} · {chosen.size} / 6</legend>
        <div className="visual-indicators">
          {id && [...options.entries()].map(([key, option]) => {
            const ref: [number, SeriesKey] = [id, option.key]
            const encoded = JSON.stringify(ref)
            const checked = chosen.has(encoded)
            return <label key={key} className="desktop-check">
              <input type="checkbox" checked={checked} disabled={!checked && chosen.size >= 6} onChange={() => setDraft({
                ...draft, series: checked ? draft.series.filter(item => JSON.stringify(item) !== encoded) : [...draft.series, ref],
              })} />
              <span>{option.name} <small>{option.key[1]} · {option.key[2]} · {option.key[3]} / {t('年', 'year')}</small></span>
            </label>
          })}
        </div>
      </fieldset>
      <div className="desktop-tools">
        {draft.series.map(ref => <Action key={JSON.stringify(ref)} onClick={() => setDraft({
          ...draft, series: draft.series.filter(item => item !== ref),
        })}>{ref[1][0]} · v{ref[0]} ×</Action>)}
      </div>
      <div className="desktop-tools"><Action type="submit" disabled={task.pending || !draft.series.length}>{t('应用研究范围', 'Apply research scope')}</Action></div>
    </form>
    {result && <>
      <p>{result.series.length} {t('个序列', 'series')} · {result.series.reduce((sum, item) => sum + item.rows.length, 0)} {t('条观测', 'observations')}</p>
      <AnalysisTrend data={result} />
      <ResearchObservations data={result} growth />
    </>}
    {account && plan && <ArchiveForm kinds={['方案', '收藏']} disabled={task.pending} onSave={(kind, title) => void task.run(async () => {
      await desktop.saveItem(kind, title, plan, '', null)
      task.setNotice(t('已存入用户中心。', 'Saved to your account.'))
    })} />}
    <div className="desktop-tools">
      <NavLink to="/visualization?scope=1">{t('图表化当前范围', 'Visualize current scope')}</NavLink>
      <NavLink to="/assistant">{t('AI 研究助手', 'AI research assistant')}</NavLink>
      <NavLink to="/forecast">{t('预测中心', 'Forecasting')}</NavLink>
      <NavLink to="/reports">{t('研究报告', 'Research reports')}</NavLink>
    </div>
  </Panel>
}

type ResearchProps = {
  plan: ResearchPlan | null; account: LocalAccount | null; notes: string
  appendNote: (question: string, answer: string) => void
}

export default function DesktopResearch({ mode, plan, account, notes, appendNote }: ResearchProps & { mode: 'assistant' | 'forecast' | 'reports' }) {
  const { t, language } = useLanguage()
  const task = useDesktopTask()
  const [attempt, setAttempt] = useState(0)
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<{ analysis: ResearchResult; predictions?: ForecastResult[] }>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!plan) return
    let active = true
    const predictions = mode === 'forecast' ? desktop.forecast(plan) : Promise.resolve(undefined)
    Promise.all([desktop.analysis(plan), predictions]).then(([analysis, predictions]) => {
      if (active) { setResult({ analysis, predictions }); setError('') }
    }, failure => { if (active) setError(message(failure)) })
    return () => { active = false }
  }, [plan, mode, attempt])
  const title = { assistant: t('AI 研究助手', 'AI research assistant'), forecast: t('预测中心', 'Forecasting'),
    reports: t('研究报告', 'Research reports') }[mode]
  const ask = (prompt: string, remote: boolean) => {
    if (!plan) return
    void task.run(async () => {
      const answer = remote ? await desktop.ask(plan, prompt) : await desktop.localQuery(plan, prompt, language === 'en')
      appendNote(prompt, answer)
      setQuestion('')
    })
  }
  return <section className="desktop-page">
    <h1 className="desktop-page-title">{title}</h1>
    <div className="desktop-tools"><NavLink to="/analysis">{t('调整研究范围', 'Change research scope')}</NavLink></div>
    <Feedback task={task} />
    {!plan && <p>{t('请在经济分析中选择数据和指标。', 'Select data and indicators in economic analysis.')}</p>}
    {error && <div role="alert"><p>{error}</p><Action onClick={() => { setError(''); setAttempt(attempt + 1) }}>{t('重试', 'Retry')}</Action></div>}
    {plan && !result && !error && <p role="status">{t('正在读取研究范围…', 'Loading research scope…')}</p>}
    {plan && result && mode === 'assistant' && <div className="desktop-feature-grid">
      <Panel title={t('研究资料', 'Research material')}>
        <ScopeList data={result.analysis} />
        <p>{t('DeepSeek 接收问题及所选公开观测。私人数据可在本地查询。', 'DeepSeek receives questions and selected public observations. Private data supports local queries.')}</p>
        <NavLink to="/reports">{t('用研究笔记生成报告', 'Create a report with these notes')}</NavLink>
      </Panel>
      <Panel title={t('研究对话', 'Research conversation')}>
        {notes && <pre className="desktop-prose">{notes}</pre>}
        <form className="desktop-form" onSubmit={event => { event.preventDefault(); ask(question, false) }}>
          <label>{t('研究问题', 'Research question')}<textarea value={question} maxLength={4000} rows={3} required
            onChange={event => setQuestion(event.target.value)} /></label>
          <div className="desktop-tools">
            <Action type="submit" disabled={!question.trim() || task.pending}>{t('本地查询', 'Local query')}</Action>
            <Action disabled={!question.trim() || task.pending} onClick={() => ask(question, true)}>{t('询问 DeepSeek', 'Ask DeepSeek')}</Action>
          </div>
        </form>
      </Panel>
    </div>}
    {result?.predictions && mode === 'forecast' && <ForecastView analysis={result.analysis} forecasts={result.predictions} />}
    {plan && result && mode === 'reports' && <div className="desktop-feature-grid">
      <Panel title={t('报告正文', 'Report draft')}>
        <div className="desktop-tools">
          <Action disabled={task.pending} onClick={() => ask(t('请根据所选公开观测生成带引用的研究报告，说明历史趋势、关键变化和数据局限。', 'Draft a cited report about historical trends, key changes and data limitations.'), true)}>{t('AI 报告草稿', 'AI report draft')}</Action>
          <NavLink to="/assistant">{t('研究笔记', 'Research notes')}</NavLink>
        </div>
        <pre className="desktop-prose">{result.analysis.summary}{notes && '\n\n' + notes}</pre>
        {account ? <ArchiveForm kinds={['报告']} disabled={task.pending} onSave={(kind, title) => void task.run(async () => {
          await desktop.saveItem(kind, title, plan, notes, null)
          task.setNotice(t('报告已归档。', 'Report archived.'))
        })} /> : <NavLink to="/account">{t('登录以归档报告', 'Sign in to archive reports')}</NavLink>}
      </Panel>
      <Panel title={t('引用与导出', 'Citations and export')}>
        <div className="desktop-tools">
          {([['pdf', 'PDF'], ['xlsx', 'Excel'], ['csv', 'CSV']] as const).map(([ext, name]) =>
            <Action key={ext} disabled={task.pending} onClick={() => void task.run(async () => {
              if (await desktop.exportReport(ext, plan, notes)) task.setNotice(t('文件已导出。', 'File exported.'))
            })}>{name}</Action>)}
        </div>
        <ResearchObservations data={result.analysis} />
      </Panel>
    </div>}
  </section>
}

function ScopeList({ data }: { data: ResearchResult }) {
  return <ul className="desktop-catalog-list">{data.series.map(item => <li key={item.title}>
    <strong>{item.title}</strong><p>{item.rows[0].period} – {item.rows.at(-1)?.period} · {item.rows.length}</p>
  </li>)}</ul>
}

function AnalysisTrend({ data }: { data: ResearchResult }) {
  const { t } = useLanguage()
  const [title, setTitle] = useState('')
  const [period, setPeriod] = useState('')
  const series = data.series.find(item => item.title === title) ?? data.series[0]
  const points = useMemo(() => series.rows.map(row => ({ period: row.period, value: String(row.value) })), [series])
  const selected = series.rows.find(row => row.period === period)
  return <>
    <label className="desktop-form">{t('分析走势', 'Analysis trend')}<select value={series.title} onChange={event => {
      setTitle(event.target.value)
      setPeriod('')
    }}>
      {data.series.map(item => <option key={item.title}>{item.title}</option>)}
    </select></label>
    <Suspense fallback={<p role="status">{t('正在加载图表…', 'Loading chart…')}</p>}>
      <SeriesChart name={series.rows[0].name} unit={series.rows[0].unit} kind="line" points={points}
        onPeriodSelect={setPeriod} />
    </Suspense>
    {selected && <Evidence row={selected} version={series.datasetId} />}
  </>
}

function ResearchObservations({ data, growth = false }: { data: ResearchResult; growth?: boolean }) {
  return <div>{data.series.map((item, index) =>
    <ResearchObservationTable key={item.title} item={item} growth={growth} expanded={index === 0} />)}</div>
}

function ResearchObservationTable({ item, growth, expanded }: {
  item: ResearchResult['series'][number]; growth: boolean; expanded: boolean
}) {
  const { t } = useLanguage()
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState('')
  const evidence = item.rows.find(row => row.period === picked)
  const pages = Math.ceil(item.rows.length / 40)
  const currentPage = Math.min(page, pages - 1)
  return <details className="desktop-topic" open={expanded || undefined}>
    <summary>{item.title}</summary>
    {evidence && <Evidence row={evidence} version={item.datasetId} />}
    <div className="desktop-scroll overflow-x-auto"><table className="w-full text-sm">
      <thead><tr><th scope="col">{t('期次', 'Period')}</th><th scope="col">{t('观测值', 'Observation')}</th>
        {growth && <><th scope="col">{t('同比', 'YoY')} %</th><th scope="col">{t('环比', 'PoP')} %</th></>}
        <th scope="col">{t('来源', 'Source')}</th></tr></thead>
      <tbody>{item.rows.slice(currentPage * 40, (currentPage + 1) * 40).map(row => <tr key={row.period}>
        <th scope="row">{row.period}</th><td>{amount.format(row.value)} {row.unit}</td>
        {growth && <><td>{numeric(row.yoy)}</td><td>{numeric(row.pop)}</td></>}
        <td><Action onClick={() => setPicked(row.period)}>{row.source}</Action></td>
      </tr>)}</tbody>
    </table></div>
    {pages > 1 && <div className="desktop-tools">
      <Action disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{t('上一页', 'Previous')}</Action>
      <span>{currentPage + 1} / {pages}</span>
      <Action disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>{t('下一页', 'Next')}</Action>
    </div>}
  </details>
}

const numeric = (value: number | null) => value === null ? '—' : amount.format(value)

function ForecastView({ analysis, forecasts }: { analysis: ResearchResult; forecasts: ForecastResult[] }) {
  const { t } = useLanguage()
  const [selected, setSelected] = useState(0)
  const [evidence, setEvidence] = useState<Observation>()
  const item = analysis.series[selected]
  const [backtest, errors, next, estimates] = forecasts[selected]
  const models = [t('上期值基线', 'Last-value baseline'), t('四期线性趋势', 'Four-period linear trend')]
  const observed = item.rows.map(row => ({ period: row.period, value: String(row.value) }))
  const comparisons = models.map((name, index) => ({
    name, points: [
      ...backtest.map(point => ({ period: point[0], value: String(point[index === 0 ? 2 : 3]) })),
      ...(estimates ? [{ period: next, value: String(estimates[index]) }] : []),
    ],
  }))
  const select = (period: string) => setEvidence(item.rows.find(row => row.period === period))
  return <div className="desktop-feature-grid">
    <Panel title={t('模型与回测', 'Models and backtest')}>
      <label className="desktop-form">{t('预测序列', 'Forecast series')}<select value={selected} onChange={event => { setSelected(Number(event.target.value)); setEvidence(undefined) }}>
        {analysis.series.map((series, index) => <option key={series.title} value={index}>{series.title}</option>)}
      </select></label>
      <p>{backtest.length} {t('个同批回测点', 'shared backtest targets')}</p>
      {errors.map(([mae, rmse], index) => <p key={models[index]}>{models[index]} · MAE {numeric(mae)} · RMSE {numeric(rmse)}</p>)}
      <p>{next} · {estimates ? estimates.map((value, index) => models[index] + ' ' + numeric(value)).join(' · ') + ' ' + item.rows[0].unit
        : t('最近连续四期不足，无法预测。', 'Four consecutive observations are needed for a forecast.')}</p>
      {!!backtest.length && <div className="desktop-scroll overflow-x-auto"><table className="w-full text-sm">
        <thead><tr>{[t('期次', 'Period'), t('实际', 'Actual'), ...models].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{backtest.map(([period, ...values]) => <tr key={period}><th scope="row"><Action onClick={() => select(period)}>{period}</Action></th>
          {values.map((value, index) => <td key={index}>{numeric(value)}</td>)}</tr>)}</tbody>
      </table></div>}
    </Panel>
    <Panel title={t('预测走势', 'Forecast chart')}>
      <Suspense fallback={<p role="status">{t('正在加载图表…', 'Loading chart…')}</p>}>
        <SeriesChart name={t('实际', 'Actual')} kind="line" unit={item.rows[0].unit} points={observed}
          comparisons={comparisons} showLegend onPeriodSelect={(period, index) => { if (index === 0) select(period) }} />
      </Suspense>
      {evidence && <Evidence row={evidence} version={item.datasetId} />}
    </Panel>
  </div>
}
