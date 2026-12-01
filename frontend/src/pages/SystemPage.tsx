import { useLanguage } from '../i18n'
import { ModulePlaceholder } from './ModulePlaceholder'

export function SystemPage() {
  const { t } = useLanguage()
  return (
    <ModulePlaceholder
      title={['系统管理', 'System']}
      description={['目录版本、官方发布检查与运行状态。', 'Catalog versions, official release checks and runtime state.']}
      status={['规划中 · 现有能力在数据中心内', 'Planned · current capability lives in the data center']}
      where={[
        '目录版本历史、手动检查官方发布与后台检查状态，目前位于数据中心各专题页内。账号角色与运行时监控尚未在 Web 版提供。',
        'Catalog version history, manual release checks and background check status currently sit inside each topic in the data center. Account roles and runtime monitoring are not yet available in the web build.',
      ]}
      to="/data"
      cta={['前往数据中心', 'Open the data center']}
    />
  )
}
