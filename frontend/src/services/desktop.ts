import type { ChartConfig } from '../visualization/model'
import type { DesktopBridge, ExportFormat, ImportFields, ItemKind, ResearchPlan, WindowAction } from './types'
const bridge = () => (window as Window & { pywebview?: { api?: DesktopBridge } }).pywebview?.api
let pending: Promise<DesktopBridge> | undefined
function connect() {
  const api = bridge()
  if (api?.catalog) return Promise.resolve(api)
  return pending ??= new Promise<DesktopBridge>((resolve, reject) => {
    function ready() {
      const api = bridge()
      if (!api?.catalog) return
      clearTimeout(timer)
      window.removeEventListener('pywebviewready', ready)
      resolve(api)
    }
    const timer = window.setTimeout(() => {
      window.removeEventListener('pywebviewready', ready)
      reject(new Error('本地数据服务连接超时 / Desktop data service timed out'))
    }, 8000)
    window.addEventListener('pywebviewready', ready)
    ready()
  }).catch(error => { pending = undefined; throw error })
}
async function read<T>(call: (api: DesktopBridge) => Promise<{ ok: true; data: T } | { ok: false; error: { message: string } }>) {
  const result = await call(await connect())
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}
export const desktop = {
  accountStatus: () => read(api => api.account_status()),
  authenticate: (email: string, password: string, register: boolean) => read(api => api.authenticate(email, password, register)),
  signOut: () => read(api => api.sign_out()),
  renameAccount: (name: string) => read(api => api.rename_account(name)),
  changePassword: (current: string, next: string) => read(api => api.change_password(current, next)),
  analysis: (plan: ResearchPlan) => read(api => api.research_analysis(plan)),
  forecast: (plan: ResearchPlan) => read(api => api.research_forecast(plan)),
  localQuery: (plan: ResearchPlan, question: string, english: boolean) => read(api => api.research_local(plan, question, english)),
  ask: (plan: ResearchPlan, question: string) => read(api => api.research_ask(plan, question)),
  library: () => read(api => api.saved_items()),
  saveItem: (kind: ItemKind, title: string, plan: ResearchPlan | null, notes: string, chart: ChartConfig | null) => read(api => api.save_item(kind, title, plan, notes, chart)),
  restoreItem: (id: number) => read(api => api.restore_item(id)),
  chooseImport: () => read(api => api.choose_import()),
  previewImport: (token: string, values: ImportFields) => read(api => api.preview_import(token, values)),
  commitImport: (token: string) => read(api => api.commit_import(token)),
  editMetadata: (id: number, category: string, tags: string) => read(api => api.edit_metadata(id, category, tags)),
  exportTemplate: () => read(api => api.export_template()),
  exportDataset: (id: number) => read(api => api.export_dataset(id)),
  exportReport: (ext: ExportFormat, plan: ResearchPlan, notes: string) => read(api => api.export_report(ext, plan, notes)),
  systemStatus: () => read(api => api.system_status()),
  setUpdateEnabled: (topic: string, enabled: boolean) => read(api => api.set_update_enabled(topic, enabled)),
  manageAccount: (id: number, field: 'admin' | 'enabled') => read(api => api.manage_account(id, field)),
  checkUpdate: (topic: string) => read(api => api.check_update(topic)),
  windowControl: (action: WindowAction) => read(api => api.window_control(action)),
  overview: () => read(api => api.indicators()),
  catalog: () => read(api => api.catalog(500)),
  visualizationTemplates: () => read(api => api.visualization_templates()),
  saveVisualizationTemplate: (name: string, config: ChartConfig) => read(api => api.save_visualization_template(name, config)),
  snapshot: (id: number) => read(api => api.snapshot(id)),
}
