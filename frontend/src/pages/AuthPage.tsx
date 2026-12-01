import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Database, KeyRound, ArrowRight } from 'lucide-react'
import { submitCredentials, errorMessage } from '../api'
import type { Account } from '../api'
import { minimumPasswordLength, passwordMinimumHint } from '../ChangePasswordForm'
import { LanguageToggle, useLanguage } from '../i18n'
import type { UiText } from '../i18n'
import { ThemeToggleButton } from '../ThemeToggle'
import { BrandLockup } from '../app/Brand'
import { Button } from '../ui/Button'
import { Field, TextInput } from '../ui/Field'

/**
 * Sign-in / registration.
 *
 * Authentication behaviour is unchanged from the previous screen: same endpoint,
 * same validation order, same messages. Only the surface is new.
 */
export function AuthPage({ initialError, passwordChanged, onLogin }: {
  initialError: UiText | null
  passwordChanged: boolean
  onLogin: (account: Account) => void
}) {
  const { t } = useLanguage()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError)
  const [notice, setNotice] = useState(false)
  const [pending, setPending] = useState(false)
  const registering = mode === 'register'
  const emailRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [mode])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (registering && [...password].length < minimumPasswordLength) {
      setError(passwordMinimumHint)
      return
    }
    setPending(true)
    setError(null)
    setNotice(false)
    try {
      const account = await submitCredentials(mode, email, password)
      if (registering) {
        setMode('login')
        setPassword('')
        setNotice(true)
        emailRef.current?.focus()
      } else {
        onLogin(account)
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setPending(false)
    }
  }

  function switchMode() {
    setMode(registering ? 'login' : 'register')
    setPassword('')
    setError(null)
    setNotice(false)
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between px-5 py-4 sm:px-10">
        <Link to="/" className="text-text no-underline">
          <BrandLockup />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggleButton />
          <LanguageToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-6 sm:py-12">
        <div className="grid w-full max-w-[1000px] overflow-hidden rounded-lg border border-line bg-card shadow-card lg:grid-cols-[1.05fr_1fr]">
          {/* Brand panel: graph paper + one hairline chart. No gradient. */}
          <div className="relative hidden min-h-[440px] flex-col justify-between overflow-hidden border-r border-line bg-raised p-10 lg:flex">
            <div className="pointer-events-none absolute inset-0 eco-paper" aria-hidden="true" />
            <div className="relative">
              <p className="text-[11px] tracking-[0.08em] text-brand-text">ECONOMIND</p>
              <h2 className="mt-4 max-w-[16ch] text-[26px] font-semibold leading-[1.2] tracking-[-0.025em] text-text">
                {t('把官方发布表留在每一个数字旁边。', 'Keep the official release next to every number.')}
              </h2>
            </div>
            <svg viewBox="0 0 360 130" className="relative mt-8 w-full" aria-hidden="true">
              <g stroke="var(--eco-line)" strokeWidth="1">
                <line x1="0" y1="129" x2="360" y2="129" />
                <line x1="0" y1="86" x2="360" y2="86" strokeDasharray="2 6" />
                <line x1="0" y1="43" x2="360" y2="43" strokeDasharray="2 6" />
              </g>
              <path
                d="M0 104 L45 96 L90 99 L135 74 L180 66 L225 61 L270 40 L315 33 L360 36"
                fill="none"
                stroke="var(--eco-brand)"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="360" cy="36" r="2.8" fill="var(--eco-brand)" />
            </svg>
            <dl className="relative mt-2 grid grid-cols-3 gap-4 border-t border-line pt-5 text-[11px]">
              {[
                { k: t('季度专题', 'Quarterly topics'), v: '3' },
                { k: t('覆盖季度', 'Quarters'), v: '12' },
                { k: t('数据起始', 'First period'), v: '2023-Q1' },
              ].map(item => (
                <div key={item.k}>
                  <dt className="text-faint">{item.k}</dt>
                  <dd className="mt-1 text-[13px] font-medium text-text-2 eco-num">{item.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <section className="px-6 py-9 sm:px-10 sm:py-12">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="w-fit text-[20px] font-semibold tracking-[-0.02em] text-text focus-visible:outline-none"
            >
              {registering ? t('创建账号', 'Create an account') : t('登录 EconoMind', 'Sign in to EconoMind')}
            </h1>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
              {registering
                ? t('使用邮箱和至少 8 位密码注册，数据默认仅自己可见。', 'Register with an email and at least 8 characters. Your data stays private by default.')
                : t('使用注册邮箱继续，研究范围与数据权限按账号隔离。', 'Continue with your registered email. Scope and data access stay scoped to your account.')}
            </p>

            <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
              <Field label={t('邮箱', 'Email')} htmlFor="email">
                <TextInput
                  ref={emailRef}
                  id="email"
                  type="email"
                  placeholder="name@example.com"
                  autoComplete="username"
                  required
                  maxLength={254}
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                />
              </Field>
              <Field
                label={t('密码', 'Password')}
                htmlFor="password"
                hint={registering ? t(...passwordMinimumHint) : undefined}
              >
                <TextInput
                  id="password"
                  type="password"
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? minimumPasswordLength : undefined}
                  maxLength={128}
                  required
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                />
              </Field>

              {error && (
                <p role="alert" className="rounded-md border border-line bg-neg-soft px-3 py-2 text-[12.5px] text-neg">
                  {t(...error)}
                </p>
              )}
              {passwordChanged && !registering && !notice && (
                <p role="status" className="rounded-md border border-line bg-raised px-3 py-2 text-[12.5px] text-text-2">
                  {t('密码已更新，请使用新密码登录。', 'Password updated. Sign in with your new password.')}
                </p>
              )}
              {notice && (
                <p role="status" className="rounded-md border border-line bg-raised px-3 py-2 text-[12.5px] text-text-2">
                  {t('注册成功，请登录。', 'Account created. Please sign in.')}
                </p>
              )}

              <Button type="submit" disabled={pending} className="w-full">
                {pending ? t('请稍候…', 'Please wait…') : registering ? t('注册', 'Register') : t('登录', 'Sign in')}
              </Button>
            </form>

            <button
              type="button"
              disabled={pending}
              onClick={switchMode}
              className="mt-3 h-9 w-full rounded-md border-0 bg-transparent text-[12.5px] font-normal text-brand-text transition-colors duration-150 hover:bg-hover disabled:opacity-55"
            >
              {registering ? t('已有账号，去登录', 'Already have an account? Sign in') : t('没有账号，去注册', 'Need an account? Register')}
            </button>

            <div className="mt-8 space-y-2 border-t border-line pt-5 text-[11px] leading-relaxed text-faint">
              <p className="flex items-start gap-1.5">
                <Database size={12} strokeWidth={1.7} className="mt-0.5 flex-none" aria-hidden="true" />
                {t('内置数据来自国家统计局公开发布表，目录内附原始链接。', 'Built-in data comes from public NBS releases with original links in the catalog.')}
              </p>
              <p className="flex items-start gap-1.5">
                <KeyRound size={12} strokeWidth={1.7} className="mt-0.5 flex-none" aria-hidden="true" />
                {t('密码使用 Argon2id 哈希，会话存放在 HttpOnly Cookie。', 'Passwords use Argon2id hashing; sessions live in HttpOnly cookies.')}
              </p>
              <p className="pt-1">
                <Link to="/" className="inline-flex items-center gap-1 text-faint no-underline hover:text-text-2">
                  {t('先浏览首页概览', 'Browse the overview first')}
                  <ArrowRight size={11} strokeWidth={1.8} aria-hidden="true" />
                </Link>
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
