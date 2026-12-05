/** Отдельная страница входа участника. */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useParticipantAuth } from '../auth/participantAuthContext.ts'
import Logo from '../components/Logo.tsx'

type ParticipantLoginPageProps = { onSuccess: () => void }

export default function ParticipantLoginPage({ onSuccess }: ParticipantLoginPageProps) {
  const { login } = useParticipantAuth()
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
    <main className="auth-page participant-auth-page">
      <section className="auth-card participant-auth-card" aria-labelledby="participant-login-title">
        <Logo />
        <p className="section-kicker">Личный кабинет</p>
        <h1 className="auth-title" id="participant-login-title">Вход участника</h1>
        <p className="auth-lead">
          Личный кабинет создается автоматически после заполнения и отправки анкеты.
          Если ты уже отправлял заявку, войди с логином и паролем, которые придумал сам.
        </p>
        <a className="btn-cta participant-submit participant-apply-link" href="/#apply">
          Подать заявку
        </a>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <form className="auth-form" onSubmit={submit}>
          <label className="auth-field">
            <span>Логин</span>
            <input autoComplete="username" name="login" onChange={(e) => setLoginValue(e.target.value)} required type="text" value={loginValue} />
          </label>
          <label className="auth-field">
            <span>Пароль</span>
            <input autoComplete="current-password" name="password" onChange={(e) => setPassword(e.target.value)} required type="password" value={password} />
          </label>
          <button className="btn-cta auth-submit participant-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Вход…' : 'Войти'}
          </button>
        </form>
        <a className="auth-home-link" href="/">На главную</a>
      </section>
    </main>
  )
}
