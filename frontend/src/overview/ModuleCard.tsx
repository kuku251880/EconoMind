import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { moduleStatusTone, statusLabels, type ModuleDefinition } from '../app/modules'
import { Status } from '../ui/Badge'
import { useLanguage } from '../i18n'

/**
 * Module entry card. The whole card is the link, so the hit target is large and
 * keyboard focus lands once. Hover changes border and title colour only.
 */
export function ModuleCard({ module }: { module: ModuleDefinition }) {
  const { t } = useLanguage()
  const Icon = module.icon
  const tone = moduleStatusTone[module.status]

  return (
    <Link
      to={module.path}
      className="group flex min-w-0 flex-col rounded-lg border border-line bg-card p-4 no-underline shadow-card transition-colors duration-150 hover:border-line-strong hover:bg-hover"
    >
      <Icon
        size={18}
        strokeWidth={1.5}
        aria-hidden="true"
        className="flex-none text-muted transition-colors duration-150 group-hover:text-brand-text"
      />
      <h3 className="mt-3.5 text-[14px] font-semibold tracking-[-0.01em] text-text">{t(...module.title)}</h3>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{t(...module.summary)}</p>
      {module.status !== 'live' && module.statusNote && (
        <p className="mt-2 text-[11px] leading-snug text-faint">{t(...module.statusNote)}</p>
      )}
      <div className="mt-auto flex items-center justify-between gap-2 pt-3.5">
        <Status tone={tone}>{t(...statusLabels[module.status])}</Status>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted transition-colors duration-150 group-hover:text-brand-text">
          {t('进入', 'Open')}
          <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}
