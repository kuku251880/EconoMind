import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Database, UserRound } from 'lucide-react'
import { LanguageToggle, useLanguage } from '../i18n'
import { Page, PageHeader, Card } from '../ui/Layout'
import { Button } from '../ui/Button'
import { ChangePasswordForm } from '../ChangePasswordForm'
import { ThemeToggleButton } from '../ThemeToggle'
import type { Account } from '../api'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 last:border-b-0">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="text-[12.5px] text-text-2">{children}</span>
    </div>
  )
}

export function AccountPage({ account }: { account: Account }) {
  const { t, language } = useLanguage()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState(params.get('panel') === 'password')

  useEffect(() => {
    setEditing(params.get('panel') === 'password')
  }, [params])

  function togglePassword(next: boolean) {
    setEditing(next)
    const updated = new URLSearchParams(params)
    if (next) updated.set('panel', 'password')
    else updated.delete('panel')
    setParams(updated, { replace: true })
  }

  return (
    <Page>
      <PageHeader
        title={t('用户中心', 'Account')}
        description={t('账号信息、密码与显示偏好。研究数据按账号隔离。', 'Account details, password and display preferences. Research data is scoped to your account.')}
      />

      <div className="grid gap-4 pt-6 lg:grid-cols-2">
        <Card className="p-5" as="section">
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold tracking-[-0.01em]">
            <UserRound size={14} strokeWidth={1.7} className="text-muted" aria-hidden="true" />
            {t('账号', 'Account')}
          </h2>
          <div className="mt-3">
            <Row label={t('邮箱', 'Email')}>{account.email}</Row>
            <Row label={t('数据集权限', 'Dataset access')}>{t('本人导入与共享数据', 'Own imports and shared data')}</Row>
            <Row label={t('登录会话', 'Session')}>{t('HttpOnly Cookie · 可在下方修改密码后失效', 'HttpOnly cookie · revoked when the password changes')}</Row>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => togglePassword(true)}>
              {t('修改密码', 'Change password')}
            </Button>
          </div>
        </Card>

        <Card className="p-5" as="section">
          <h2 className="text-[13.5px] font-semibold tracking-[-0.01em]">{t('显示偏好', 'Display preferences')}</h2>
          <div className="mt-3">
            <Row label={t('主题', 'Theme')}>
              <span className="flex items-center gap-2">
                {t('深色 / 浅色', 'Dark / light')}
                <ThemeToggleButton />
              </span>
            </Row>
            <Row label={t('界面语言', 'Interface language')}>
              <span className="flex items-center gap-2">
                {language === 'zh' ? t('简体中文', 'Simplified Chinese') : t('English', 'English')}
                <LanguageToggle />
              </span>
            </Row>
            <Row label={t('数字格式', 'Number format')}>{t('等宽数字 · 千分位分组', 'Tabular figures · grouped thousands')}</Row>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-faint">
            {t('偏好保存在本机浏览器，不影响其他设备。', 'Preferences are stored in this browser only.')}
          </p>
        </Card>
      </div>

      {editing && (
        <div className="mt-4">
          <ChangePasswordFormPanel onCancel={() => togglePassword(false)} />
        </div>
      )}

      <Card className="mt-4 p-5" as="section">
        <h2 className="flex items-center gap-2 text-[13.5px] font-semibold tracking-[-0.01em]">
          <Database size={14} strokeWidth={1.7} className="text-muted" aria-hidden="true" />
          {t('数据与来源', 'Data and sources')}
        </h2>
        <p className="mt-2 max-w-[70ch] text-[12px] leading-relaxed text-muted">
          {t(
            '内置专题的数值、单位、统计周期与发布日期随前端快照发布，逐条附国家统计局原表链接。个人导入的数据集默认仅本人可见。',
            'Built-in topics ship with their values, units, period and release date in the frontend snapshot, each with an NBS source link. Imported datasets are private to your account by default.',
          )}
        </p>
        <Link to="/data" className="mt-3 inline-flex items-center gap-1 text-[12px] text-brand-text no-underline hover:underline">
          {t('打开数据中心', 'Open the data center')}
          <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </Card>
    </Page>
  )
}

function ChangePasswordFormPanel({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="[&>section]:mt-0">
      <ChangePasswordForm onCancel={onCancel} onChanged={() => window.location.reload()} />
    </div>
  )
}
