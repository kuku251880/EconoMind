import { useLanguage } from '../i18n'
import { ModulePlaceholder } from './ModulePlaceholder'

export function AssistantPage() {
  const { t } = useLanguage()
  return (
    <ModulePlaceholder
      title={['AI 智能助手', 'AI assistant']}
      description={['用自然语言提问，回答附带可回查的数据引用。', 'Ask in plain language and get answers with verifiable citations.']}
      status={['需配置密钥 · 当前入口在经济分析页', 'Key required · currently inside economic analysis']}
      where={[
        '问答与研究报告初稿需要服务端设置 DEEPSEEK_API_KEY。配置完成后，可在经济分析页的「AI 研究助手」中使用，回答会逐段标注来源编号。',
        'Q&A and report drafts require DEEPSEEK_API_KEY on the server. Once configured, they are available under “AI research assistant” inside economic analysis, with a source ID on every paragraph.',
      ]}
      to="/analysis"
      cta={['前往经济分析', 'Open economic analysis']}
    />
  )
}
