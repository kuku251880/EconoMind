import { useLanguage } from '../i18n'
import { ModulePlaceholder } from './ModulePlaceholder'

export function VisualizationPage() {
  const { t } = useLanguage()
  return (
    <ModulePlaceholder
      title={['可视化中心', 'Visualization']}
      description={['图表组合、面板保存与按单位分组的多图视图。', 'Chart combinations, saved panels and multi-chart views grouped by unit.']}
      status={['部分可用 · 组合面板仍在桌面端', 'Partial · saved combinations remain in the desktop app']}
      where={[
        'Web 版目前在经济分析页内提供折线图与对比图。保存组合、柱状与面积面板尚未迁移到浏览器端。',
        'The web build currently charts lines and comparisons inside economic analysis. Saved combinations, bar and area panels have not been migrated to the browser yet.',
      ]}
      to="/analysis"
      cta={['前往经济分析', 'Open economic analysis']}
    />
  )
}
