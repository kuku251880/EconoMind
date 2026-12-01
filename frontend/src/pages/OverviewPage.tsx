import { useLanguage } from '../i18n'
import { Page, SectionHeader } from '../ui/Layout'
import { MetricTile } from '../overview/MetricTile'
import { ModuleCard } from '../overview/ModuleCard'
import { modules } from '../app/modules'
import { overviewAsOf, overviewMetrics } from '../data/overview'
import { useEffect, useState } from 'react'
import { isDesktop, services } from '../services'
import type { Overview } from '../services/types'
import { formatDate } from '../lib/format'

export function OverviewPage() {
  const { t, language } = useLanguage()
  const [overview, setOverview] = useState<Overview | undefined>(isDesktop ? undefined : { metrics: overviewMetrics, asOf: overviewAsOf })
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    services.overview().then(value => { if (active) setOverview(value) }, reason => { if (active) setError(String(reason)) })
    return () => { active = false }
  }, [])
  const asOf = overview?.asOf
  if (error) return <Page><p role="alert">{error}</p></Page>
  if (!overview) return <Page><p role="status">{t('正在读取核心指标…','Reading key indicators…')}</p></Page>

  return (
    <Page>
      <section className="border-b border-line pb-7 pt-8 sm:pt-10">
        <h1 className="text-[27px] font-semibold leading-[1.12] tracking-[-0.03em] text-text sm:text-[30px]">
          EconoMind
        </h1>
        <p className="mt-2 text-[11.5px] font-medium tracking-[0.045em] text-brand-text">
          AI Economic Intelligence Platform
        </p>
        <p className="mt-4 max-w-[62ch] text-[13.5px] leading-[1.75] text-muted">
          {t(
            '面向学生与研究者的经济数据工作台。核对官方口径，比较指标走势，让从原始发布表到分析结论的每一步都可回溯。',
            'An economic data workspace for students and researchers. Verify official definitions, compare series, and keep every step from the original release to the conclusion traceable.',
          )}
        </p>
      </section>

      <section className="pt-8" aria-labelledby="metrics-title">
        <SectionHeader
          id="metrics-title"
          title={t('核心指标', 'Key indicators')}
          meta={
            <>
              {t('国家统计局 · 官方发布值', 'National Bureau of Statistics · official releases')}
              <span aria-hidden="true"> · </span>
              <span className="whitespace-nowrap">{t('数据截至', 'Data as of')} <time dateTime={asOf ?? undefined}>{asOf ? formatDate(asOf, language === "zh" ? "zh-CN" : "en-GB") : "—"}</time></span>
            </>
          }
        />
        {/* overflow-hidden + 1px gap draws every hairline between tiles at any breakpoint. */}
        <div className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
          {overview.metrics.map(metric => (
            <MetricTile key={metric.id} metric={metric} />
          ))}
        </div>
        <p className="mt-2.5 text-[11px] leading-relaxed text-faint">
          {t(
            '名义同比与指数按同一张发布表的原值计算；官方同比、PPI 与工业增速直接取自发布文本。年度指标仅有相邻两年观测，趋势线为两点连线，不作插值。',
            'Nominal growth and indexes are computed from values in the same release; official growth, PPI and industrial output come from the release text. Annual indicators have two observed years only — the trend is a straight two-point segment, never interpolated.',
          )}
        </p>
      </section>

      <section className="pt-10" aria-labelledby="modules-title">
        <SectionHeader
          id="modules-title"
          title={t('产品模块', 'Product modules')}
          meta={isDesktop ? t('桌面预览','Desktop preview') : t('8 个模块 · 状态按本 Web 版实际能力标注', '8 modules · status reflects this web build')}
        />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {modules.map(module => (
            isDesktop ? <div key={module.id} className="rounded-xl border border-line bg-card p-4 text-sm">{t(...module.title)}<p className="mt-1 text-muted">{["data", "analysis", "visualization"].includes(module.id) ? t("已接入","Available") : t("待接入","Pending")}</p></div> : <ModuleCard key={module.id} module={module} />
          ))}
        </div>
      </section>
    </Page>
  )
}
