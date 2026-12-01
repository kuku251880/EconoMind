import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage, listDatasets, uploadDataset } from './api'
import type { DatasetRecord } from './api'
import { useLanguage } from './i18n'
import type { UiText } from './i18n'

export function DatasetWorkspace({ onExplore, uploading, setUploading }: {
  uploading: boolean
  setUploading: (value: boolean) => void
  onExplore: (record: DatasetRecord) => void
}) {
  const { t } = useLanguage()
  const [records, setRecords] = useState<DatasetRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visible = records.filter(record => record.source.toLowerCase().includes(query) || String(record.id) === query.replace(/^#/, ''))
  const [error, setError] = useState<UiText | null>(null)
  const [notice, setNotice] = useState<number | null>(null)
  const [filename, setFilename] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    listDatasets(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setRecords(data) },
      (failure: unknown) => { if (!controller.signal.aborted) setError(errorMessage(failure)) },
    ).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setUploading(true)
    setError(null)
    setNotice(null)
    try {
      const result = await uploadDataset(new FormData(form))
      form.reset()
      setFilename('')
      setNotice(result.dataset_id)
      try {
        const updated = await listDatasets()
        setRecords(updated)
        setSearch('')
      } catch {
        setError(['文件已导入。请刷新页面以更新导入记录。', 'The file was imported. Refresh to update import history.'])
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="library-grid">
      <section className="panel min-w-0" aria-labelledby="upload-title">
        <div className="section-heading"><h2 id="upload-title">{t("导入本地 CSV", "Import a CSV file")}</h2></div>
        <form className="import-fields" onSubmit={upload}>
          <label>{t("数据来源", "Data source")}
            <input name="source" required maxLength={200} placeholder={t("例如：课程样例", "Example: Course sample")} />
          </label>
          <label className="min-w-0">
            {t('CSV 文件', 'CSV file')}
            <input type="file" name="file" accept=".csv,text/csv" required className="peer sr-only"
              aria-label={t('CSV 文件', 'CSV file')}
              onChange={(event) => setFilename(event.target.files?.[0]?.name ?? '')} />
            <span className="mt-1.5 flex h-9 cursor-pointer items-center gap-3 rounded-md border border-line bg-input px-2.5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#08715d]">
              <span className="shrink-0 font-semibold">{t('选择文件', 'Choose file')}</span>
              <span className="truncate font-normal text-muted">{filename || t('未选择文件', 'No file selected')}</span>
            </span>
          </label>
          <button type="submit" disabled={loading || uploading}>{uploading ? t("正在导入…", "Importing…") : t("导入 CSV", "Import CSV")}</button>
          <p className="text-[11px] text-muted import-help">{t("UTF-8 · 最多 2 MiB · 列名 code, period, value", "UTF-8 · Up to 2 MiB · Columns: code, period, value")}</p>
        </form>
        {error && <p role="alert" className="px-5 pb-3 text-[12.5px] text-red-800">{t(...error)}</p>}
        {notice && <p role="status" className="px-5 pb-3 text-[12.5px] text-pos">{t(`已导入数据集 #${notice}，可在导入记录中开始分析。`, `Dataset #${notice} is ready in your import history.`)}</p>}
      </section>
      <section className="panel min-w-0" aria-labelledby="imports-title">
        <div className="section-heading"><h2 id="imports-title">{t('已导入的数据集', 'Imported datasets')}</h2></div>
        {records.length > 0 && <label className="mx-5 mb-3">{t('按名称或编号查找', 'Find by name or ID')}
          <input type="search" value={search} onChange={e => setSearch(e.target.value)} />
        </label>}
        {loading && <p role="status" className="border-t border-stone-100 px-5 py-4 text-[12.5px]">{t("正在读取导入记录…", "Loading import history…")}</p>}
        {!loading && records.length === 0 && !error && (
          <p className="border-t border-stone-100 px-5 py-4 text-[12.5px] text-muted">{t("还没有可查询的数据集。", "No datasets to browse yet.")}</p>
        )}
        {records.length > 0 && visible.length === 0 && <p className="notice" role="status">{t("没有匹配的导入记录。", "No matching imports.")}</p>}
        {visible.length > 0 && (
          <ul className="history-list divide-y divide-stone-100 border-t border-stone-100">
            {visible.map((record) => (
              <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <div className="min-w-0">
                  <div className="break-words text-[12.5px] font-semibold">#{record.id} · {record.source}</div>
                  <div className="mt-1 text-[11px] text-muted">
                    {record.owned ? t("我的导入", "My import") : t("共享数据", "Shared dataset")} · {t(`${record.observation_count} 条观测值`, `${record.observation_count} observations`)}
                  </div>
                </div>
                <button type="button" className="secondary-button" onClick={() => onExplore(record)}
                  disabled={uploading || record.observation_count === 0}>
                  {t('开始分析', 'Analyze dataset')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}