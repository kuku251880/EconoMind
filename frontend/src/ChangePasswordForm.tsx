import { useState } from 'react'
import type { FormEvent } from 'react'
import { changePassword, errorMessage } from './api'
import { useLanguage } from './i18n'
import type { UiText } from './i18n'

export const minimumPasswordLength = 8
export const passwordMinimumHint: UiText = ['密码至少 8 个字符。', 'Use at least 8 characters.']

export function ChangePasswordForm({ onChanged, onCancel }: {
  onChanged: () => void
  onCancel: () => void
}) {
  const { t } = useLanguage()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<UiText | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ([...next].length < minimumPasswordLength) {
      setError(passwordMinimumHint)
      return
    }
    if (next !== confirmation) {
      setError(['两次输入的新密码不一致。', 'The new passwords do not match.'])
      return
    }
    setPending(true)
    setError(null)
    try {
      await changePassword(current, next)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
      setPending(false)
    }
  }

  return <section className="panel mb-5 max-w-md p-5" aria-labelledby="password-title">
    <h2 id="password-title" className="text-lg font-semibold">{t('修改密码', 'Change password')}</h2>
    <form className="mt-3 space-y-3" onSubmit={submit}>
      <fieldset className="space-y-3" disabled={pending}>
        <label>{t('当前密码', 'Current password')}
          <input autoFocus type="password" autoComplete="current-password" required maxLength={128}
            value={current} onChange={e => setCurrent(e.target.value)} />
        </label>
        <label>{t('新密码', 'New password')}
          <input type="password" autoComplete="new-password" required minLength={minimumPasswordLength} maxLength={128}
            value={next} onChange={e => setNext(e.target.value)} />
        </label>
        <label>{t('确认新密码', 'Confirm new password')}
          <input type="password" autoComplete="new-password" required maxLength={128}
            value={confirmation} onChange={e => setConfirmation(e.target.value)} />
        </label>
      </fieldset>
      <p className="text-[12px] text-muted">{t(...passwordMinimumHint)} {t('保存后需要重新登录。', 'You will need to sign in again after saving.')}</p>
      {error && <p role="alert" className="text-sm text-red-800">{t(...error)}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending}>{t('保存新密码', 'Save new password')}</button>
        <button type="button" className="secondary-button" disabled={pending} onClick={onCancel}>{t('取消', 'Cancel')}</button>
      </div>
    </form>
  </section>
}