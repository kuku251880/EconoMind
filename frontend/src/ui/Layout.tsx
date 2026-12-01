import type { ReactNode } from 'react'

/** Shared spacing vocabulary. Every section in the product uses these gaps. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1264px] px-5 pb-16 sm:px-8 sm:pt-1">{children}</div>
}

/**
 * A section heading is a label plus optional meta, separated by a hairline.
 * The hairline is the only divider in the product at section level.
 */
export function SectionHeader({
  title,
  meta,
  action,
  id,
}: {
  title: ReactNode
  meta?: ReactNode
  action?: ReactNode
  id?: string
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-[13.5px] font-semibold tracking-[-0.01em] text-text">
        {title}
      </h2>
      {meta && <p className="text-[12px] text-muted">{meta}</p>}
      {action}
    </div>
  )
}

export function Card({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode
  className?: string
  as?: 'div' | 'section' | 'article'
}) {
  return (
    <Tag className={'rounded-lg border border-line bg-card shadow-card ' + className}>
      {children}
    </Tag>
  )
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5 pt-7 sm:pt-9">
      <div className="min-w-0">
        <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-text sm:text-[24px]">{title}</h1>
        {description && <p className="mt-2 max-w-[62ch] text-[13.5px] leading-relaxed text-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/** A quiet, bordered placeholder used when a module has nothing to show yet. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="text-[13.5px] font-medium text-text">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-[46ch] text-[12.5px] leading-relaxed text-muted">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
