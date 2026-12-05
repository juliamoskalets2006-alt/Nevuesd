/** Объявления, доступные участнику: только published и его аудитория. */
import { useEffect, useState } from 'react'
import { AnnouncementsApiError, fetchParticipantAnnouncements } from '../api/announcements.ts'
import type { ParticipantAnnouncement } from '../api/announcements.ts'
import { useParticipantAuth } from '../auth/participantAuthContext.ts'
import ParticipantHeader from '../components/ParticipantHeader.tsx'
import { STATUS_LABELS } from './applicationStatus.ts'

type Loaded = { items: ParticipantAnnouncement[]; key: string }
type LoadError = { message: string; key: string }

function formatDateTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

type Props = { onBack: () => void; onLoggedOut: () => void }

export default function ParticipantAnnouncementsPage({ onBack, onLoggedOut }: Props) {
  const { participant, logout, refresh } = useParticipantAuth()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const requestKey = String(reloadKey)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(reloadKey)
    fetchParticipantAnnouncements(controller.signal)
      .then((payload) => {
        if (!active) return
        setData({ items: payload.items, key })
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof AnnouncementsApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setError({ message: err instanceof Error ? err.message : 'Не удалось загрузить объявления', key })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey, refresh, onLoggedOut])

  if (!participant) return null
  const submitLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    setLogoutError(null)
    try {
      await logout()
      onLoggedOut()
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Не удалось выйти.')
    } finally {
      setIsLoggingOut(false)
    }
  }
  const isLoading = data?.key !== requestKey && error?.key !== requestKey
  const currentError = error?.key === requestKey ? error : null
  const items = data?.key === requestKey ? data.items : []

  return (
    <div className="participant-page">
      <ParticipantHeader fullName={participant.full_name} isLoggingOut={isLoggingOut} onLogout={submitLogout} />
      <main className="dashboard-main participant-main">
        <a className="dashboard-back" href="/participant" onClick={(e) => { e.preventDefault(); onBack() }}>
          ← В личный кабинет
        </a>
        {logoutError && <div className="auth-error" role="alert">{logoutError}</div>}
        <p className="section-kicker">НЕвыезд · участник</p>
        <h1 className="dashboard-title">Объявления</h1>
        {currentError ? (
          <div className="dashboard-state dashboard-error" role="alert">
            <p>{currentError.message}</p>
            <button className="btn-cta" onClick={() => setReloadKey((v) => v + 1)} type="button">Повторить</button>
          </div>
        ) : isLoading ? (
          <p className="dashboard-state" role="status">Загружаем объявления…</p>
        ) : items.length === 0 ? (
          <p className="dashboard-state">Пока нет объявлений.</p>
        ) : (
          <ul className="announcement-list">
            {items.map((item) => (
              <li className="announcement-card" key={item.id}>
                <div className="announcement-head">
                  <h2>{item.title}</h2>
                  <span className="team-meta">{formatDateTime(item.published_at)}</span>
                </div>
                <p className="announcement-body">{item.body}</p>
                {item.audience === 'team' && item.team_name && (
                  <p className="team-meta">Для команды: {item.team_name}</p>
                )}
                {item.audience === 'status' && item.target_status && (
                  <p className="team-meta">
                    Для статуса: {STATUS_LABELS[item.target_status]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
