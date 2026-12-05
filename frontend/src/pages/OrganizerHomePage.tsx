/**
 * Заглушка панели организатора после входа.
 *
 * Полноценная панель появится на следующем этапе. Сейчас страница подтверждает
 * авторизацию, показывает логин и даёт безопасно выйти из серверной сессии.
 */

import { useState } from 'react'
import { useAuth } from '../auth/authContext.ts'
import Logo from '../components/Logo.tsx'

type OrganizerHomePageProps = {
  onLoggedOut: () => void
}

export default function OrganizerHomePage({ onLoggedOut }: OrganizerHomePageProps) {
  const { organizer, logout } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!organizer) return null

  const submitLogout = async () => {
    if (isSubmitting) return
    setError(null)
    setIsSubmitting(true)
    try {
      await logout()
      onLoggedOut()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выйти. Попробуйте ещё раз.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card auth-card-wide" aria-labelledby="organizer-home-title">
        <Logo />
        <p className="section-kicker">Панель организатора</p>
        <h1 className="auth-title" id="organizer-home-title">
          Вы вошли
        </h1>
        <p className="auth-lead">
          Авторизация прошла успешно. Панель управления заявками появится на следующем этапе.
        </p>

        <dl className="auth-facts">
          <div>
            <dt>Логин</dt>
            <dd>{organizer.login}</dd>
          </div>
        </dl>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <button className="btn-cta auth-submit" disabled={isSubmitting} onClick={submitLogout} type="button">
          {isSubmitting ? 'Выход…' : 'Выйти'}
        </button>

        <a className="auth-home-link" href="/">
          На главную
        </a>
      </section>
    </main>
  )
}
