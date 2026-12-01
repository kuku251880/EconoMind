import { useEffect, useMemo, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useLanguage } from '../i18n'
import { desktop } from '../services/desktop'
import type { Dataset, ImportChoice, ImportFields, ImportPreview, LocalAccount, ResearchPlan, Snapshot } from '../services/types'
import { Action, amount, Evidence, Feedback, message, Panel, researchKey, useDesktopTask } from './desktopControls'

const fields = [
  ['title', '数据集名称', 'Dataset name'], ['source', '来源', 'Source'], ['region', '地区', 'Region'],
  ['unit', '单位', 'Unit'], ['method', '统计口径', 'Definition'], ['category', '分类', 'Category'], ['tags', '标签', 'Tags'],
] as const
const emptyFields: ImportFields = { title: '', source: '', region: '', unit: '', method: '', category: '', tags: '' }

export default function DesktopData({ catalog, account, refresh, apply }: {
  catalog: Dataset[]; account: LocalAccount | null; refresh: () => Promise<void>; apply: (plan: ResearchPlan) => void
}) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const task = useDesktopTask()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [history, setHistory] = useState(false)
  const [selected, setSelected] = useState<number>()
  const [result, setResult] = useState<{ id: number; data?: Snapshot; error?: string }>()
  const [rowIndex, setRowIndex] = useState(0)
  const [page, setPage] = useState(0)
  const [importFile, setImportFile] = useState<ImportChoice>()
  const [defaults, setDefaults] = useState(emptyFields)
  const [preview, setPreview] = useState<ImportPreview>()
  const [editing, setEditing] = useState<{ category: string; tags: string }>()
  const categories = useMemo(() => [...new Set(catalog.flatMap(item => item.categories))].sort(), [catalog])
  const matches = useMemo(() => {
    const seen = new Set<string>()
    const terms = search.trim().toLocaleLowerCase().split(/\s+/)
    return catalog.filter(item => {
      const topic = String(item.private) + item.topic
      const newest = !seen.has(topic)
      seen.add(topic)
      const text = (item.title + ' ' + item.keywords).toLocaleLowerCase()
      return (history || newest) && (!category || item.categories.includes(category)) && terms.every(term => text.includes(term))
    })
  }, [catalog, category, history, search])
  const dataset = matches.find(item => item.id === selected) ?? matches[0]
  const id = dataset?.id
  useEffect(() => {
    if (!id) return
    let active = true
    desktop.snapshot(id).then(data => { if (active) setResult({ id, data }) },
      error => { if (active) setResult({ id, error: message(error) }) })
    return () => { active = false }
  }, [id])
  const current = result?.id === id ? result : undefined
  const rows = current?.data?.rows ?? []
  const row = rows[rowIndex] ?? rows[0]
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / 40) - 1))
  const slice = rows.slice(currentPage * 40, (currentPage + 1) * 40)
  const exported = async (exportFile: () => Promise<boolean>) => {
    if (await exportFile()) task.setNotice(t('文件已保存。', 'File saved.'))
  }
  return <section className="desktop-page">
    <h1 className="desktop-page-title">{t('数据中心', 'Data center')}</h1>
    <Feedback task={task} />
    <div className="desktop-feature-grid">
      <Panel title={t('数据集目录', 'Dataset library')}>
        <div className="desktop-form">
          <label>{t('搜索指标、分类或标签', 'Search indicators, categories or tags')}
            <input type="search" value={search} onChange={event => { setSearch(event.target.value); setEditing(undefined) }} />
          </label>
          <label>{t('分类', 'Category')}<select value={category} onChange={event => { setCategory(event.target.value); setEditing(undefined) }}>
            <option value="">{t('全部分类', 'All categories')}</option>
            {categories.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label className="desktop-check"><input type="checkbox" checked={history} onChange={event => { setHistory(event.target.checked); setEditing(undefined) }} />{t('历史版本', 'Release history')}</label>
        </div>
        <div className="desktop-tools">
          <Action disabled={task.pending} onClick={() => void task.run(() => exported(desktop.exportTemplate))}>{t('下载导入模板', 'Save import template')}</Action>
          {account
            ? <Action disabled={task.pending} onClick={() => void task.run(async () => {
                const file = await desktop.chooseImport()
                if (file) { setImportFile(file); setDefaults({ ...emptyFields, title: file.title }); setPreview(undefined) }
              })}>{t('导入文件', 'Import file')}</Action>
            : <NavLink to="/account">{t('登录以导入文件', 'Sign in to import files')}</NavLink>}
        </div>
        {matches.length ? <ul className="desktop-catalog-list">{matches.map(item =>
          <li key={item.id}><button type="button" className="desktop-catalog-entry" aria-pressed={item.id === id}
            onClick={() => { setSelected(item.id); setRowIndex(0); setPage(0); setEditing(undefined) }}>
            {item.title} · v{item.id}{item.private ? t(' · 私有', ' · Private') : ''}
          </button></li>)}</ul> : <p>{t('未找到匹配数据集。', 'No matching datasets.')}</p>}
      </Panel>
      <Panel title={t('数据预览', 'Data preview')}>
        {dataset && <>
          <h3>{dataset.title} · v{dataset.id}</h3>
          <p>{dataset.observations} {t('条观测', 'observations')} · {dataset.categories.join(' / ')}</p>
          <div className="desktop-tools">
            <Action disabled={!row || task.pending} onClick={() => {
              if (!row) return
              apply({ series: [[dataset.id, researchKey(row)]], start: '', end: '' })
              navigate('/analysis?dataset=' + dataset.id)
            }}>{t('导入分析', 'Analyze selection')}</Action>
            <Action disabled={task.pending} onClick={() => void task.run(() => exported(() => desktop.exportDataset(dataset.id)))}>{t('下载 CSV', 'Save CSV')}</Action>
            {dataset.private && row && <Action disabled={task.pending} onClick={() =>
              setEditing({ category: row.category ?? '', tags: row.tags ?? '' })}>{t('编辑分类与标签', 'Edit category and tags')}</Action>}
          </div>
          {editing && <form className="desktop-form" onSubmit={event => {
            event.preventDefault()
            void task.run(async () => {
              const next = await desktop.editMetadata(dataset.id, editing.category, editing.tags)
              await refresh()
              setSelected(next)
              setEditing(undefined)
            })
          }}>
            <label>{t('新分类', 'Category')}<input value={editing.category} maxLength={120} onChange={event => setEditing({ ...editing, category: event.target.value })} /></label>
            <label>{t('标签', 'Tags')}<input value={editing.tags} maxLength={512} onChange={event => setEditing({ ...editing, tags: event.target.value })} /></label>
            <div className="desktop-tools"><Action type="submit" disabled={task.pending}>{t('保存为新版本', 'Save new version')}</Action><Action onClick={() => setEditing(undefined)}>{t('取消', 'Cancel')}</Action></div>
          </form>}
          {current?.error && <p role="alert">{current.error}</p>}
          {!current && <p role="status">{t('正在读取观测…', 'Reading observations…')}</p>}
          {row && <Evidence row={row} version={dataset.id} />}
          {!!slice.length && <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>{[t('期次', 'Period'), t('指标', 'Indicator'), t('值', 'Value'), t('地区', 'Region'), t('来源', 'Source')].map(head => <th key={head} scope="col">{head}</th>)}</tr></thead>
              <tbody>{slice.map((item, index) => <tr key={index}>
                <th scope="row"><button className="desktop-action" type="button" onClick={() => setRowIndex(currentPage * 40 + index)}>{item.period}</button></th>
                <td>{item.name}</td><td>{amount.format(item.value)} {item.unit}</td><td>{item.region}</td><td>{item.source}</td>
              </tr>)}</tbody>
            </table>
          </div>}
          {rows.length > 40 && <div className="desktop-tools">
            <Action disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{t('上一页', 'Previous')}</Action>
            <span>{currentPage + 1} / {Math.ceil(rows.length / 40)}</span>
            <Action disabled={(currentPage + 1) * 40 >= rows.length} onClick={() => setPage(currentPage + 1)}>{t('下一页', 'Next')}</Action>
          </div>}
        </>}
      </Panel>
    </div>
    {importFile && <Panel title={t('导入数据集', 'Import dataset')}>
      <p>{t('文件列优先。以下字段补充缺省元数据。', 'File columns take precedence. These values fill missing metadata.')}</p>
      <form className="desktop-form desktop-form-columns" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => setPreview(await desktop.previewImport(importFile.token, defaults)))
      }}>
        {fields.map(([key, zh, en]) => <label key={key}>{t(zh, en)}<input required={key === 'title'} maxLength={key === 'title' ? 120 : 512}
          value={defaults[key]} onChange={event => { setDefaults({ ...defaults, [key]: event.target.value }); setPreview(undefined) }} /></label>)}
        <div className="desktop-tools">
          <Action type="submit" disabled={task.pending}>{t('校验并预览', 'Validate and preview')}</Action>
          <Action disabled={task.pending} onClick={() => { setImportFile(undefined); setPreview(undefined) }}>{t('取消', 'Cancel')}</Action>
        </div>
      </form>
      {preview && <div className="desktop-evidence">
        <p>{preview.observations} {t('条有效观测', 'valid observations')} · {t('重复', 'Duplicates')} {preview.quality.duplicate ?? 0} · {t('缺失行', 'Missing rows')} {preview.quality.missing ?? 0} · {t('缺期', 'Period gaps')} {preview.quality.gaps ?? 0}</p>
        <Action disabled={task.pending} onClick={() => void task.run(async () => {
          const id = await desktop.commitImport(importFile.token)
          setImportFile(undefined)
          setPreview(undefined)
          await refresh()
          const [first] = (await desktop.snapshot(id)).rows
          if (first) apply({ series: [[id, researchKey(first)]], start: '', end: '' })
          navigate('/analysis?dataset=' + id)
        })}>{t('确认导入', 'Confirm import')}</Action>
      </div>}
    </Panel>}
  </section>
}
