import {
  ChartColumn,
  ChartLine,
  ChartSpline,
  Database,
  FileText,
  PanelsTopLeft,
  Settings2,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import type { UiText } from '../i18n'

/*
 * Module registry: the single place that decides what the product contains,
 * where each module lives, and how complete it currently is.
 *
 * Status copy is deliberately plain. Nothing is labelled "available" unless the
 * capability is reachable in this web build today.
 */

export type ModuleStatus = 'live' | 'partial' | 'configure' | 'planned'

export interface ModuleDefinition {
  id: string
  path: string
  title: UiText
  summary: UiText
  icon: LucideIcon
  status: ModuleStatus
  /** Required detail when a module is not fully available. */
  statusNote?: UiText
}

export const statusLabels: Record<ModuleStatus, UiText> = {
  live: ['可用', 'Available'],
  partial: ['部分可用', 'Partial'],
  configure: ['需配置密钥', 'Key required'],
  planned: ['规划中', 'Planned'],
}

export const moduleStatusTone = {
  live: 'positive',
  partial: 'neutral',
  configure: 'warning',
  planned: 'neutral',
} as const

export const modules: ModuleDefinition[] = [
  {
    id: 'data',
    path: '/data',
    title: ['数据中心', 'Data center'],
    summary: ['检索官方专题、核对逐期口径，并导入自有 CSV。', 'Browse official topics, verify period-level definitions and import your own CSV.'],
    icon: Database,
    status: 'live',
  },
  {
    id: 'analysis',
    path: '/analysis',
    title: ['经济分析', 'Economic analysis'],
    summary: ['选择序列与区间，查看同比、环比与结构占比。', 'Pick series and a range to inspect growth, structure and shares.'],
    icon: ChartLine,
    status: 'live',
  },
  {
    id: 'visualization',
    path: '/visualization',
    title: ['可视化中心', 'Visualization'],
    summary: ['折线、柱状与面积面板，按单位与频率组合。', 'Line, bar and area panels grouped by unit and frequency.'],
    icon: ChartColumn,
    status: 'partial',
    statusNote: ['组合面板仍在桌面端，Web 版暂提供分析页内图表。', 'Saved combinations live in the desktop app; the web build charts inside analysis.'],
  },
  {
    id: 'assistant',
    path: '/assistant',
    title: ['AI 智能助手', 'AI assistant'],
    summary: ['用自然语言提问，回答附带可回查的数据引用。', 'Ask in plain language and get answers with verifiable citations.'],
    icon: Sparkles,
    status: 'configure',
    statusNote: ['需要在服务端设置 DEEPSEEK_API_KEY。', 'Requires DEEPSEEK_API_KEY on the server.'],
  },
  {
    id: 'forecast',
    path: '/forecast',
    title: ['预测中心', 'Forecasting'],
    summary: ['四期线性趋势与上一季度基线，同批回测比较。', 'Four-period linear trend against a previous-quarter baseline, scored together.'],
    icon: ChartSpline,
    status: 'partial',
    statusNote: ['需要连续季度序列，缺口会重新累计。', 'Needs consecutive quarters; gaps restart the window.'],
  },
  {
    id: 'reports',
    path: '/reports',
    title: ['研究报告', 'Research reports'],
    summary: ['汇集研究范围、摘要与来源的报告初稿。', 'Draft reports assembled from scope, summary and sources.'],
    icon: FileText,
    status: 'partial',
    statusNote: ['PDF 与 Excel 导出仅在桌面端提供。', 'PDF and Excel export are desktop-only.'],
  },
  {
    id: 'account',
    path: '/account',
    title: ['用户中心', 'Account'],
    summary: ['账号、密码与显示偏好。', 'Account, password and display preferences.'],
    icon: UserRound,
    status: 'live',
  },
  {
    id: 'system',
    path: '/system',
    title: ['系统管理', 'System'],
    summary: ['目录版本、发布检查与运行状态。', 'Catalog versions, release checks and runtime state.'],
    icon: Settings2,
    status: 'planned',
    statusNote: ['版本与发布检查目前在数据中心内。', 'Version checks currently live inside the data center.'],
  },
]

export const overviewModule = { id: 'overview', path: '/', title: ['首页概览', 'Overview'] as UiText, icon: PanelsTopLeft }

export const navGroups: { label: UiText; items: { id: string; path: string; title: UiText; icon: LucideIcon }[] }[] = [
  {
    label: ['工作台', 'Workspace'],
    items: [overviewModule, ...modules.slice(0, 6).map(({ id, path, title, icon }) => ({ id, path, title, icon }))],
  },
  {
    label: ['账户', 'Account'],
    items: modules.slice(6).map(({ id, path, title, icon }) => ({ id, path, title, icon })),
  },
]

export function moduleByPath(pathname: string) {
  return modules.find(module => pathname === module.path || pathname.startsWith(module.path + '/'))
}
