/**
 * Страница входа организатора.
 *
 * Логин и пароль живут только в состоянии формы и уходят одним POST. После успеха
 * провайдер авторизации обновляет контекст, а роут переводит на заглушку панели.
 */

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../auth/authContext.ts'
import Logo from '../components/Logo.tsx'

type OrganizerLoginPageProps = {
  onSuccess: () => void
}

export default function OrganizerLoginPage({ onSuccess }: OrganizerLoginPageProps) {
  const { login } = useAuth()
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
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="organizer-login-title">
        <Logo />
        <p className="section-kicker">Панель организатора</p>
        <h1 className="auth-title" id="organizer-login-title">
          Вход
        </h1>
        <p className="auth-lead">Доступ только для организаторов НЕвыезда.</p>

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

          <button className="btn-cta auth-submit" disabled={isSubmitting} type="submit">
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
