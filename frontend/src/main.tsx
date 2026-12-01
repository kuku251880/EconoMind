import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Route, Routes } from 'react-router-dom'
import { currentAccount, errorMessage, logout } from './api'
import type { Account } from './api'
import { LanguageProvider, useLanguage } from './i18n'
import type { UiText } from './i18n'
import { AppShell } from './app/AppShell'
import { WorkspaceProvider } from './app/WorkspaceContext'
import { OverviewPage } from './pages/OverviewPage'
import { AuthPage } from './pages/AuthPage'
import { DataPage } from './pages/DataPage'
import { AnalysisPage } from './pages/AnalysisPage'
import { AccountPage } from './pages/AccountPage'
import { VisualizationPage } from './pages/VisualizationPage'
import { AssistantPage } from './pages/AssistantPage'
import { ForecastPage } from './pages/ForecastPage'
import { ReportsPage } from './pages/ReportsPage'
import { SystemPage } from './pages/SystemPage'
import { NotFoundPage } from './pages/ModulePlaceholder'
import { isDesktop } from './services'
import './styles.css'

const DesktopWorkspace = lazy(() => import('./pages/DesktopWorkspace').then(module => ({ default: module.DesktopWorkspace })))
const Router = isDesktop ? HashRouter : BrowserRouter

/*
 * Routing uses the History API with browser URLs (/data, /analysis …).
 *
 * Deployment requirement: the static host must fall back to index.html for
 * unknown paths. Nginx already does this (try_files … /index.html) and Vite's
 * dev server does it out of the box, so a refresh or a direct link works.
 * Hash routing was rejected: the URLs are meant to be shared and bookmarked.
 */

function Loading({ label }: { label: string }) {
  return (
    <div className="mx-auto w-full max-w-[1264px] px-5 py-10 sm:px-8">
      <p role="status" className="text-[12.5px] text-muted">{label}</p>
    </div>
  )
}

function Shell() {
  const { t } = useLanguage()
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<UiText | null>(null)
  const [passwordChanged, setPasswordChanged] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    currentAccount(controller.signal)
      .then(user => {
        if (!controller.signal.aborted) setAccount(user)
      }, (failure: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(failure))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  if (loading) return <Loading label={t('正在检查登录状态…', 'Checking your session…')} />

  if (!account) {
    return <AuthPage initialError={error} passwordChanged={passwordChanged} onLogin={setAccount} />
  }

  async function signOut() {
    try {
      await logout()
    } finally {
      setAccount(null)
      setError(null)
    }
  }

  return (
    <WorkspaceProvider>
      <Routes>
        <Route element={<AppShell account={account} onSignOut={signOut} />}>
          <Route index element={<OverviewPage />} />
          <Route path="data" element={<DataPage />} />
          <Route path="analysis" element={<AnalysisPage />} />
          <Route path="visualization" element={<VisualizationPage />} />
          <Route path="assistant" element={<AssistantPage />} />
          <Route path="forecast" element={<ForecastPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="account" element={<AccountPage account={account} />} />
          <Route path="system" element={<SystemPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </WorkspaceProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <LanguageProvider>
        <Suspense fallback={null}>
          {isDesktop ? <DesktopWorkspace /> : <Shell />}
        </Suspense>
      </LanguageProvider>
    </Router>
  </StrictMode>,
)
