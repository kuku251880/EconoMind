import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { CommandPalette } from './CommandPalette'
import { moduleByPath } from './modules'
import { useLanguage } from '../i18n'
import type { Account } from '../api'

const collapseKey = 'economind-nav-collapsed'

function readCollapsed() {
  try {
    return localStorage.getItem(collapseKey) === '1'
  } catch {
    return false
  }
}

export function AppShell({ account, onSignOut }: { account: Account; onSignOut: () => void }) {
  const { t } = useLanguage()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const closeMobile = useCallback(() => setMobileOpen(false), [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  useEffect(() => {
    setMobileOpen(false)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])

  useEffect(() => {
    try {
      localStorage.setItem(collapseKey, collapsed ? '1' : '0')
    } catch {
      // A private window can refuse storage; the rail still works for this tab.
    }
  }, [collapsed])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(value => !value)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function signOut() {
    setLeaving(true)
    try {
      await onSignOut()
    } finally {
      setLeaving(false)
    }
  }

  const module = moduleByPath(pathname)
  const pageTitle = module ? t(...module.title) : t('首页概览', 'Overview')

  return (
    <div className="flex min-h-screen bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-[13px] focus:text-text focus:shadow-pop"
      >
        {t('跳到主要内容', 'Skip to main content')}
      </a>
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed(value => !value)}
        mobileOpen={mobileOpen}
        onCloseMobile={closeMobile}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={pageTitle}
          email={account.email}
          onSignOut={signOut}
          leaving={leaving}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenNav={() => setMobileOpen(true)}
        />
        <main id="main-content" className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <CommandPalette open={searchOpen} onClose={closeSearch} />
    </div>
  )
}
