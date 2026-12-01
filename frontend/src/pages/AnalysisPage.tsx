import { Suspense, lazy, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage, fetchSeries } from '../api'
import type { Filters, IndicatorCode, IndicatorSeries } from '../api'
import { displayUnit, indicatorLabels, useLanguage } from '../i18n'
import type { UiText } from '../i18n'
import { isPriceCode } from '../prices'
import { retailBasis } from '../retail'
import { ComparisonPanel } from '../ComparisonPanel'
import { PriceAnalysis } from '../PriceAnalysis'
import { RetailAnalysis } from '../RetailAnalysis'
import { ForecastPanel } from '../ForecastPanel'
import { ResearchPanel } from '../ResearchPanel'
import { Page, PageHeader, EmptyState } from '../ui/Layout'
import { Field, Select, TextInput } from '../ui/Field'
import { Button, ButtonLink } from '../ui/Button'
import { ScopeBar } from '../ui/ScopeBar'
import { useWorkspace } from '../app/WorkspaceContext'
import { formatPercent } from '../lib/format'

const SeriesChart = lazy(() => import('../SeriesChart'))
const monthPattern = '(?!0000)[0-9]{4}-(0[1-9]|1[0-2])'
const periodPattern = '(?!0000)[0-9]{4}-Q[1-4]'

type QueryResult =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: UiText }
  | { status: 'ready'; series: IndicatorSeries }

function observationValue(value: string) {
  return value.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
}

function percent(value: string | null) {
  return value === null ? '—' : formatPercent(Number(value))
}

/** Summary table, trend and per-quarter detail for a single indicator. */
function Results({ series }: { series: IndicatorSeries }) {
  const { t } = useLanguage()
  const name = t(...indicatorLabels[series.code])
  const unit = displayUnit(series.unit, t)
  const releases = series.version_id ? series.releases : undefined
  const nominal = !!series.version_id
  const yoy = nominal ? t('名义同比', 'Nominal year over year') : t('同比', 'Year over year')
  const qoq = nominal ? t('名义环比（未季调）', 'Nominal quarter over quarter (unadjusted)') : t('环比', 'Quarter over quarter')
  const trendTitle = t(`${name}趋势`, `${name} trend`)
  const latest = series.points.at(-1)
  if (!latest) {
    return (
      <div className="rounded-lg border border-line bg-card px-5 py-6 text-[13px] text-muted" role="status">
        {t('这个季度范围内没有观测值。请调整筛选条件。', 'No observations in this range. Adjust the quarter filters.')}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <section className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3" aria-label={t(`${latest.period} 指标摘要`, `${latest.period} indicator summary`)}>
        {[
          { label: t('最新观测值', 'Latest value'), value: observationValue(latest.value), unit },
          { label: yoy, value: percent(latest.yoy_percent), unit: '' },
          { label: qoq, value: percent(latest.qoq_percent), unit: '' },
        ].map(({ label, value, unit: suffix }) => (
          <div key={label} className="bg-card p-4">
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted">
              <span>{label}</span>
              <span className="eco-num">{latest.period}</span>
            </div>
            <div className="mt-2.5 break-all text-[22px] font-semibold leading-none tracking-[-0.02em] text-text">
              {value} <span className="text-[11.5px] font-normal text-muted">{suffix}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-lg border border-line bg-card" aria-labelledby="trend-title">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-2 pt-4">
          <div>
            <h2 id="trend-title" className="text-[15px] font-semibold tracking-[-0.01em]">{trendTitle}</h2>
            <p className="mt-1 text-[12px] text-muted">{t('季度数据', 'Quarterly data')} · {unit}</p>
          </div>
          <span className="rounded-sm bg-brand-soft px-2 py-1 text-[10.5px] font-medium text-brand-text">{t('季度', 'Quarterly')}</span>
        </div>
        <Suspense fallback={<p className="px-5 py-6 text-[13px] text-muted" role="status">{t('正在加载趋势图…', 'Loading trend chart…')}</p>}>
          <SeriesChart points={series.points} unit={unit} name={name} label={trendTitle} />
        </Suspense>
        <p className="border-t border-line px-5 py-3 text-[11.5px] leading-relaxed text-muted">
          {t('数据来源', 'Source')} · {series.source}
        </p>
      </section>

      <section className="overflow-hidden rounded-lg border border-line bg-card" aria-labelledby="table-title">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-2 pt-4">
          <h2 id="table-title" className="text-[15px] font-semibold tracking-[-0.01em]">{t('季度明细', 'Quarterly observations')}</h2>
          <span className="text-[12px] text-muted">{t(`${series.points.length} 条观测值`, `${series.points.length} observations`)}</span>
        </div>
        <div className="overflow-x-auto">
          <table aria-label={t('季度明细', 'Quarterly observations')}>
            <thead>
              <tr>{[t('季度', 'Quarter'), t(`观测值（${unit}）`, `Value (${unit})`), yoy, qoq].map(label => <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>
              {series.points.map(point => {
                const original = releases?.find(release => release.period === point.period)
                return (
                  <tr key={point.period}>
                    <th scope="row">
                      {nominal && original ? (
                        <a
                          className="underline"
                          href={original.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={t(`${point.period} 官方原表，发布于 ${original.date}`, `${point.period} official table, released ${original.date}`)}
                        >
                          {point.period}
                        </a>
                      ) : (
                        point.period
                      )}
                    </th>
                    <td>{observationValue(point.value)}</td>
                    <td>{percent(point.yoy_percent)}</td>
                    <td>{percent(point.qoq_percent)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-[11px] text-faint">{t('— 表示缺少基期数据或基期为零', '— means the comparison period is missing or its value is zero.')}</p>
      </section>
    </div>
  )
}

export function AnalysisPage() {
  const { t } = useLanguage()
  const { selection, draft, setDraft, filters, run } = useWorkspace()
  const [result, setResult] = useState<QueryResult>({ status: 'idle' })
  const [validation, setValidation] = useState(false)
  const monthly = isPriceCode(draft.code)

  useEffect(() => {
    if (!filters) return
    const controller = new AbortController()
    setResult({ status: 'loading' })
    fetchSeries(filters, controller.signal).then(
      series => {
        if (!controller.signal.aborted) setResult({ status: 'ready', series })
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ status: 'error', message: errorMessage(error) })
      },
    )
    return () => controller.abort()
  }, [filters])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.start > draft.end) {
      setValidation(true)
      return
    }
    setValidation(false)
    run({ ...draft })
  }

  return (
    <Page>
      <PageHeader
        title={t('经济分析', 'Economic analysis')}
        description={t(
          '同一组已选序列上查看同比、环比与结构占比；缺基期或零基期的期次显示为破折号，不做估算。',
          'Inspect growth, quarter-on-quarter change and shares on one selected series. Missing or zero bases show a dash rather than an estimate.',
        )}
      />

      <div className="pt-4">
        <ScopeBar />
      </div>

      {!selection || !filters ? (
        <div className="pt-8">
          <EmptyState
            title={t('选择要分析的数据集', 'Choose a dataset to analyze')}
            action={<ButtonLink to="/data" variant="secondary">{t('前往数据中心', 'Open the data center')}</ButtonLink>}
          >
            {t('可以打开导入记录中的数据集，也可以从内置目录导入样例。', 'Open a dataset from your import history, or import a sample from the catalog.')}
          </EmptyState>
        </div>
      ) : (
        <>
          <form
            className="mt-4 rounded-lg border border-line bg-card p-4"
            onSubmit={submit}
            aria-labelledby="query-title"
          >
            <h2 id="query-title" className="mb-3 text-[13.5px] font-semibold tracking-[-0.01em]">
              {t('分析范围', 'Analysis filters')}
            </h2>
            <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto]">
              <Field label={t('指标', 'Indicator')} htmlFor="indicator-code">
                <Select
                  id="indicator-code"
                  value={draft.code}
                  onChange={event => setDraft({ ...draft, code: event.target.value as IndicatorCode })}
                >
                  {selection.codes.map(code => (
                    <option key={code} value={code}>{t(...indicatorLabels[code])}</option>
                  ))}
                </Select>
              </Field>
              <Field label={monthly ? t('起始月份', 'Start month') : t('起始季度', 'Start quarter')} htmlFor="range-start">
                <TextInput
                  id="range-start"
                  required
                  spellCheck={false}
                  pattern={monthly ? monthPattern : periodPattern}
                  title={monthly ? '2025-01' : '2024-Q1'}
                  className="eco-num"
                  value={draft.start}
                  onChange={event => setDraft({ ...draft, start: event.target.value })}
                />
              </Field>
              <Field label={monthly ? t('结束月份', 'End month') : t('结束季度', 'End quarter')} htmlFor="range-end">
                <TextInput
                  id="range-end"
                  required
                  spellCheck={false}
                  pattern={monthly ? monthPattern : periodPattern}
                  title={monthly ? '2025-12' : '2025-Q1'}
                  className="eco-num"
                  value={draft.end}
                  onChange={event => setDraft({ ...draft, end: event.target.value })}
                />
              </Field>
              <Button type="submit" className="sm:justify-self-start lg:h-9">
                {t('查询指标', 'Search indicators')}
              </Button>
            </div>
            {validation && (
              <p className="mt-3 text-[12.5px] text-neg" role="alert">
                {t('起始时间须早于或等于结束时间。', 'The start must be on or before the end.')}
              </p>
            )}
          </form>

          <div className="mt-5">
            {result.status === 'loading' && (
              <p className="rounded-lg border border-line bg-card px-5 py-6 text-[13px] text-muted" role="status">
                {t('正在读取指标…', 'Loading indicators…')}
              </p>
            )}
            {result.status === 'error' && (
              <p className="rounded-lg border border-line bg-card px-5 py-6 text-[13px] text-neg" role="alert">
                {t(...result.message)}
              </p>
            )}
            {result.status === 'ready' && filters && (
              <>
                {/* Primary result first: the indicator the user asked for leads the page. */}
                {isPriceCode(filters.code) ? (
                  <PriceAnalysis key={'price-' + JSON.stringify(filters)} filters={filters} primary={result.series} />
                ) : retailBasis(filters.code) ? (
                  <RetailAnalysis key={'retail-' + JSON.stringify(filters)} filters={filters} primary={result.series} />
                ) : (
                  <Results series={result.series} />
                )}
                {!isPriceCode(filters.code) &&
                  !retailBasis(filters.code) &&
                  filters.code !== 'cpi' &&
                  selection.codes.some(code => code !== filters.code && code !== 'cpi' && !retailBasis(code)) && (
                    <div className="mt-5">
                      <ComparisonPanel key={'comparison-' + JSON.stringify(filters)} filters={filters} primary={result.series} codes={selection.codes} />
                    </div>
                  )}
                {!isPriceCode(filters.code) && retailBasis(filters.code) !== 'ytd' && !filters.code.startsWith('online_share_') && (
                  <ForecastPanel key={'forecast-' + JSON.stringify(filters)} filters={filters} />
                )}
                {!isPriceCode(filters.code) && (
                  <ResearchPanel
                    key={JSON.stringify(filters)}
                    filters={filters}
                    canCompare={!!selection?.codes.includes('gdp') && selection.codes.includes('cpi') && ['gdp', 'cpi'].includes(filters.code)}
                  />
                )}
              </>
            )}
          </div>
        </>
      )}
    </Page>
  )
}