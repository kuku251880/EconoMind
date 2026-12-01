import type { ReactNode } from 'react'

export type Tone = 'neutral' | 'brand' | 'positive' | 'warning' | 'negative'

const tones: Record<Tone, string> = {
  neutral: 'border-line text-muted',
  brand: 'border-line text-brand-text',
  positive: 'border-line text-pos',
  warning: 'border-line text-warn',
  negative: 'border-line text-neg',
}

/** A hairline chip. Used for frequency, source and status; never for decoration. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={
        'inline-flex flex-none items-center whitespace-nowrap rounded-sm border px-1.5 py-[3px] text-[10.5px] leading-none ' +
        tones[tone]
      }
    >
      {children}
    </span>
  )
}

const dotTone: Record<Tone, string> = {
  neutral: 'text-faint',
  brand: 'text-brand-text',
  positive: 'text-pos',
  warning: 'text-warn',
  negative: 'text-neg',
}

/** Status with a 4px dot. Stated in plain language, never a bare colour. */
export function Status({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={'inline-flex items-center gap-1.5 text-[10.5px] ' + dotTone[tone]}>
      <span aria-hidden="true" className="h-1 w-1 rounded-full bg-current" />
      {children}
    </span>
  )
}
