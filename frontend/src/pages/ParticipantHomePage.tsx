/** Главная личного кабинета участника. */
import { useEffect, useState } from 'react'
import { ParticipantApiError, fetchParticipantApplication } from '../api/participant.ts'
import type { ParticipantApplication } from '../api/participant.ts'
import { useParticipantAuth } from '../auth/participantAuthContext.ts'
import ParticipantHeader from '../components/ParticipantHeader.tsx'
import { STATUS_LABELS } from './applicationStatus.ts'
import {
  clearParticipantNotice,
  peekParticipantNotice,
} from './participantNotice.ts'

type Loaded = ParticipantApplication & { key: string }
type LoadError = { message: string; key: string }

type ParticipantHomePageProps = {
  onOpenApplication: () => void
  onChangePassword: () => void
  onAnnouncements: () => void
  onLoggedOut: () => void
}

function formatDate(value: string): string {
  const parts = value.slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : value
}

export default function ParticipantHomePage({
  onOpenApplication,
  onChangePassword,
  onAnnouncements,
  onLoggedOut,
}: ParticipantHomePageProps) {
  const { participant, logout, refresh } = useParticipantAuth()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [noticeLogin] = useState(() => peekParticipantNotice())
  const requestKey = String(reloadKey)

  useEffect(() => {
    clearParticipantNotice()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(reloadKey)
    fetchParticipantApplication(controller.signal)
      .then((payload) => {
        if (!active) return
        setData({ ...payload, key })
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof ParticipantApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setError({ message: err instanceof Error ? err.message : 'Не удалось загрузить заявку', key })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey, refresh, onLoggedOut])

  if (!participant) return null

  const submitLogout = async () => {
    if (isLoggingOut) return
    setLogoutError(null)
    setIsLoggingOut(true)
    try {
      await logout()
      onLoggedOut()
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Не удалось выйти. Попробуйте ещё раз.')
    } finally {
      setIsLoggingOut(false)
    }
  }

  const isLoading = data?.key !== requestKey && error?.key !== requestKey
  const currentError = error?.key === requestKey ? error : null
  const application = data?.key === requestKey ? data : null

  return (
    <div className="participant-page">
      <ParticipantHeader
        fullName={participant.full_name}
        isLoggingOut={isLoggingOut}
        onLogout={submitLogout}
      />
      <main className="dashboard-main participant-main">
        <p className="section-kicker">НЕвыезд · участник</p>
        <h1 className="dashboard-title">Личный кабинет</h1>
        {noticeLogin && (
          <div className="participant-notice" role="status">
            Анкета отправлена! Ваш логин для входа: <strong>{noticeLogin}</strong>
          </div>
        )}
        <div className="participant-login-box">
          <span>Твой логин</span>
          <strong>{participant.login}</strong>
        </div>
        {logoutError && <div className="auth-error" role="alert">{logoutError}</div>}
        {currentError ? (
          <div className="dashboard-state dashboard-error" role="alert">
            <p>{currentError.message}</p>
            <button className="btn-cta" onClick={() => setReloadKey((v) => v + 1)} type="button">Повторить</button>
          </div>
        ) : isLoading ? (
          <p className="dashboard-state" role="status">Загружаем заявку…</p>
        ) : application ? (
          <section className="participant-card">
            <p className="section-kicker">Моя заявка</p>
            <h2>{application.full_name}</h2>
            <p className="team-meta">Подана {formatDate(application.created_at)}</p>
            <p className="participant-status-row">
              Текущий статус:{' '}
              <span className={`status-badge status-${application.status}`}>{STATUS_LABELS[application.status]}</span>
            </p>
            <p className="team-meta">
              {application.team ? `Команда: ${application.team.name}` : 'Команда пока не назначена'}
              {application.curator ? ` · Куратор: ${application.curator.display_name}` : ''}
            </p>
            <div className="participant-actions">
              <button className="btn-cta" onClick={onOpenApplication} type="button">Моя анкета</button>
              <button className="dashboard-page-button" onClick={onAnnouncements} type="button">Объявления</button>
              <button className="dashboard-page-button" onClick={onChangePassword} type="button">Изменить пароль</button>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  )
}
