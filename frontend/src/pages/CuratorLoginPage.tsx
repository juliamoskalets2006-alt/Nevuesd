/**
 * Отдельная страница входа куратора.
 */

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useCuratorAuth } from '../auth/curatorAuthContext.ts'
import Logo from '../components/Logo.tsx'

type CuratorLoginPageProps = {
  onSuccess: () => void
}

export default function CuratorLoginPage({ onSuccess }: CuratorLoginPageProps) {
  const { login } = useCuratorAuth()
  const [loginValue, setLoginValue] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return
    setError(null)
    setIsSubmitting(true)
    try {
      await login(loginValue, password)
      onSuccess()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти. Попробуйте ещё раз.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page curator-auth-page">
      <section className="auth-card curator-auth-card" aria-labelledby="curator-login-title">
        <Logo />
        <p className="section-kicker">Кабинет куратора</p>
        <h1 className="auth-title" id="curator-login-title">
          Вход куратора
        </h1>
        <p className="auth-lead">Доступ только для кураторов, назначенных организатором.</p>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <form className="auth-form" onSubmit={submit}>
          <label className="auth-field">
            <span>Логин</span>
            <input
              autoComplete="username"
              name="login"
              onChange={(event) => setLoginValue(event.target.value)}
              required
              type="text"
              value={loginValue}
            />
          </label>
          <label className="auth-field">
            <span>Пароль</span>
            <input
              autoComplete="current-password"
              name="password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          <button className="btn-cta auth-submit curator-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Вход…' : 'Войти'}
          </button>
        </form>

        <a className="auth-home-link" href="/">
          На главную
        </a>
      </section>
    </main>
  )
}
