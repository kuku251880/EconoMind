import { useLanguage } from '../i18n'
import { ModulePlaceholder } from './ModulePlaceholder'

export function ReportsPage() {
  const { t } = useLanguage()
  return (
    <ModulePlaceholder
      title={['研究报告', 'Research reports']}
      description={['汇集研究范围、统计摘要、图表与来源的研究报告。', 'Reports assembled from scope, summary, charts and sources.']}
      status={['初稿可用 · PDF 与 Excel 导出仅在桌面端', 'Drafts available · PDF and Excel export are desktop-only']}
      where={[
        '报告初稿可在经济分析页的「AI 研究助手」中生成，引用逐条对应数据集与期次。归档与导出功能由桌面版提供。',
        'Report drafts can be generated from “AI research assistant” inside economic analysis, with citations tied to a dataset and period. Archiving and export are provided by the desktop build.',
      ]}
      to="/analysis"
      cta={['前往经济分析', 'Open economic analysis']}
    />
  )
}
