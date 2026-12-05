/** Собственная анкета участника без редактирования. */
import { useEffect, useState } from 'react'
import { ParticipantApiError, fetchParticipantApplication } from '../api/participant.ts'
import type { ParticipantApplication } from '../api/participant.ts'
import { useParticipantAuth } from '../auth/participantAuthContext.ts'
import ParticipantHeader from '../components/ParticipantHeader.tsx'
import { STATUS_LABELS } from './applicationStatus.ts'

type Loaded = ParticipantApplication & { key: string }
type LoadError = { message: string; key: string }

function formatDate(value: string): string {
  const parts = value.slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : value
}

function formatDateTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function yesNo(value: string): string {
  return value === 'yes' ? 'Да' : 'Нет'
}

function safeUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function LinkValue({ value, label }: { value: string | null; label: string }) {
  const url = safeUrl(value)
  if (!value) return <span>—</span>
  if (!url) return <span>{value}</span>
  return <a className="detail-link" href={url} rel="noopener noreferrer" target="_blank">{label}</a>
}

type ParticipantApplicationPageProps = {
  onBack: () => void
  onLoggedOut: () => void
}

export default function ParticipantApplicationPage({ onBack, onLoggedOut }: ParticipantApplicationPageProps) {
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
        setError({ message: err instanceof Error ? err.message : 'Не удалось загрузить анкету', key })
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
  const application = data?.key === requestKey ? data : null

  return (
    <div className="participant-page">
      <ParticipantHeader fullName={participant.full_name} isLoggingOut={isLoggingOut} onLogout={submitLogout} />
      <main className="dashboard-main application-detail participant-main">
        <a className="dashboard-back" href="/participant" onClick={(e) => { e.preventDefault(); onBack() }}>
          ← В личный кабинет
        </a>
        {logoutError && <div className="auth-error" role="alert">{logoutError}</div>}
        {currentError ? (
          <div className="dashboard-state dashboard-error" role="alert">
            <p>{currentError.message}</p>
            <button className="btn-cta" onClick={() => setReloadKey((v) => v + 1)} type="button">Повторить</button>
          </div>
        ) : isLoading || !application ? (
          <p className="dashboard-state" role="status">Загружаем анкету…</p>
        ) : (
          <>
            <p className="section-kicker">Моя заявка № {application.id}</p>
            <h1 className="dashboard-title">{application.full_name}</h1>
            <p className="participant-status-row">
              <span className={`status-badge status-${application.status}`}>{STATUS_LABELS[application.status]}</span>
              <span className="team-meta">Последнее изменение: {formatDateTime(application.last_status_changed_at)}</span>
            </p>

            <section className="detail-block participant-block" aria-labelledby="p-main">
              <h2 id="p-main">Личные данные</h2>
              <dl className="detail-grid">
                <div><dt>Дата рождения</dt><dd>{formatDate(application.birth_date)}</dd></div>
                <div><dt>Возраст</dt><dd>{application.age}</dd></div>
                <div><dt>Курс</dt><dd>{application.course}</dd></div>
                <div><dt>Дата подачи</dt><dd>{formatDate(application.created_at)}</dd></div>
                <div><dt>Telegram</dt><dd><LinkValue value={application.telegram} label="Написать в Telegram" /></dd></div>
                <div><dt>ВКонтакте</dt><dd><LinkValue value={application.vk} label="Открыть ВКонтакте" /></dd></div>
              </dl>
            </section>

            <section className="detail-block participant-block" aria-labelledby="p-about">
              <h2 id="p-about">О себе</h2>
              <dl className="detail-grid">
                <div><dt>Организации</dt><dd>{application.organizations || '—'}</dd></div>
                <div><dt>Источник</dt><dd>{application.source || '—'}</dd></div>
                <div className="detail-wide"><dt>Мотивация</dt><dd className="detail-text">{application.motivation}</dd></div>
                <div className="detail-wide"><dt>Интересные факты</dt><dd className="detail-text">{application.facts || 'Не указано'}</dd></div>
                <div><dt>Мем</dt><dd><LinkValue value={application.meme} label="Открыть мем" /></dd></div>
              </dl>
            </section>

            <section className="detail-block participant-block" aria-labelledby="p-org">
              <h2 id="p-org">Организационные вопросы</h2>
              <dl className="detail-grid">
                <div><dt>Был(а) на НЕвыезде</dt><dd>{yesNo(application.visited)}</dd></div>
                <div><dt>Готов(а) внести взнос</dt><dd>{yesNo(application.fee)}</dd></div>
                <div><dt>Команда</dt><dd>{application.team?.name ?? 'Пока не назначена'}</dd></div>
                <div><dt>Куратор</dt><dd>{application.curator?.display_name ?? 'Пока не назначен'}</dd></div>
              </dl>
            </section>

            <section className="detail-block detail-health participant-block" aria-labelledby="p-health">
              <h2 id="p-health">Здоровье</h2>
              <dl className="detail-grid">
                <div><dt>Особенности здоровья</dt><dd>{yesNo(application.health)}</dd></div>
                <div className="detail-wide"><dt>Дополнительные сведения</dt><dd className="detail-text">{application.health_details || '—'}</dd></div>
              </dl>
            </section>

            <section className="detail-block participant-block" aria-labelledby="p-consents">
              <h2 id="p-consents">Согласия</h2>
              {application.consents ? (
                <ul className="detail-consents">
                  <li>Правила мероприятия: {application.consents.consent_school ? 'Да' : 'Нет'}</li>
                  <li>Ответственность за себя и здоровье: {application.consents.consent_responsibility ? 'Да' : 'Нет'}</li>
                  <li>Условия возврата взноса: {application.consents.consent_refund ? 'Да' : 'Нет'}</li>
                </ul>
              ) : <p className="detail-muted">Данные согласий отсутствуют.</p>}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
