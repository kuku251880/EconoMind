import type { ChartConfig, SavedTemplate } from '../visualization/model'
import type { MetricSnapshot } from '../data/overview'

export type Overview = { metrics: MetricSnapshot[]; asOf: string | null }
export type Dataset = { id: number; title: string; topic: string; observations: number; created: string; private: boolean; categories: string[]; keywords: string }
export type Observation = {
  code: string; name: string; period: string; value: number; unit: string
  region: string; source: string; method: string; date: string; url: string
  category?: string; tags?: string; kind?: 'level' | 'reported'
}
export type Snapshot = Dataset & { rows: Observation[] }
type Result<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } }
export type WindowAction = 'minimize' | 'toggle-maximize' | 'close'
export type LocalAccount = { id: number; email: string; name: string; admin: 0 | 1 }
export type SeriesKey = [code: string, region: string, unit: string, frequency: 1 | 4 | 12]
export type ResearchPlan = { series: [number, SeriesKey][]; start: string; end: string }
export type AnalyzedObservation = Observation & { yoy: number | null; pop: number | null }
export type ResearchResult = { summary: string; series: { title: string; datasetId: number; rows: AnalyzedObservation[] }[] }
export type ForecastResult = [points: [string, number, number, number][],
  metrics: [number | null, number | null][], nextPeriod: string, estimates: [number, number] | null]
export type ItemKind = '方案' | '收藏' | '仪表盘' | '报告'
export type SavedItem = { id: number; kind: ItemKind; title: string; created: string }
export type RestoredItem = { kind: ItemKind; plan: ResearchPlan | null; notes: string; chart: ChartConfig | null; legacyDisplay?: { mode: ChartConfig['kind']; charts: Record<string, ChartConfig['kind']> } | null }
export type ImportFields = Record<'title' | 'source' | 'region' | 'unit' | 'method' | 'category' | 'tags', string>
export type ImportChoice = { token: string; title: string }
export type ImportPreview = { title: string; observations: number; quality: Partial<Record<'duplicate' | 'missing' | 'gaps', number>> }
export type ExportFormat = 'pdf' | 'xlsx' | 'csv'
export type SystemStatus = {
  sqlite: string; integrity: string; privateVersions: number; hours: number
  topics: { key: string; title: string; enabled: boolean; checked: number }[]
  accounts: { id: number; email: string; admin: 0 | 1; enabled: 0 | 1 }[]
  events: { time: string; kind: string; detail: string }[]
}

export interface DesktopBridge {
  account_status(): Promise<Result<LocalAccount | null>>
  authenticate(email: string, password: string, register: boolean): Promise<Result<LocalAccount>>
  sign_out(): Promise<Result<null>>
  rename_account(name: string): Promise<Result<LocalAccount>>
  change_password(current: string, next: string): Promise<Result<null>>
  research_analysis(plan: ResearchPlan): Promise<Result<ResearchResult>>
  research_forecast(plan: ResearchPlan): Promise<Result<ForecastResult[]>>
  research_local(plan: ResearchPlan, question: string, english: boolean): Promise<Result<string>>
  research_ask(plan: ResearchPlan, question: string): Promise<Result<string>>
  saved_items(): Promise<Result<SavedItem[]>>
  save_item(kind: ItemKind, title: string, plan: ResearchPlan | null, notes: string, chart: ChartConfig | null): Promise<Result<number>>
  restore_item(id: number): Promise<Result<RestoredItem>>
  choose_import(): Promise<Result<ImportChoice | null>>
  preview_import(token: string, values: ImportFields): Promise<Result<ImportPreview>>
  commit_import(token: string): Promise<Result<number>>
  edit_metadata(id: number, category: string, tags: string): Promise<Result<number>>
  export_template(): Promise<Result<boolean>>
  export_dataset(id: number): Promise<Result<boolean>>
  export_report(ext: ExportFormat, plan: ResearchPlan, notes: string): Promise<Result<boolean>>
  system_status(): Promise<Result<SystemStatus>>
  set_update_enabled(topic: string, enabled: boolean): Promise<Result<null>>
  manage_account(id: number, field: 'admin' | 'enabled'): Promise<Result<null>>
  check_update(topic: string): Promise<Result<string>>
  window_control(action: WindowAction): Promise<Result<null>>
  indicators(): Promise<Result<Overview>>
  catalog(limit: number): Promise<Result<Dataset[]>>
  visualization_templates(): Promise<Result<SavedTemplate[]>>
  save_visualization_template(name: string, config: ChartConfig): Promise<Result<SavedTemplate>>
  snapshot(id: number): Promise<Result<Snapshot>>
}
