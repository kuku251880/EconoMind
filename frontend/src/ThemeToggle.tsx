import { useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Moon, Sun } from 'lucide-react'
import { useLanguage } from './i18n'

const root = document.documentElement
const system = matchMedia('(prefers-color-scheme: dark)')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const key = 'economind-theme'
type Theme = 'light' | 'dark'
let saved: Theme | null = null
try {
  const value = localStorage.getItem(key)
  if (value === 'light' || value === 'dark') saved = value
} catch {
  /* Storage can be unavailable in private browsing. */
}
const listeners = new Set<() => void>()
const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
const current = () => saved ?? (system.matches ? 'dark' : 'light')
const apply = () => {
  root.dataset.theme = current()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', current() === 'dark' ? '#0b1120' : '#f8fafc')
  listeners.forEach(notify => notify())
}
apply()
system.addEventListener('change', () => {
  if (!saved) apply()
})
export const useDarkTheme = () => useSyncExternalStore(subscribe, () => root.dataset.theme === 'dark')

let active: ViewTransition | undefined
let revision = 0

function clearReveal() {
  delete root.dataset.themeReveal
  root.style.removeProperty('--theme-reveal-origin')
  root.style.removeProperty('--theme-reveal-radius')
}

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) active?.skipTransition()
})

function toggle(event: MouseEvent<HTMLButtonElement>) {
  const request = ++revision
  active?.skipTransition()
  active = undefined
  clearReveal()
  saved = current() === 'dark' ? 'light' : 'dark'
  try {
    localStorage.setItem(key, saved)
  } catch {
    /* Keep the in-memory preference. */
  }
  if (reducedMotion.matches || typeof document.startViewTransition !== 'function') {
    apply()
    return
  }

  const bounds = event.currentTarget.getBoundingClientRect()
  const x = event.detail ? event.clientX : bounds.left + bounds.width / 2
  const y = event.detail ? event.clientY : bounds.top + bounds.height / 2
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))
  root.style.setProperty('--theme-reveal-origin', `${x}px ${y}px`)
  root.style.setProperty('--theme-reveal-radius', `${radius}px`)
  root.dataset.themeReveal = ''

  try {
    const transition = document.startViewTransition(() => {
      if (request === revision) flushSync(apply)
    })
    active = transition
    void transition.ready.catch(() => {})
    const finish = () => {
      if (request !== revision) return
      active = undefined
      clearReveal()
      if (root.dataset.theme !== saved) apply()
    }
    void transition.finished.then(finish, finish)
  } catch {
    clearReveal()
    apply()
  }
}

export function ThemeToggleButton() {
  const dark = useDarkTheme()
  const { t } = useLanguage()
  const label = dark ? t('切换到浅色主题', 'Switch to light theme') : t('切换到深色主题', 'Switch to dark theme')
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-md border border-line bg-transparent text-muted transition-colors duration-150 hover:border-line-strong hover:text-text"
    >
      {dark ? <Sun size={15} strokeWidth={1.7} aria-hidden="true" /> : <Moon size={15} strokeWidth={1.7} aria-hidden="true" />}
    </button>
  )
}
