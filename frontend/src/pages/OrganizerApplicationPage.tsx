/**
 * Полная заявка участника в кабинете организатора.
 *
 * Чувствительные данные показываются только здесь, за серверной сессией. Статус
 * меняется через backend-матрицу, а допустимые варианты приходят из API. История
 * обновляется повторной загрузкой заявки после успешного PATCH.
 */

import { useEffect, useRef, useState } from 'react'
import {
  fetchOrganizerApplication,
  OrganizerApiError,
  updateOrganizerApplicationStatus,
} from '../api/organizer.ts'
import {
  resetParticipantPassword,
  setParticipantActive,
} from '../api/participantAdmin.ts'
import type {
  ApplicationDetail,
  ApplicationStatus,
  StatusHistoryItem,
} from '../api/organizer.ts'
import { useAuth } from '../auth/authContext.ts'
import OrganizerHeader from '../components/OrganizerHeader.tsx'
import { HISTORY_STATUS_LABELS, STATUS_LABELS } from './applicationStatus.ts'

type LoadedApplication = ApplicationDetail & { key: string }

type LoadError = {
  message: string
  key: string
  notFound: boolean
}

function formatDate(value: string): string {
  const parts = value.slice(0, 10).split('-')
  if (parts.length !== 3) return value
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function yesNo(value: string): string {
  return value === 'yes' ? 'Да' : 'Нет'
}

function consentLabel(value: boolean): string {
  return value ? 'Да' : 'Нет'
}

function safeExternalUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function ExternalLink({ value }: { value: string | null }) {
  const url = safeExternalUrl(value)
  if (!value) return <span>—</span>
  if (!url) return <span>{value}</span>
  return (
    <a className="detail-link" href={url} rel="noopener noreferrer" target="_blank">
      {value}
    </a>
  )
}

function HistoryRow({ event }: { event: StatusHistoryItem }) {
  return (
    <li className="detail-history-row">
      <div>
        <span className={`status-badge status-${event.previous_status}`}>
          {HISTORY_STATUS_LABELS[event.previous_status]}
        </span>
        <span className="detail-history-arrow">→</span>
        <span className={`status-badge status-${event.new_status}`}>
          {HISTORY_STATUS_LABELS[event.new_status]}
        </span>
      </div>
      <div className="detail-history-meta">
        <span>{event.organizer_login}</span>
        <time dateTime={event.changed_at}>{formatDateTime(event.changed_at)}</time>
      </div>
    </li>
  )
}

type OrganizerApplicationPageProps = {
  applicationId: number
  onBack: () => void
  onLoggedOut: () => void
}

export default function OrganizerApplicationPage({
  applicationId,
  onBack,
  onLoggedOut,
}: OrganizerApplicationPageProps) {
  const { organizer, logout, refresh } = useAuth()
  const [data, setData] = useState<LoadedApplication | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedStatus, setSelectedStatus] = useState<ApplicationStatus | ''>('')
  const [isUpdating, setIsUpdating] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [participantPassword, setParticipantPassword] = useState('')
  const [accountError, setAccountError] = useState<string | null>(null)
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null)
  const [accountBusy, setAccountBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const updatingRef = useRef(false)
  const requestKey = `${applicationId}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = `${applicationId}|${reloadKey}`

    fetchOrganizerApplication(applicationId, controller.signal)
      .then((payload) => {
        if (!active) return
        setData({ ...payload, key })
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof OrganizerApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setError({
          message: err instanceof Error ? err.message : 'Не удалось загрузить заявку',
          key,
          notFound: err instanceof OrganizerApiError && err.status === 404,
        })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [applicationId, reloadKey, refresh, onLoggedOut])

  if (!organizer) return null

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
  const allowedStatuses = application?.allowed_transitions ?? []
  const allowedSelected = selectedStatus !== '' && allowedStatuses.includes(selectedStatus)

  const submitStatus = async () => {
    if (!application || !allowedSelected || updatingRef.current) return
    updatingRef.current = true
    setIsUpdating(true)
    setUpdateError(null)
    setSuccess(null)
    try {
      await updateOrganizerApplicationStatus(application.id, selectedStatus)
      setSelectedStatus('')
      setSuccess('Статус обновлён.')
      setReloadKey((value) => value + 1)
    } catch (err) {
      if (err instanceof OrganizerApiError && err.status === 401) {
        await refresh()
        onLoggedOut()
        return
      }
      if (err instanceof OrganizerApiError && err.status === 409) {
        setUpdateError('Этот переход статуса больше недоступен. Обновите страницу.')
      } else if (err instanceof OrganizerApiError && err.status === 422) {
        setUpdateError('Недопустимый статус.')
      } else {
        setUpdateError(err instanceof Error ? err.message : 'Не удалось изменить статус.')
      }
    } finally {
      updatingRef.current = false
      setIsUpdating(false)
    }
  }

  const toggleParticipantActive = async () => {
    if (!application?.participant_account || accountBusy) return
    setAccountBusy(true)
    setAccountError(null)
    setAccountSuccess(null)
    try {
      await setParticipantActive(application.id, !application.participant_account.is_active)
      setAccountSuccess('Доступ к личному кабинету изменён.')
      setReloadKey((value) => value + 1)
    } catch (err) {
      if (err instanceof OrganizerApiError && err.status === 401) {
        await refresh()
        onLoggedOut()
      } else {
        setAccountError(err instanceof Error ? err.message : 'Не удалось изменить доступ.')
      }
    } finally {
      setAccountBusy(false)
    }
  }

  const resetPassword = async () => {
    if (!application || participantPassword.length < 8 || accountBusy) {
      setAccountError('Временный пароль должен быть не короче 8 символов.')
      return
    }
    setAccountBusy(true)
    setAccountError(null)
    setAccountSuccess(null)
    try {
      await resetParticipantPassword(application.id, participantPassword)
      setParticipantPassword('')
      setAccountSuccess('Временный пароль установлен. Передайте его участнику.')
    } catch (err) {
      if (err instanceof OrganizerApiError && err.status === 401) {
        await refresh()
        onLoggedOut()
      } else {
        setAccountError(err instanceof Error ? err.message : 'Не удалось изменить пароль.')
      }
    } finally {
      setAccountBusy(false)
    }
  }

  return (
    <div className="dashboard-page">
      <OrganizerHeader
        isLoggingOut={isLoggingOut}
        login={organizer.login}
        onLogout={submitLogout}
        section="applications"
      />

      <main className="dashboard-main application-detail">
        <a
          className="dashboard-back"
          href="/organizer"
          onClick={(event) => {
            event.preventDefault()
            onBack()
          }}
        >
          ← К списку заявок
        </a>

        {logoutError && (
          <div className="auth-error" role="alert">
            {logoutError}
          </div>
        )}

        {currentError?.notFound ? (
          <p className="dashboard-state">Заявка не найдена.</p>
        ) : currentError ? (
          <div className="dashboard-state dashboard-error" role="alert">
            <p>{currentError.message}</p>
            <button
              className="btn-cta"
              onClick={() => setReloadKey((value) => value + 1)}
              type="button"
            >
              Повторить
            </button>
          </div>
        ) : isLoading || !application ? (
          <p className="dashboard-state" role="status">
            Загружаем заявку…
          </p>
        ) : (
          <>
            <div className="application-detail-head">
              <div>
                <p className="section-kicker">Заявка № {application.id}</p>
                <h1 className="dashboard-title">{application.full_name}</h1>
              </div>
              <span className={`status-badge status-${application.status}`}>
                {STATUS_LABELS[application.status]}
              </span>
            </div>

            <section className="detail-block" aria-labelledby="detail-main">
              <h2 id="detail-main">Основная информация</h2>
              <dl className="detail-grid">
                <div>
                  <dt>ФИО</dt>
                  <dd>{application.full_name}</dd>
                </div>
                <div>
                  <dt>Дата рождения</dt>
                  <dd>{formatDate(application.birth_date)}</dd>
                </div>
                <div>
                  <dt>Возраст</dt>
                  <dd>{application.age}</dd>
                </div>
                <div>
                  <dt>Курс и направление</dt>
                  <dd>{application.course}</dd>
                </div>
                <div>
                  <dt>Дата подачи</dt>
                  <dd>{formatDate(application.created_at)}</dd>
                </div>
                <div>
                  <dt>Статус</dt>
                  <dd>{STATUS_LABELS[application.status]}</dd>
                </div>
              </dl>
            </section>

            <section className="detail-block" aria-labelledby="detail-contacts">
              <h2 id="detail-contacts">Контакты</h2>
              <dl className="detail-grid">
                <div>
                  <dt>Telegram</dt>
                  <dd>
                    <ExternalLink value={application.telegram} />
                  </dd>
                </div>
                <div>
                  <dt>ВКонтакте</dt>
                  <dd>
                    <ExternalLink value={application.vk} />
                  </dd>
                </div>
              </dl>
            </section>

            <section className="detail-block" aria-labelledby="detail-motivation">
              <h2 id="detail-motivation">Интересы и мотивация</h2>
              <dl className="detail-grid">
                <div>
                  <dt>Студенческие организации</dt>
                  <dd>{application.organizations || '—'}</dd>
                </div>
                <div>
                  <dt>Источник информации</dt>
                  <dd>{application.source || '—'}</dd>
                </div>
                <div className="detail-wide">
                  <dt>Мотивация и ожидания</dt>
                  <dd className="detail-text">{application.motivation}</dd>
                </div>
                <div className="detail-wide">
                  <dt>Три факта о себе</dt>
                  <dd className="detail-text">{application.facts}</dd>
                </div>
                <div>
                  <dt>Любимый мем</dt>
                  <dd>
                    <ExternalLink value={application.meme} />
                  </dd>
                </div>
              </dl>
            </section>

            <section className="detail-block" aria-labelledby="detail-org">
              <h2 id="detail-org">Организационные вопросы</h2>
              <dl className="detail-grid">
                <div>
                  <dt>Был(а) на НЕвыезде раньше</dt>
                  <dd>{yesNo(application.visited)}</dd>
                </div>
                <div>
                  <dt>Готов(а) внести взнос</dt>
                  <dd>{yesNo(application.fee)}</dd>
                </div>
              </dl>
            </section>

            <section className="detail-block detail-health" aria-labelledby="detail-health">
              <h2 id="detail-health">Здоровье</h2>
              <dl className="detail-grid">
                <div>
                  <dt>Особенности здоровья</dt>
                  <dd>{yesNo(application.health)}</dd>
                </div>
                <div className="detail-wide">
                  <dt>Дополнительные сведения</dt>
                  <dd className="detail-text">{application.health_details || '—'}</dd>
                </div>
              </dl>
            </section>

            <section className="detail-block" aria-labelledby="detail-consents">
              <h2 id="detail-consents">Согласия</h2>
              {application.consents ? (
                <ul className="detail-consents">
                  <li>
                    Соблюдение правил мероприятия:{' '}
                    {consentLabel(application.consents.consent_school)}
                  </li>
                  <li>
                    Ответственность за себя и здоровье:{' '}
                    {consentLabel(application.consents.consent_responsibility)}
                  </li>
                  <li>
                    Условия возврата взноса: {consentLabel(application.consents.consent_refund)}
                  </li>
                </ul>
              ) : (
                <p className="detail-muted">Данные согласий отсутствуют.</p>
              )}
            </section>

            <section className="detail-block" aria-labelledby="detail-history">
              <h2 id="detail-history">История статусов</h2>
              {application.history.length === 0 ? (
                <p className="detail-muted">Изменений пока нет.</p>
              ) : (
                <ol className="detail-history">
                  {application.history.map((event) => (
                    <HistoryRow
                      event={event}
                      key={`${event.changed_at}-${event.organizer_login}-${event.new_status}`}
                    />
                  ))}
                </ol>
              )}
            </section>

            <section className="detail-block" aria-labelledby="detail-account">
              <h2 id="detail-account">Личный кабинет участника</h2>
              {application.participant_account ? (
                <>
                  <dl className="detail-grid">
                    <div>
                      <dt>Логин</dt>
                      <dd>{application.participant_account.login}</dd>
                    </div>
                    <div>
                      <dt>Статус доступа</dt>
                      <dd>{application.participant_account.is_active ? 'Активен' : 'Деактивирован'}</dd>
                    </div>
                  </dl>
                  <div className="participant-actions">
                    <button
                      className="dashboard-page-button"
                      disabled={accountBusy}
                      onClick={() => void toggleParticipantActive()}
                      type="button"
                    >
                      {application.participant_account.is_active ? 'Деактивировать доступ' : 'Активировать доступ'}
                    </button>
                  </div>
                  <div className="participant-reset-form">
                    <label className="dashboard-field">
                      <span>Новый временный пароль</span>
                      <input
                        maxLength={1024}
                        minLength={8}
                        onChange={(event) => setParticipantPassword(event.target.value)}
                        type="password"
                        value={participantPassword}
                      />
                    </label>
                    <button
                      className="btn-cta"
                      disabled={accountBusy}
                      onClick={() => void resetPassword()}
                      type="button"
                    >
                      Установить пароль
                    </button>
                  </div>
                  {accountError && <div className="auth-error" role="alert">{accountError}</div>}
                  {accountSuccess && <p className="detail-success" role="status">{accountSuccess}</p>}
                </>
              ) : (
                <p className="detail-muted">Личный кабинет не создан (старая заявка).</p>
              )}
            </section>

            <section className="detail-block detail-status" aria-labelledby="detail-status">
              <h2 id="detail-status">Управление статусом</h2>
              <p className="detail-current">
                Текущий статус:{' '}
                <span className={`status-badge status-${application.status}`}>
                  {STATUS_LABELS[application.status]}
                </span>
              </p>

              {allowedStatuses.length === 0 ? (
                <p className="detail-muted">Для этого статуса переходов нет.</p>
              ) : (
                <form
                  className="detail-status-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void submitStatus()
                  }}
                >
                  <label className="dashboard-field">
                    <span>Новый статус</span>
                    <select
                      onChange={(event) =>
                        setSelectedStatus(event.target.value as ApplicationStatus | '')
                      }
                      value={allowedSelected ? selectedStatus : ''}
                    >
                      <option value="">Выберите статус</option>
                      {allowedStatuses.map((status) => (
                        <option key={status} value={status}>
                          {STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="btn-cta"
                    disabled={!allowedSelected || isUpdating}
                    type="submit"
                  >
                    {isUpdating ? 'Сохраняем…' : 'Изменить статус'}
                  </button>
                </form>
              )}

              {updateError && (
                <div className="auth-error" role="alert">
                  {updateError}
                </div>
              )}
              {success && (
                <p className="detail-success" role="status">
                  {success}
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
