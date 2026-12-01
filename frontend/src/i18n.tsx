import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Languages } from 'lucide-react'

export type UiText = readonly [zh: string, en: string]
type Language = 'zh' | 'en'
type Translate = (...text: UiText) => string
const storageKey = 'economind-language'

const LanguageContext = createContext({
  language: 'zh' as Language,
  t: ((zh) => zh) as Translate,
  toggle: () => {},
})

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem(storageKey) === 'en' ? 'en' : 'zh'
    } catch {
      return 'zh'
    }
  })
  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
    document.title = language === 'zh' ? 'EconoMind · 经济智能工作台' : 'EconoMind · Economic intelligence workspace'
    try {
      localStorage.setItem(storageKey, language)
    } catch {
      // The current tab can still switch languages without storage.
    }
  }, [language])

  const t: Translate = (zh, en) => (language === 'zh' ? zh : en)
  return (
    <LanguageContext.Provider value={{ language, t, toggle: () => setLanguage((value) => (value === 'zh' ? 'en' : 'zh')) }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  return useContext(LanguageContext)
}

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { t, toggle, language } = useLanguage()
  const label = t('切换到英文', '切换到简体中文')
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-md border border-line bg-transparent text-muted transition-colors duration-150 hover:border-line-strong hover:text-text"
    >
      <span className="grid place-items-center" aria-hidden="true">
        <Languages size={15} strokeWidth={1.7} />
      </span>
      <span className="sr-only">{language === 'zh' ? 'EN' : '中'}</span>
    </button>
  )
}

export const indicatorLabels: Record<import('./api').IndicatorCode, UiText> = {
  gdp: ['国内生产总值', 'Gross domestic product'],
  primary: ['第一产业增加值', 'Primary industry'],
  secondary: ['第二产业增加值', 'Secondary industry'],
  tertiary: ['第三产业增加值', 'Tertiary industry'],
  online_ytd: ['实物商品网上零售额（累计）', 'Online retail sales of physical goods (YTD)'],
  retail_ytd: ['社会消费品零售总额（累计）', 'Total retail sales of consumer goods (YTD)'],
  online_share_ytd: ['实物网零占社零比重（累计）', 'Online physical goods share of total retail (YTD)'],
  online_qtr: ['实物商品网上零售额（当季）', 'Online retail sales of physical goods (quarter)'],
  retail_qtr: ['社会消费品零售总额（当季）', 'Total retail sales of consumer goods (quarter)'],
  online_share_qtr: ['实物网零占社零比重（当季）', 'Online physical goods share of total retail (quarter)'],
  cpi_index: ['CPI 指数（上年同月＝100）', 'CPI index (same month previous year = 100)'],
  cpi_yoy: ['CPI 官方同比', 'CPI official year-on-year change'],
  cpi_mom: ['CPI 官方环比', 'CPI official month-on-month change'],
  core_index: ['核心 CPI 指数（上年同月＝100）', 'Core CPI index (same month previous year = 100)'],
  core_yoy: ['核心 CPI 官方同比', 'Core CPI official year-on-year change'],
  core_mom: ['核心 CPI 官方环比', 'Core CPI official month-on-month change'],
  info_services: ['信息传输、软件和信息技术服务业增加值', 'Information transmission, software and IT services'],
  cpi: ['居民消费价格指数', 'Consumer price index'],
}

export function displayUnit(unit: string, t: Translate) {
  if (unit === '亿元') return t('亿元', '100 million yuan')
  if (unit === '指数点') return t('指数点', 'index points')
  return unit
}