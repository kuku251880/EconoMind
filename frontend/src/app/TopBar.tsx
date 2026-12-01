import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, KeyRound, LogOut, Menu, Moon, Search, Sun, UserRound } from 'lucide-react'
import { ThemeToggleButton } from '../ThemeToggle'
import { LanguageToggle, useLanguage } from '../i18n'
import { formatDate } from '../lib/format'
import { overviewAsOf } from '../data/overview'

function AccountMenu({ email, onSignOut, leaving }: { email: string; onSignOut: () => void; leaving: boolean }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const initial = email.slice(0, 1).toUpperCase()
  const handle = email.split('@')[0]

  useEffect(() => {
    if (!open) return
    function onPointer(event: MouseEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function go(path: string) {
    setOpen(false)
    navigate(path)
  }

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('账户菜单', 'Account menu')}
        onClick={() => setOpen(value => !value)}
        className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent pl-1 pr-1.5 text-muted transition-colors duration-150 hover:border-line-strong hover:text-text"
      >
        <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-soft text-[10.5px] font-semibold text-brand-text">
          {initial}
        </span>
        <ChevronDown size={13} strokeWidth={1.7} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t('账户菜单', 'Account menu')}
          className="absolute right-0 top-[calc(100%+8px)] z-30 w-[228px] overflow-hidden rounded-lg border border-line bg-card p-1 shadow-pop"
        >
          <div className="border-b border-line px-2.5 pb-2.5 pt-2">
            <p className="truncate text-[12.5px] font-medium text-text">{handle}</p>
            <p className="mt-0.5 truncate text-[11px] text-muted">{email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/account')}
            className="mt-1 flex h-8 w-full items-center gap-2 rounded-md bg-transparent px-2.5 text-[12.5px] font-normal text-text-2 hover:bg-hover hover:text-text"
          >
            <UserRound size={14} strokeWidth={1.7} aria-hidden="true" />
            {t('账户与偏好', 'Account and preferences')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/account?panel=password')}
            className="flex h-8 w-full items-center gap-2 rounded-md bg-transparent px-2.5 text-[12.5px] font-normal text-text-2 hover:bg-hover hover:text-text"
          >
            <KeyRound size={14} strokeWidth={1.7} aria-hidden="true" />
            {t('修改密码', 'Change password')}
          </button>
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            disabled={leaving}
            onClick={() => {
              setOpen(false)
              onSignOut()
            }}
            className="flex h-8 w-full items-center gap-2 rounded-md bg-transparent px-2.5 text-[12.5px] font-normal text-text-2 hover:bg-hover hover:text-text disabled:opacity-55"
          >
            <LogOut size={14} strokeWidth={1.7} aria-hidden="true" />
            {leaving ? t('正在退出…', 'Signing out…') : t('退出登录', 'Sign out')}
          </button>
        </div>
      )}
    </div>
  )
}

export function TopBar({
  title,
  email,
  onSignOut,
  leaving,
  onOpenSearch,
  onOpenNav,
}: {
  title: string
  email: string
  onSignOut: () => void
  leaving: boolean
  onOpenSearch: () => void
  onOpenNav: () => void
}) {
  const { t, language } = useLanguage()
  const asOf = formatDate(overviewAsOf)

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-line bg-canvas px-4 sm:px-8">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenNav}
          aria-label={t('打开导航', 'Open navigation')}
          className="grid h-8 w-8 flex-none place-items-center rounded-md border border-line bg-transparent text-muted hover:text-text lg:hidden"
        >
          <Menu size={15} strokeWidth={1.7} />
        </button>
        <p className="truncate text-[13px] font-medium tracking-[-0.005em] text-text">{title}</p>
      </div>

      <div className="flex flex-none items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label={t('搜索指标、数据集或模块', 'Search indicators, datasets or modules')}
          className="flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2 text-[12px] font-normal text-faint transition-colors duration-150 hover:border-line-strong hover:text-muted sm:w-[236px] sm:px-2.5"
        >
          <Search size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="hidden truncate sm:inline">{t('搜索指标、数据集或模块', 'Search indicators, datasets…')}</span>
          <kbd className="ml-auto hidden rounded-sm border border-line px-1 py-px font-sans text-[10px] text-faint sm:inline">
            {language === 'zh' ? 'Ctrl K' : 'Ctrl K'}
          </kbd>
        </button>
        <span className="hidden whitespace-nowrap text-[11px] text-muted xl:inline">
          {t('数据更新', 'Updated')} <time dateTime={overviewAsOf} className="eco-num">{asOf}</time>
        </span>
        <ThemeToggleButton />
        <div className="hidden sm:block">
          <LanguageToggle compact />
        </div>
        <AccountMenu email={email} onSignOut={onSignOut} leaving={leaving} />
      </div>
    </header>
  )
}
