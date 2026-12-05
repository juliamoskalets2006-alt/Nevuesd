/**
 * Кабинет организатора: сводка и список заявок.
 *
 * Данные приходят только с защищённого API: статистика, поиск, фильтр и пагинация
 * считаются на backend. Таблица на мобильных превращается в карточки через CSS,
 * поэтому разметка одна и без горизонтальной прокрутки.
 */

import { useEffect, useState } from 'react'
import { fetchOrganizerApplications, OrganizerApiError } from '../api/organizer.ts'
import type {
  ApplicationList,
  ApplicationStats,
  ApplicationStatus,
} from '../api/organizer.ts'
import { useAuth } from '../auth/authContext.ts'
import Logo from '../components/Logo.tsx'

const PAGE_SIZE = 10

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  new: 'Новая',
  under_review: 'На рассмотрении',
  approved: 'Одобрена',
  rejected: 'Отклонена',
}

type LoadedApplications = ApplicationList & { key: string }

type LoadError = {
  message: string
  key: string
}

const STATUS_OPTIONS: Array<{ value: ApplicationStatus | ''; label: string }> = [
  { value: '', label: 'Все статусы' },
  { value: 'new', label: STATUS_LABELS.new },
  { value: 'under_review', label: STATUS_LABELS.under_review },
  { value: 'approved', label: STATUS_LABELS.approved },
  { value: 'rejected', label: STATUS_LABELS.rejected },
]

function formatDate(value: string): string {
  const date = value.slice(0, 10)
  const parts = date.split('-')
  if (parts.length !== 3) return value
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

type OrganizerHomePageProps = {
  onLoggedOut: () => void
}

export default function OrganizerHomePage({ onLoggedOut }: OrganizerHomePageProps) {
  const { organizer, logout, refresh } = useAuth()
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ApplicationStatus | ''>('')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<LoadedApplications | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const requestKey = `${search}|${status}|${offset}|${reloadKey}`

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setOffset(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = `${search}|${status}|${offset}|${reloadKey}`

    fetchOrganizerApplications({
      search,
      status,
      limit: PAGE_SIZE,
      offset,
      signal: controller.signal,
    })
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
          message: err instanceof Error ? err.message : 'Не удалось загрузить заявки',
          key,
        })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [search, status, offset, reloadKey, refresh, onLoggedOut])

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
  const items = data?.key === requestKey ? data.items : []
  const total = data?.total ?? 0
  const stats: ApplicationStats | null = data?.stats ?? null
  const page = Math.floor(offset / PAGE_SIZE) + 1
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const hasFilters = Boolean(search || status)
  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + PAGE_SIZE, total)

  const statCards: Array<{ label: string; value: number | undefined }> = [
    { label: 'Всего', value: stats?.all },
    { label: 'Новые', value: stats?.new },
    { label: 'На рассмотрении', value: stats?.under_review },
    { label: 'Одобрены', value: stats?.approved },
    { label: 'Отклонены', value: stats?.rejected },
  ]

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div className="dashboard-header-inner">
          <div className="dashboard-logo">
            <Logo href="/" />
          </div>
          <div className="dashboard-actions">
            <span className="dashboard-user">
              Вы вошли как <strong>{organizer.login}</strong>
            </span>
            <a className="dashboard-home-link" href="/">
              На главную
            </a>
            <button
              className="btn-cta dashboard-logout"
              disabled={isLoggingOut}
              onClick={submitLogout}
              type="button"
            >
              {isLoggingOut ? 'Выход…' : 'Выйти'}
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <p className="section-kicker">НЕвыезд · организаторы</p>
        <h1 className="dashboard-title">Кабинет организатора</h1>
        <p className="dashboard-lead">
          Заявки участников и текущие статусы. Полный просмотр анкеты появится на следующем этапе.
        </p>

        {logoutError && (
          <div className="auth-error" role="alert">
            {logoutError}
          </div>
        )}

        <section aria-label="Сводка по заявкам" className="dashboard-stats">
          {statCards.map((card) => (
            <article className="dashboard-stat" key={card.label}>
              <p className="dashboard-stat-value">{card.value ?? '—'}</p>
              <p className="dashboard-stat-label">{card.label}</p>
            </article>
          ))}
        </section>

        <section aria-labelledby="applications-title" className="dashboard-panel">
          <div className="dashboard-panel-head">
            <h2 id="applications-title">Заявки</h2>
            <span className="dashboard-total">{total} найдено</span>
          </div>

          <div className="dashboard-filters">
            <label className="dashboard-field">
              <span>Поиск по ФИО</span>
              <input
                maxLength={255}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Начните вводить ФИО"
                type="search"
                value={searchInput}
              />
            </label>

            <label className="dashboard-field">
              <span>Статус</span>
              <select
                onChange={(event) => {
                  setStatus(event.target.value as ApplicationStatus | '')
                  setOffset(0)
                }}
                value={status}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value || 'all'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {currentError ? (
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
          ) : isLoading ? (
            <p className="dashboard-state" role="status">
              Загружаем заявки…
            </p>
          ) : items.length === 0 ? (
            <p className="dashboard-state">
              {hasFilters ? 'Ничего не найдено' : 'Заявок пока нет'}
            </p>
          ) : (
            <>
              <div className="dashboard-table-wrap">
                <table className="applications-table">
                  <thead>
                    <tr>
                      <th>ФИО</th>
                      <th>Курс</th>
                      <th>Возраст</th>
                      <th>Дата подачи</th>
                      <th>Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((application) => (
                      <tr key={application.id}>
                        <td data-label="ФИО">{application.full_name}</td>
                        <td data-label="Курс">{application.course}</td>
                        <td data-label="Возраст">{application.age}</td>
                        <td data-label="Дата подачи">{formatDate(application.created_at)}</td>
                        <td data-label="Статус">
                          <span className={`status-badge status-${application.status}`}>
                            {STATUS_LABELS[application.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="dashboard-pagination">
                <button
                  className="dashboard-page-button"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  type="button"
                >
                  Назад
                </button>
                <span className="dashboard-page-info">
                  Страница {page} из {totalPages} · показано {rangeStart}–{rangeEnd} из {total}
                </span>
                <button
                  className="dashboard-page-button"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                  type="button"
                >
                  Вперёд
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
