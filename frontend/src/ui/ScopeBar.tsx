import { ExternalLink } from 'lucide-react'
import { useLanguage } from '../i18n'
import { useWorkspace } from '../app/WorkspaceContext'
import { indicatorLabels } from '../i18n'
import { Badge } from './Badge'

/**
 * The applied research scope, shown above every module that reads data.
 * Mirrors the desktop build: scope persists across pages, evidence changes under it.
 */
export function ScopeBar() {
  const { t } = useLanguage()
  const { selection, filters, title, reset } = useWorkspace()

  if (!selection || !filters) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-line-strong px-4 py-3">
        <p className="text-[12px] text-muted">
          {t('尚未选定研究范围。', 'No research scope selected yet.')}
          <span className="text-faint">
            {' '}
            {t('从数据中心选择数据集后，范围会在此显示并在各模块间保留。', 'Pick a dataset in the data center; the scope is kept across modules.')}
          </span>
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-card px-4 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[11px] text-faint">{t('研究范围', 'Scope')}</span>
        <span className="truncate text-[12.5px] font-medium text-text" title={title ?? undefined}>
          {title ?? selection.source}
        </span>
        <span className="text-[11.5px] text-muted">
          {t(...indicatorLabels[filters.code])} · <span className="eco-num">{filters.start} – {filters.end}</span>
        </span>
        <Badge>#{filters.datasetId}</Badge>
      </div>
      <div className="flex items-center gap-2">
        <a
          href={'/api/v1/datasets/' + encodeURIComponent(filters.datasetId) + '/indicators/' + filters.code + '/series?' + new URLSearchParams({ start: filters.start, end: filters.end })}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[11px] text-faint no-underline hover:text-text-2 hover:underline"
        >
          {t('接口响应', 'API response')}
          <ExternalLink size={9} strokeWidth={1.9} aria-hidden="true" />
        </a>
        <button
          type="button"
          onClick={reset}
          className="h-7 rounded-md border border-line bg-transparent px-2 text-[11px] font-normal text-muted hover:border-line-strong hover:text-text"
        >
          {t('清除范围', 'Clear')}
        </button>
      </div>
    </div>
  )
}
