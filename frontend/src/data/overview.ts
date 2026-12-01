import accounts from '../catalog/china-national-accounts.json'
import cpi from '../catalog/china-monthly-cpi.json'
import bulletin from '../catalog/china-annual-bulletin.json'
import { formatNumber, formatPercent, formatPoints, latestDate, percentChange } from '../lib/format'
import type { Bilingual } from '../lib/format'

/*
 * Read-only access layer for the home overview.
 *
 * Every figure is derived from a checked-in official snapshot. Nothing here is
 * invented: values either come from a release row or are arithmetic on rows of
 * the same release (nominal growth, index = 100 + official change, difference
 * between two annual points). The UI never parses JSON itself, so a future
 * server-side endpoint only needs to replace this module.
 */

interface Release {
  period: string
  date: string
  url: string
  gdp?: string
  primary?: string
  secondary?: string
  tertiary?: string
  info_services?: string
  cpi_yoy?: string
  cpi_mom?: string
  core_yoy?: string
  core_mom?: string
}

interface AnnualValue {
  name: string
  nameEn: string
  unit: string
  unitEn: string
  values: Record<string, string>
}

interface AnnualBulletin {
  publisher: string
  method: string
  releases: { year: string; date: string; url: string; title: string }[]
  series: Record<string, AnnualValue>
}

const annual = bulletin as unknown as AnnualBulletin
const quarterly = accounts as Release[]
const monthly = cpi as Release[]

export interface MetricDelta {
  /** Pre-formatted magnitude, sign included. */
  text: string
  label: Bilingual
}

export interface MetricSnapshot {
  id: string
  name: Bilingual
  unit: Bilingual
  value: string
  delta: MetricDelta | null
  period: Bilingual
  source: { label: Bilingual; date: string; url: string }
  note?: Bilingual
  frequency: Bilingual
  /** Real observations behind the sparkline, in source order. */
  series: { label: string; value: number }[]
}

/** Year-on-year change for quarterly rows, using the same quarter a year earlier. */
function quarterlyGrowth(rows: Release[], window: number) {
  const points: { label: string; value: number }[] = []
  for (let index = 4; index < rows.length; index += 1) {
    const change = percentChange(Number(rows[index].gdp), Number(rows[index - 4].gdp))
    if (change !== null) points.push({ label: rows[index].period, value: change })
  }
  return points.slice(-window)
}

const gdpRows = quarterly.filter(row => row.gdp)
const latestGdp = gdpRows.at(-1)!
const gdpGrowth = quarterlyGrowth(gdpRows, 8)
const gdpYoY = gdpGrowth.at(-1)!

const cpiRows = monthly.filter(row => row.cpi_yoy !== undefined)
const latestCpi = cpiRows.at(-1)!
const cpiSeries = cpiRows.slice(-12).map(row => ({ label: row.period, value: Number(row.cpi_yoy) }))

const ppi = annual.series.ppi_yoy
const industrial = annual.series.industrial
const industrialGrowth = annual.series.industrial_yoy

const ppiYears = Object.keys(ppi.values).sort()
const industrialYears = Object.keys(industrial.values).sort()

const ppiLatestYear = ppiYears.at(-1)!
const ppiPreviousYear = ppiYears.at(-2)!
const industrialLatestYear = industrialYears.at(-1)!
const industrialPreviousYear = industrialYears.at(-2)!

const ppiRelease = annual.releases.find(release => release.year === ppiLatestYear)!
const industrialRelease = annual.releases.find(release => release.year === industrialLatestYear)!

const ppiCurrent = Number(ppi.values[ppiLatestYear])
const ppiPrevious = Number(ppi.values[ppiPreviousYear])
const industrialCurrent = Number(industrial.values[industrialLatestYear])
const industrialPrevious = Number(industrial.values[industrialPreviousYear])
const industrialNominal = percentChange(industrialCurrent, industrialPrevious)

export const overviewMetrics: MetricSnapshot[] = [
  {
    id: 'gdp',
    name: ['GDP · 国内生产总值', 'GDP · Gross domestic product'],
    unit: ['亿元', '100m yuan'],
    value: formatNumber(latestGdp.gdp!),
    delta: { text: formatPercent(gdpYoY.value), label: ['名义同比 · 未季调', 'Nominal YoY, unadjusted'] },
    period: [`${latestGdp.period} · 初步核算表 1`, `${latestGdp.period} · Preliminary release, table 1`],
    source: {
      label: ['国家统计局', 'National Bureau of Statistics'],
      date: latestGdp.date,
      url: latestGdp.url,
    },
    frequency: ['季度', 'Quarterly'],
    series: gdpGrowth,
  },
  {
    id: 'cpi',
    name: ['CPI · 居民消费价格', 'CPI · Consumer prices'],
    unit: ['指数点', 'index points'],
    value: (100 + Number(latestCpi.cpi_yoy)).toFixed(1),
    delta: { text: formatPercent(Number(latestCpi.cpi_yoy)), label: ['官方同比', 'Official YoY'] },
    period: [`${latestCpi.period} · 月度发布`, `${latestCpi.period} · Monthly release`],
    source: {
      label: ['国家统计局', 'National Bureau of Statistics'],
      date: latestCpi.date,
      url: latestCpi.url,
    },
    note: ['指数由 100＋官方同比推算', 'Index derived as 100 + official change'],
    frequency: ['月度', 'Monthly'],
    series: cpiSeries,
  },
  {
    id: 'ppi',
    name: ['PPI · 工业生产者出厂价格', 'PPI · Producer prices'],
    unit: ['同比', 'YoY'],
    value: formatPercent(ppiCurrent),
    delta: {
      text: formatPoints(ppiCurrent - ppiPrevious),
      label: [`较 ${ppiPreviousYear} 年 · 个百分点`, `vs ${ppiPreviousYear} · percentage points`],
    },
    period: [`${ppiLatestYear} 年 · 统计公报`, `${ppiLatestYear} · Annual communiqué`],
    source: {
      label: ['国家统计局年度公报', 'Annual communiqué'],
      date: ppiRelease.date,
      url: ppiRelease.url,
    },
    frequency: ['年度', 'Annual'],
    series: ppiYears.map(year => ({ label: year, value: Number(ppi.values[year]) })),
  },
  {
    id: 'industrial',
    name: ['工业增加值 · 全部工业', 'Industrial value added'],
    unit: ['亿元', '100m yuan'],
    value: formatNumber(industrialCurrent),
    delta:
      industrialNominal === null
        ? null
        : { text: formatPercent(industrialNominal), label: ['名义同比 · 现价', 'Nominal YoY, current prices'] },
    period: [`${industrialLatestYear} 年 · 统计公报`, `${industrialLatestYear} · Annual communiqué`],
    source: {
      label: ['国家统计局年度公报', 'Annual communiqué'],
      date: industrialRelease.date,
      url: industrialRelease.url,
    },
    note: [
      `官方实际增速 ${industrialGrowth.values[industrialLatestYear]}%（规模以上工业）`,
      `Official real growth ${industrialGrowth.values[industrialLatestYear]}% (above-scale industry)`,
    ],
    frequency: ['年度', 'Annual'],
    series: industrialYears.map(year => ({ label: year, value: Number(industrial.values[year]) })),
  },
]

/** The newest release date behind anything shown on the home page. */
export const overviewAsOf = latestDate([latestGdp.date, latestCpi.date, ppiRelease.date, industrialRelease.date])

export const annualSeries = annual.series
