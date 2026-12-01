import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CornerDownLeft, Search } from 'lucide-react'
import { modules, overviewModule } from './modules'
import { useLanguage } from '../i18n'
import { useFocusTrap } from './useFocusTrap'
import { catalog } from '../catalog'

interface Entry {
  id: string
  label: string
  hint: string
  to: string
  group: string
}

/**
 * A dependency-free command palette. It only navigates: it never issues a
 * request, so a query cannot leak into the API.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const entries = useMemo<Entry[]>(() => {
    const nav: Entry[] = [overviewModule, ...modules].map(module => ({
      id: 'nav-' + module.id,
      label: t(...module.title),
      hint: '',
      to: module.path,
      group: t('导航', 'Navigation'),
    }))
    const datasets: Entry[] = catalog.map(entry => ({
      id: 'data-' + entry.id,
      label: t(...entry.title),
      hint: t(...entry.kind),
      to: '/data?dataset=' + encodeURIComponent(entry.id),
      group: t('数据集', 'Datasets'),
    }))
    return [...nav, ...datasets]
  }, [t])

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return entries.slice(0, 9)
    return entries
      .filter(entry => (entry.label + ' ' + entry.hint).toLowerCase().includes(needle))
      .slice(0, 12)
  }, [entries, query])

  useFocusTrap(dialogRef, open)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
    const previous = document.activeElement as HTMLElement | null
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    requestAnimationFrame(() => inputRef.current?.focus())
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open, onClose])

  useEffect(() => {
    setIndex(current => (results.length ? Math.min(current, results.length - 1) : 0))
  }, [results.length])

  if (!open) return null

  function choose(entry: Entry | undefined) {
    if (!entry) return
    onClose()
    navigate(entry.to)
  }

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIndex(current => (current + 1) % Math.max(results.length, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIndex(current => (current - 1 + results.length) % Math.max(results.length, 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(results[index])
    } else if (event.key === 'Tab') {
      event.preventDefault()
    }
  }

  let lastGroup = ''

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
      <div className="absolute inset-0 bg-[#0b1120]/55" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('全局搜索', 'Global search')}
        className="relative w-full max-w-[560px] overflow-hidden rounded-lg border border-line bg-card shadow-pop"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5">
          <Search size={15} strokeWidth={1.7} className="flex-none text-faint" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={onInputKey}
            placeholder={t('搜索指标、数据集或模块…', 'Search indicators, datasets or modules…')}
            aria-label={t('搜索', 'Search')}
            aria-controls="command-results"
            aria-activedescendant={results[index] ? 'command-' + results[index].id : undefined}
            className="h-11 w-full border-0 bg-transparent text-[13.5px] text-text placeholder:text-faint focus:outline-none"
          />
          <kbd className="hidden rounded-sm border border-line px-1.5 py-0.5 text-[10px] text-faint sm:block">Esc</kbd>
        </div>
        <ul ref={listRef} id="command-results" role="listbox" className="max-h-[52vh] overflow-y-auto p-1.5 eco-scroll-thin">
          {results.length === 0 && (
            <li className="px-2.5 py-6 text-center text-[12.5px] text-muted">
              {t('没有匹配的指标或数据集。', 'No matching indicator or dataset.')}
            </li>
          )}
          {results.map((entry, position) => {
            const showGroup = entry.group !== lastGroup
            lastGroup = entry.group
            return (
              <li key={entry.id}>
                {showGroup && (
                  <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-medium tracking-[0.05em] text-faint">{entry.group}</p>
                )}
                <button
                  type="button"
                  id={'command-' + entry.id}
                  role="option"
                  aria-selected={position === index}
                  onMouseEnter={() => setIndex(position)}
                  onClick={() => choose(entry)}
                  className={
                    'flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] ' +
                    (position === index ? 'bg-brand-soft text-text' : 'bg-transparent text-text-2')
                  }
                >
                  <span className="truncate">{entry.label}</span>
                  {entry.hint && <span className="truncate text-[11px] text-faint">{entry.hint}</span>}
                  <ArrowRight
                    size={13}
                    strokeWidth={1.7}
                    aria-hidden="true"
                    className={'ml-auto flex-none ' + (position === index ? 'text-brand-text' : 'text-faint')}
                  />
                </button>
              </li>
            )
          })}
        </ul>
        <div className="flex items-center justify-between border-t border-line px-3.5 py-2 text-[10.5px] text-faint">
          <span className="flex items-center gap-1.5">
            <CornerDownLeft size={11} strokeWidth={1.7} aria-hidden="true" />
            {t('打开', 'Open')}
          </span>
          <span>{t('↑ ↓ 选择 · Esc 关闭', '↑ ↓ to move · Esc to close')}</span>
        </div>
      </div>
    </div>
  )
}