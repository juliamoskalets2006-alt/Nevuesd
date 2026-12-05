/** Смена пароля участника. */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { ParticipantApiError, changeParticipantPassword } from '../api/participant.ts'
import { useParticipantAuth } from '../auth/participantAuthContext.ts'
import ParticipantHeader from '../components/ParticipantHeader.tsx'

type Props = { onBack: () => void; onLoggedOut: () => void }

export default function ParticipantChangePasswordPage({ onBack, onLoggedOut }: Props) {
  const { participant, logout, refresh } = useParticipantAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  if (!participant) return null

  const submitLogout = async () => {
    if (isLoggingOut) return
    setLogoutError(null)
    setIsLoggingOut(true)
    try {
      await logout()
      onLoggedOut()
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Не удалось выйти.')
    } finally {
      setIsLoggingOut(false)
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return
    setError(null)
    setSuccess(null)
    if (newPassword.length < 8) {
      setError('Новый пароль должен быть не короче 8 символов.')
      return
    }
    if (newPassword !== confirmation) {
      setError('Новые пароли не совпадают.')
      return
    }
    setIsSubmitting(true)
    try {
      await changeParticipantPassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmation('')
      setSuccess('Пароль изменён.')
    } catch (err) {
      if (err instanceof ParticipantApiError && err.status === 401) {
        await refresh()
        onLoggedOut()
        return
      }
      setError(err instanceof Error ? err.message : 'Не удалось изменить пароль.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="participant-page">
      <ParticipantHeader fullName={participant.full_name} isLoggingOut={isLoggingOut} onLogout={submitLogout} />
      <main className="dashboard-main participant-main">
        <a className="dashboard-back" href="/participant" onClick={(e) => { e.preventDefault(); onBack() }}>
          ← В личный кабинет
        </a>
        {logoutError && <div className="auth-error" role="alert">{logoutError}</div>}
        <section className="participant-card participant-password-card" aria-labelledby="change-password-title">
          <p className="section-kicker">Безопасность</p>
          <h1 id="change-password-title" className="dashboard-title">Изменить пароль</h1>
          {error && <div className="auth-error" role="alert">{error}</div>}
          {success && <p className="detail-success" role="status">{success}</p>}
          <form className="auth-form" onSubmit={submit}>
            <label className="auth-field">
              <span>Текущий пароль</span>
              <input autoComplete="current-password" onChange={(e) => setCurrentPassword(e.target.value)} required type="password" value={currentPassword} />
            </label>
            <label className="auth-field">
              <span>Новый пароль</span>
              <input autoComplete="new-password" maxLength={1024} minLength={8} onChange={(e) => setNewPassword(e.target.value)} required type="password" value={newPassword} />
            </label>
            <label className="auth-field">
              <span>Повторите новый пароль</span>
              <input autoComplete="new-password" maxLength={1024} minLength={8} onChange={(e) => setConfirmation(e.target.value)} required type="password" value={confirmation} />
            </label>
            <button className="btn-cta participant-submit" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Сохраняем…' : 'Изменить пароль'}
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}
