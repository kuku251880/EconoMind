import { useDarkTheme } from './ThemeToggle'
import { BarChart, LineChart, type BarSeriesOption, type LineSeriesOption } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { init, use, type EChartsType } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useLanguage } from './i18n'
import { ChartState } from './ChartState'
import { chartTimeline, type ChartKind, type ChartPoint } from './visualization/periods'

use([BarChart, LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

type ChartProps = {
  points: ChartPoint[]
  unit: string
  name: string
  label?: string
  kind?: ChartKind
  showLegend?: boolean
  domain?: { start: number; end: number }
  onPeriodSelect?: (period: string, seriesIndex: number) => void
  comparisons?: { name: string; points: ChartPoint[] }[]
}

export default function SeriesChart(props: ChartProps) {
  const { t } = useLanguage()
  return props.points.length || props.comparisons?.some(series => series.points.length)
    ? <SeriesCanvas {...props} />
    : <ChartState message={t('所选范围没有观测。','No observations in the selected range.')} />
}

function SeriesCanvas({ points, unit, name, label, kind, showLegend, domain, comparisons, onPeriodSelect }: ChartProps) {
  const { t } = useLanguage()
  const dark = useDarkTheme()
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<EChartsType | null>(null)
  const selection = useRef(onPeriodSelect)
  const timeline = useMemo(() => chartTimeline([points, ...(comparisons ?? []).map(series => series.points)], domain),
    [points, comparisons, domain])

  useLayoutEffect(() => { selection.current = onPeriodSelect }, [onPeriodSelect])

  useLayoutEffect(() => {
    const node = container.current!
    const chart = init(node)
    instance.current = chart
    chart.on('click', 'series', event => {
      if (typeof event.value === 'number' && event.name && event.seriesIndex !== undefined) {
        selection.current?.(event.name, event.seriesIndex)
      }
    })
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(node)
    return () => {
      observer.disconnect()
      chart.dispose()
      instance.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const style = getComputedStyle(container.current!)
    const token = (name: string) => style.getPropertyValue(name).trim()
    const palette = ['--eco-chart-series', '--eco-chart-comparison', '--eco-chart-secondary'].map(token)
    const muted = token('--eco-muted')
    const line = token('--eco-line')
    const axisSize = parseFloat(token('--eco-chart-axis-size'))
    const areaOpacity = parseFloat(token('--eco-chart-area-opacity'))
    const legend = showLegend ?? Boolean(comparisons?.length)
    const series = [name, ...(comparisons ?? []).map(item => item.name)].map((label, index): LineSeriesOption | BarSeriesOption => {
      const color = palette[index % palette.length]
      const base = { id: (kind ?? "legacy") + ":" + index, name: label, data: timeline.values[index], itemStyle: { color } }
      if (kind === 'bar') return { ...base, type: 'bar', barMaxWidth: 34 }
      return {
        ...base, type: 'line', symbolSize: index === 0 ? 6 : 4, connectNulls: false,
        lineStyle: { width: index === 0 ? 2 : 1.5, type: index === 0 ? 'solid' : index === 1 ? 'dashed' : 'dotted' },
        areaStyle: kind === 'area' || (!kind && index === 0 && !comparisons) ? { color, opacity: areaOpacity } : undefined,
      }
    })
    instance.current?.setOption({
      backgroundColor: 'transparent',
      animation: false,
      grid: { left: 20, right: 20, top: legend ? 45 : 18, bottom: 14, containLabel: true },
      legend: { show: legend, top: 5, type: 'scroll', textStyle: { color: muted, fontSize: axisSize },
        pageTextStyle: { color: muted }, itemWidth: 14, itemHeight: 8 },
      tooltip: {
        trigger: 'axis', renderMode: 'richText', backgroundColor: token('--eco-card'),
        borderColor: token('--eco-line-strong'), borderWidth: 1,
        textStyle: { color: token('--eco-text'), fontSize: 12 }, padding: [8, 10],
        valueFormatter: (value: unknown) => value == null || value === '-' ? '—' : String(value) + ' ' + unit,
      },
      xAxis: {
        type: 'category', boundaryGap: kind === 'bar' || timeline.labels.length === 1, data: timeline.labels,
        axisLabel: { color: muted, fontSize: axisSize, hideOverlap: true, autoRotate: false },
        axisLine: { lineStyle: { color: line } }, axisTick: { show: false },
      },
      yAxis: {
        type: 'value', scale: kind !== 'bar' && kind !== 'area',
        axisLabel: { color: muted, fontSize: axisSize, hideOverlap: true },
        splitLine: { lineStyle: { color: line, type: 'dashed' } },
      },
      series,
    }, { replaceMerge: ['series', 'legend'] })
  }, [timeline, name, unit, comparisons, kind, showLegend, dark])

  return <div ref={container} className="h-64 w-full sm:h-80" role="img"
    aria-label={t(`${label ?? name + '趋势'}，单位${unit}`, `${label ?? name + ' trend'}, in ${unit}`)} />
}
