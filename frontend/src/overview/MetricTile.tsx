import { ArrowDownRight, ArrowUpRight, ExternalLink, Minus } from 'lucide-react'
import { Sparkline } from './Sparkline'
import { Badge } from '../ui/Badge'
import { useLanguage } from '../i18n'
import type { MetricSnapshot } from '../data/overview'
import { formatDate } from '../lib/format'

function direction(text: string) {
  if (text.startsWith('+')) return 'up'
  if (text.startsWith('\u2212') || text.startsWith('-')) return 'down'
  return 'flat'
}

const tone = {
  up: 'text-pos',
  down: 'text-neg',
  flat: 'text-muted',
} as const

/**
 * One official indicator. The number leads, the definition follows, and the
 * release line at the bottom is always reachable — this is the product promise.
 */
export function MetricTile({ metric }: { metric: MetricSnapshot }) {
  const { t, language } = useLanguage()
  const dir = metric.delta ? direction(metric.delta.text) : 'flat'
  const Arrow = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : Minus
  const seriesLabel = t(
    `${metric.period[0]}，共 ${metric.series.length} 个观测`,
    `${metric.period[1]}, ${metric.series.length} observations`,
  )
  const locale = language === 'zh' ? 'zh-CN' : 'en-GB'

  return (
    <article className="flex min-w-0 flex-col bg-card p-4 transition-colors duration-150 hover:bg-hover sm:p-[18px]">
      <div className="flex min-h-[18px] items-center justify-between gap-2">
        <h3 className="truncate text-[12.5px] font-medium tracking-[-0.005em] text-text">{t(...metric.name)}</h3>
        <Badge>{t(...metric.frequency)}</Badge>
      </div>

      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="text-[26px] font-semibold leading-none tracking-[-0.025em] text-text sm:text-[27px]">
          {metric.value}
        </span>
        <span className="text-[11.5px] font-normal text-muted">{t(...metric.unit)}</span>
      </p>

      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px]">
        {metric.delta && (
          <span className={'inline-flex items-center gap-0.5 font-medium ' + tone[dir]}>
            <Arrow size={12} strokeWidth={2} aria-hidden="true" />
            {metric.delta.text}
          </span>
        )}
        {metric.delta && <span className="text-faint">{t(...metric.delta.label)}</span>}
      </p>

      <Sparkline points={metric.series} label={seriesLabel} height={44} />

      {/* Two-line footers keep every tile's baseline aligned across the band. */}
      <div className="mt-auto flex h-[42px] items-baseline justify-between gap-2 border-t border-line pt-2.5 text-[10.5px] leading-snug text-faint">
        <span className="min-w-0">
          <span className="block truncate">{t(...metric.period)}</span>
          <span className="mt-0.5 flex h-[13px] items-center gap-1 truncate text-[10px] text-faint/80">
            {metric.note ? t(...metric.note) : '\u00a0'}
          </span>
        </span>
        <a
          href={metric.source.url}
          target="_blank"
          rel="noreferrer"
          title={`${t(...metric.source.label)} · ${formatDate(metric.source.date, locale)}`}
          className="inline-flex flex-none items-center gap-0.5 text-faint no-underline hover:text-text-2 hover:underline"
        >
          {t('原表', 'Release')}
          <ExternalLink size={9} strokeWidth={1.9} aria-hidden="true" />
        </a>
      </div>
      <span className="sr-only">
        {(language === 'zh' ? '数据来源：' : 'Source: ') +
          t(...metric.source.label) +
          ' · ' +
          formatDate(metric.source.date, locale)}
      </span>
    </article>
  )
}