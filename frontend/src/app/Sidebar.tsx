import { useEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { navGroups } from './modules'
import { BrandLockup, BrandMark } from './Brand'
import { useFocusTrap } from './useFocusTrap'
import { useLanguage } from '../i18n'

function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { t } = useLanguage()
  return (
    <nav aria-label={t('主导航', 'Main navigation')} className="flex flex-col gap-0.5">
      {navGroups.map((group, index) => (
        <div key={group.label[0]} className={index ? 'mt-4' : ''}>
          <p
            className={
              'mb-1.5 px-2.5 text-[10.5px] font-medium tracking-[0.06em] text-faint ' +
              (collapsed ? 'sr-only' : '')
            }
          >
            {t(...group.label)}
          </p>
          {group.items.map(item => (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              onClick={onNavigate}
              title={collapsed ? t(...item.title) : undefined}
              className={({ isActive }) =>
                [
                  'group relative flex h-8.5 items-center gap-2.5 rounded-md px-2.5 text-[13px] no-underline transition-colors duration-150',
                  collapsed ? 'justify-center px-0' : '',
                  isActive
                    ? 'bg-brand-soft font-medium text-text before:absolute before:-left-3 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-r before:bg-brand'
                    : 'font-normal text-muted hover:bg-hover hover:text-text',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    size={16}
                    strokeWidth={1.6}
                    aria-hidden="true"
                    className={isActive ? 'flex-none text-brand-text' : 'flex-none text-current opacity-85'}
                  />
                  <span className={collapsed ? 'hidden' : 'truncate'}>{t(...item.title)}</span>
                  {collapsed && <span className="sr-only">{t(...item.title)}</span>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

export function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}) {
  const { t } = useLanguage()
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Mobile drawer: Escape closes, focus stays inside, background cannot scroll.
  useFocusTrap(panelRef, mobileOpen)

  useEffect(() => {
    if (!mobileOpen) return
    closeRef.current?.focus()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onCloseMobile()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [mobileOpen, onCloseMobile])

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={
          'sticky top-0 hidden h-screen flex-none flex-col border-r border-line px-3 pb-3 pt-0 lg:flex ' +
          (collapsed ? 'w-[64px]' : 'w-[244px]')
        }
      >
        <div className={'flex h-14 flex-none items-center gap-2.5 ' + (collapsed ? 'justify-center px-0' : 'px-2.5')}>
          {collapsed ? (
            <span className="text-brand" aria-hidden="true">
              <BrandMark />
            </span>
          ) : (
            <BrandLockup />
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto eco-scroll-thin">
          <SidebarNav collapsed={collapsed} />
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? t('展开导航', 'Expand navigation') : t('收起导航', 'Collapse navigation')}
          aria-expanded={!collapsed}
          className="mt-2 flex h-8 flex-none items-center gap-2 rounded-md border border-line bg-transparent px-2.5 text-[12px] font-normal text-muted transition-colors duration-150 hover:border-line-strong hover:text-text"
        >
          {collapsed ? <PanelLeftOpen size={14} strokeWidth={1.7} /> : <PanelLeftClose size={14} strokeWidth={1.7} />}
          {!collapsed && <span>{t('收起导航', 'Collapse')}</span>}
        </button>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-[#0b1120]/55" onClick={onCloseMobile} aria-hidden="true" />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('主导航', 'Main navigation')}
            className="absolute inset-y-0 left-0 flex w-[268px] flex-col border-r border-line bg-surface px-3 pb-4 pt-0 shadow-pop"
          >
            <div className="flex h-14 flex-none items-center justify-between px-1">
              <BrandLockup />
              <button
                ref={closeRef}
                type="button"
                onClick={onCloseMobile}
                aria-label={t('关闭导航', 'Close navigation')}
                className="grid h-8 w-8 place-items-center rounded-md border border-line bg-transparent text-muted hover:text-text"
              >
                <X size={15} strokeWidth={1.7} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto eco-scroll-thin">
              <SidebarNav collapsed={false} onNavigate={onCloseMobile} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}