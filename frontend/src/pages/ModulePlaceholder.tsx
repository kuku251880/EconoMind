import { Link } from 'react-router-dom'
import { ArrowRight, CircleDot } from 'lucide-react'
import { useLanguage } from '../i18n'
import { Page, PageHeader, EmptyState } from '../ui/Layout'
import { ButtonLink } from '../ui/Button'
import type { UiText } from '../i18n'

/**
 * A module that this stage does not build yet.
 *
 * It states where the capability currently lives and links to it, instead of
 * showing a mock screen. Planned work is never presented as finished.
 */
export function ModulePlaceholder({
  title,
  description,
  status,
  where,
  to,
  cta,
}: {
  title: UiText
  description: UiText
  status: UiText
  where: UiText
  to: string
  cta: UiText
}) {
  const { t } = useLanguage()
  return (
    <Page>
      <PageHeader title={t(...title)} description={t(...description)} />
      <div className="pt-8">
        <EmptyState
          title={
            <span className="inline-flex items-center gap-2">
              <CircleDot size={13} strokeWidth={1.8} className="text-warn" aria-hidden="true" />
              {t(...status)}
            </span>
          }
          action={
            <ButtonLink to={to} variant="secondary">
              {t(...cta)}
              <ArrowRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </ButtonLink>
          }
        >
          {t(...where)}
        </EmptyState>
        <p className="mt-4 text-center text-[11px] text-faint">
          {t(
            '此页面为占位说明，未展示任何示例数据。',
            'This page is a status note. No sample data is shown.',
          )}
        </p>
      </div>
    </Page>
  )
}

/** Shown when a URL does not match any module. */
export function NotFoundPage() {
  const { t } = useLanguage()
  return (
    <Page>
      <div className="py-24 text-center">
        <p className="text-[11px] tracking-[0.08em] text-faint">404</p>
        <h1 className="mt-3 text-[20px] font-semibold tracking-[-0.02em] text-text">
          {t('没有这个页面', 'This page does not exist')}
        </h1>
        <p className="mx-auto mt-2 max-w-[44ch] text-[12.5px] leading-relaxed text-muted">
          {t('地址可能已变更。回到首页概览，或从左侧导航重新进入。', 'The address may have changed. Return to the overview, or pick a module from the navigation.')}
        </p>
        <Link to="/" className="mt-5 inline-flex items-center gap-1 text-[12.5px] text-brand-text no-underline hover:underline">
          {t('返回首页概览', 'Back to overview')}
          <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>
    </Page>
  )
}
