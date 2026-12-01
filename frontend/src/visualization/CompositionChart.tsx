import { PieChart, type PieSeriesOption } from 'echarts/charts'
import { LegendComponent, TooltipComponent } from 'echarts/components'
import { init, use, type EChartsType } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useLayoutEffect, useRef } from 'react'
import { useDarkTheme } from '../ThemeToggle'
import type { Observation } from '../services/types'

use([PieChart, LegendComponent, TooltipComponent, CanvasRenderer])

export default function CompositionChart({ rows, legend, onSelect }: {
  rows: Observation[]; legend: boolean; onSelect: (index: number) => void
}) {
  const dark = useDarkTheme()
  const element = useRef<HTMLDivElement>(null)
  const instance = useRef<EChartsType | null>(null)
  const select = useRef(onSelect)
  useLayoutEffect(() => { select.current = onSelect }, [onSelect])
  useLayoutEffect(() => {
    const container = element.current!
    const chart = init(container)
    instance.current = chart
    chart.on('click', 'series', event => select.current(event.dataIndex))
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(container)
    return () => { resize.disconnect(); chart.dispose(); instance.current = null }
  }, [])
  useLayoutEffect(() => {
    const style = getComputedStyle(element.current!)
    const token = (key: string) => style.getPropertyValue('--eco-' + key).trim()
    const series: PieSeriesOption = {
      type: 'pie', radius: ['38%', '65%'], label: { show: false },
      data: rows.map(row => ({ name: row.name, value: row.value })),
    }
    instance.current?.setOption({
      animation: false,
      color: ['chart-series', 'chart-comparison', 'chart-secondary'].map(token),
      legend: { show: legend, bottom: 4, type: 'scroll', textStyle: { color: token('text') } },
      tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{b}\n{c} ' + rows[0].unit + ' ({d}%)' },
      series: [series],
    })
  }, [rows, legend, dark])
  return <div ref={element} className="h-64 w-full sm:h-80" role="img" aria-label={rows.map(row => row.name).join(' / ')} />
}
