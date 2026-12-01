import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DataCenter } from '../DataCenter'
import { DatasetWorkspace } from '../DatasetWorkspace'
import { useLanguage } from '../i18n'
import { Page, PageHeader } from '../ui/Layout'
import { ScopeBar } from '../ui/ScopeBar'
import { useWorkspace } from '../app/WorkspaceContext'

/**
 * Data center. The catalog and import panels are the existing components,
 * mounted unchanged inside the new frame.
 */
export function DataPage() {
  const { t } = useLanguage()
  const { explore, analyze } = useWorkspace()
  const navigate = useNavigate()
  const [view, setView] = useState<'catalog' | 'library'>('catalog')
  const [busy, setBusy] = useState(false)

  return (
    <Page>
      <PageHeader
        title={t('数据中心', 'Data center')}
        description={t(
          '内置专题来自国家统计局发布的季度、月度与年度数据，逐条保留原表链接；也可以导入自己的 CSV。',
          'Built-in topics come from NBS quarterly, monthly and annual releases with per-row source links; you can also import your own CSV.',
        )}
      />
      <div className="pt-4">
        <ScopeBar />
      </div>
      <div className="mb-4 mt-4 inline-flex flex-wrap gap-0.5 rounded-lg bg-raised p-[3px]" role="group" aria-label={t('数据来源', 'Dataset source')}>
        {(
          [
            ['catalog', t('内置数据集', 'Built-in datasets')],
            ['library', t('CSV 导入与记录', 'CSV imports and history')],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            disabled={busy}
            onClick={() => setView(value)}
            className={
              'h-8 rounded-md border-0 px-3.5 text-[12.5px] font-normal transition-colors duration-150 ' +
              (view === value ? 'bg-card text-text shadow-card' : 'bg-transparent text-muted hover:text-text')
            }
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'catalog' ? (
        <DataCenter
          busy={busy}
          setBusy={setBusy}
          onImported={(filters, source, codes) => {
            analyze(filters, source, codes)
            navigate('/analysis')
          }}
        />
      ) : (
        <DatasetWorkspace
          onExplore={record => {
            explore(record)
            navigate('/analysis')
          }}
          uploading={busy}
          setUploading={setBusy}
        />
      )}
    </Page>
  )
}
