import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useLanguage } from '../i18n'
import { desktop } from '../services/desktop'
import type { LocalAccount, RestoredItem, SavedItem, SystemStatus } from '../services/types'
import { Action, Feedback, message, Panel, useDesktopTask } from './desktopControls'

export function DesktopAccount({ account, onIdentity, onProfile, onRestore }: {
  account: LocalAccount | null; onIdentity: (user: LocalAccount | null) => void
  onProfile: (user: LocalAccount) => void; onRestore: (item: RestoredItem) => void
}) {
  const { t } = useLanguage()
  const task = useDesktopTask()
  const [items, setItems] = useState<SavedItem[]>()
  const [listError, setListError] = useState('')
  const [email, setEmail] = useState('')
  const [secret, setSecret] = useState('')
  const [displayName, setDisplayName] = useState(account?.name ?? '')
  const [changing, setChanging] = useState(false)
  const [password, setPassword] = useState({ old: '', next: '', confirm: '' })

  useEffect(() => {
    if (!account?.id) return
    let active = true
    desktop.library().then(result => { if (active) setItems(result) },
      error => { if (active) setListError(message(error)) })
    return () => { active = false }
  }, [account?.id])

  function authenticate(register: boolean) {
    void task.run(async () => {
      const user = await desktop.authenticate(email, secret, register)
      setSecret('')
      onIdentity(user)
    })
  }

  const labels = { '方案': t('分析方案', 'Analysis view'), '收藏': t('收藏', 'Favorite'),
    '仪表盘': t('仪表盘', 'Dashboard'), '报告': t('报告', 'Report') }

  return <section className="desktop-page">
    <h1 className="desktop-page-title">{t('用户中心', 'Account')}</h1>
    <Feedback task={task} />
    <div className="desktop-feature-grid">
      <Panel title={t('本地账户', 'Local account')}>
        {account ? <>
          <p>{account.email} · {account.admin ? t('管理员', 'Administrator') : t('成员', 'Member')}</p>
          <form className="desktop-form" onSubmit={event => {
            event.preventDefault()
            void task.run(async () => {
              const user = await desktop.renameAccount(displayName)
              setDisplayName(user.name)
              onProfile(user)
              task.setNotice(t('显示名称已保存。', 'Display name saved.'))
            })
          }}>
            <label>{t('显示名称', 'Display name')}<input required maxLength={80} value={displayName} onChange={event => setDisplayName(event.target.value)} /></label>
            <div className="desktop-tools">
              <Action type="submit" disabled={task.pending}>{t('保存姓名', 'Save name')}</Action>
              <Action disabled={task.pending} onClick={() => setChanging(!changing)}>{t('修改密码', 'Change password')}</Action>
              <Action disabled={task.pending} onClick={() => void task.run(async () => {
                await desktop.signOut()
                onIdentity(null)
              })}>{t('退出登录', 'Sign out')}</Action>
            </div>
          </form>
          {changing && <form className="desktop-form" onSubmit={event => {
            event.preventDefault()
            void task.run(async () => {
              if (password.next !== password.confirm) throw new Error(t('两次输入的新密码不同。', 'The new passwords do not match.'))
              await desktop.changePassword(password.old, password.next)
              setPassword({ old: '', next: '', confirm: '' })
              onIdentity(null)
            })
          }}>
            {([['old', t('当前密码', 'Current password')], ['next', t('新密码', 'New password')],
              ['confirm', t('确认新密码', 'Confirm new password')]] as const).map(([key, title]) =>
              <label key={key}>{title}<input type="password" required minLength={key === 'old' ? undefined : 8} maxLength={512}
                autoComplete={key === 'old' ? 'current-password' : 'new-password'}
                value={password[key]} onChange={event => setPassword({ ...password, [key]: event.target.value })} /></label>)}
            <Action type="submit" disabled={task.pending}>{t('更新密码并退出', 'Update password and sign out')}</Action>
          </form>}
        </> : <form className="desktop-form" onSubmit={event => {
          event.preventDefault()
          authenticate((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'register')
        }}>
          <label>{t('邮箱', 'Email')}<input type="email" autoComplete="username" value={email} required maxLength={254} onChange={event => setEmail(event.target.value)} /></label>
          <label>{t('密码', 'Password')}<input type="password" autoComplete="current-password" value={secret} required maxLength={512} onChange={event => setSecret(event.target.value)} /></label>
          <div className="desktop-tools">
            <button className="desktop-action" type="submit" disabled={task.pending}>{t('登录', 'Sign in')}</button>
            <button className="desktop-action" type="submit" value="register" disabled={task.pending}>{t('注册本地账号', 'Register locally')}</button>
          </div>
          <p>{t('首个本地账号为管理员。注册密码至少八个字符。', 'The first local account is the administrator. Registration requires at least eight characters.')}</p>
        </form>}
      </Panel>
      <Panel title={t('工作区与收藏', 'Workspace and saved items')}>
        {!account && <p>{t('登录后可保存和恢复工作成果。', 'Sign in to save and reopen your work.')}</p>}
        {listError && <p role="alert">{listError}</p>}
        {account && !items && !listError && <p role="status">{t('正在读取保存项目…', 'Loading saved items…')}</p>}
        {items?.length === 0 && <p>{t('暂无保存项目。', 'No saved items yet.')}</p>}
        {!!items?.length && <ul className="desktop-catalog-list">
          {items.map(item => <li key={item.id} className="desktop-tools">
            <Action disabled={task.pending} onClick={() => void task.run(async () => onRestore(await desktop.restoreItem(item.id)))}>{item.title}</Action>
            <span>{labels[item.kind]} · {new Date(item.created).toLocaleString()}</span>
          </li>)}
        </ul>}
      </Panel>
    </div>
  </section>
}

export function DesktopSystem({ account, refresh }: { account: LocalAccount | null; refresh: () => Promise<void> }) {
  const { t } = useLanguage()
  const task = useDesktopTask()
  const { run } = task
  const [status, setStatus] = useState<SystemStatus>()
  const [loadError, setLoadError] = useState('')
  const [target, setTarget] = useState<number>()
  const load = async () => {
    const data = await desktop.systemStatus()
    setStatus(data)
    setLoadError('')
  }
  useEffect(() => {
    if (!account?.admin) return
    let active = true
    desktop.systemStatus().then(data => {
      if (active) setStatus(data)
    }, failure => {
      if (active) setLoadError(message(failure))
    })
    return () => { active = false }
  }, [account?.admin, run])
  const mutate = (operation: () => Promise<unknown>) => void run(async () => { await operation(); await load() })
  return <section className="desktop-page">
    <h1 className="desktop-page-title">{t('系统管理', 'System management')}</h1>
    {!account?.admin ? <p>{t('仅管理员可访问。', 'Administrator access required.')} <NavLink to="/account">{t('用户中心', 'Account')}</NavLink></p> : <>
      <Feedback task={task} />
      {loadError && <p role="alert">{loadError}</p>}
      <div className="desktop-tools"><Action disabled={task.pending} onClick={() => void run(load)}>{t('刷新状态', 'Refresh status')}</Action></div>
      {status && <div className="desktop-feature-grid">
        <Panel title={t('运行状态与数据源', 'Status and data sources')}>
          <p>SQLite {status.sqlite} · {t('完整性', 'Integrity')} {status.integrity}</p>
          <p>{t('私人版本', 'Private versions')} {status.privateVersions} · {t('检查间隔（小时）', 'Check interval (hours)')} {status.hours}</p>
          {status.topics.map(topic => <div key={topic.key} className="desktop-topic">
            <h3>{topic.title}</h3>
            {!!topic.checked && <p>{t('上次成功检查', 'Last successful check')} · {new Date(topic.checked * 1000).toLocaleString()}</p>}
            <div className="desktop-tools">
              <label className="desktop-check"><input type="checkbox" checked={topic.enabled} disabled={task.pending}
                onChange={event => { const enabled = event.target.checked; mutate(() => desktop.setUpdateEnabled(topic.key, enabled)) }} />
                {t('自动更新', 'Auto-update')}</label>
              <Action disabled={task.pending} onClick={() => void run(async () => {
                try {
                  const result = await desktop.checkUpdate(topic.key)
                  await refresh()
                  task.setNotice(result)
                } finally {
                  await load()
                }
              })}>{t('立即检查', 'Check now')}</Action>
            </div>
          </div>)}
        </Panel>
        <Panel title={t('账号与运行日志', 'Accounts and activity')}>
          <label className="desktop-form">{t('本地账号', 'Local accounts')}
            <select value={target ?? ''} onChange={event => setTarget(Number(event.target.value) || undefined)}>
              <option value="">{t('选择其他账号', 'Select another account')}</option>
              {status.accounts.map(user => <option key={user.id} value={user.id} disabled={user.id === account.id}>{user.email} · {user.admin ? t('管理员', 'Admin') : t('成员', 'Member')} · {user.enabled ? t('启用', 'Enabled') : t('停用', 'Disabled')}</option>)}
            </select>
          </label>
          <div className="desktop-tools">
            <Action disabled={task.pending || !target} onClick={() => target && mutate(() => desktop.manageAccount(target, 'admin'))}>{t('切换管理权限', 'Toggle admin')}</Action>
            <Action disabled={task.pending || !target} onClick={() => target && mutate(() => desktop.manageAccount(target, 'enabled'))}>{t('启用／停用', 'Enable / disable')}</Action>
          </div>
          <div className="desktop-scroll overflow-x-auto"><table className="w-full text-sm">
            <thead><tr><th scope="col">UTC</th><th scope="col">{t('任务', 'Task')}</th><th scope="col">{t('日志', 'Log')}</th></tr></thead>
            <tbody>{status.events.map((event, index) => <tr key={index}><td>{event.time}</td><td>{event.kind}</td><td>{event.detail}</td></tr>)}</tbody>
          </table></div>
        </Panel>
      </div>}
    </>}
  </section>
}
