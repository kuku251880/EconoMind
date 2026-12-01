/** Formatting is centralised so every number in the product reads the same way. */

const MINUS = '\u2212'

/** Same shape as the i18n UiText tuple, so values can be passed straight to t(...). */
export type Bilingual = readonly [zh: string, en: string]

function decimalsOf(text: string) {
  return text.includes('.') ? text.split('.')[1].length : 0
}

/**
 * Locale-aware grouping that preserves the significance of the source value:
 * "387911" -> "387,911"; "100509.1" -> "100,509.1"; "-2.6" -> "-2.6".
 */
export function formatNumber(raw: string | number, locale = 'zh-CN') {
  const text = typeof raw === 'number' ? String(raw) : raw
  if (text === '' || Number.isNaN(Number(text))) return text
  const digits = decimalsOf(text)
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(text))
}

/** Signed percentage using a true minus sign, e.g. +3.80% / −2.60%. */
export function formatPercent(value: number, digits = 2) {
  const sign = value > 0 ? '+' : value < 0 ? MINUS : ''
  return sign + Math.abs(value).toFixed(digits) + '%'
}

/** Percentage-point change, e.g. −0.4. The caller supplies the unit wording. */
export function formatPoints(value: number, digits = 1) {
  const sign = value > 0 ? '+' : value < 0 ? MINUS : ''
  return sign + Math.abs(value).toFixed(digits)
}

export function percentChange(current: number, base: number) {
  if (!Number.isFinite(current) || !Number.isFinite(base) || base === 0) return null
  return (current / base - 1) * 100
}

export function formatDate(iso: string, locale = 'zh-CN') {
  const parsed = new Date(iso + 'T00:00:00')
  if (Number.isNaN(parsed.getTime())) return iso
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(parsed)
}

export function latestDate(dates: string[]) {
  return dates.filter(Boolean).sort().at(-1) ?? ''
}
