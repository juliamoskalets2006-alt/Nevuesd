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
import { STATUS_LABELS, STATUS_OPTIONS } from './applicationStatus.ts'

const PAGE_SIZE = 10
const LIST_STATE_KEY = 'organizer-applications-list'

type LoadedApplications = ApplicationList & { key: string }

type LoadError = {
  message: string
  key: string
}

type ListState = {
  search: string
  status: ApplicationStatus | ''
  offset: number
}

const EMPTY_LIST_STATE: ListState = { search: '', status: '', offset: 0 }

function readListState(): ListState {
  try {
    const raw = sessionStorage.getItem(LIST_STATE_KEY)
    if (!raw) return EMPTY_LIST_STATE
    const parsed = JSON.parse(raw) as Partial<ListState>
    const status =
      parsed.status && STATUS_OPTIONS.some((option) => option.value === parsed.status)
        ? parsed.status
        : ''
    return {
      search: typeof parsed.search === 'string' ? parsed.search : '',
      status,
      offset:
        typeof parsed.offset === 'number' && parsed.offset >= 0 ? parsed.offset : 0,
    }
  } catch {
    return EMPTY_LIST_STATE
  }
}

function formatDate(value: string): string {
  const date = value.slice(0, 10)
  const parts = date.split('-')
  if (parts.length !== 3) return value
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

type OrganizerHomePageProps = {
  onLoggedOut: () => void
  onOpenApplication: (applicationId: number) => void
}

export default function OrganizerHomePage({
  onLoggedOut,
  onOpenApplication,
}: OrganizerHomePageProps) {
  const { organizer, logout, refresh } = useAuth()
  const [searchInput, setSearchInput] = useState(() => readListState().search)
  const [search, setSearch] = useState(() => readListState().search)
  const [status, setStatus] = useState<ApplicationStatus | ''>(() => readListState().status)
  const [offset, setOffset] = useState(() => readListState().offset)
  const [data, setData] = useState<LoadedApplications | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const requestKey = `${search}|${status}|${offset}|${reloadKey}`

  useEffect(() => {
    try {
      sessionStorage.setItem(
        LIST_STATE_KEY,
        JSON.stringify({ search, status, offset } satisfies ListState),
      )
    } catch {
      // Приватный режим браузера может запретить storage — фильтры просто не сохранятся.
    }
  }, [search, status, offset])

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
      sessionStorage.removeItem(LIST_STATE_KEY)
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
            <article
              aria-label={`${card.label}: ${card.value ?? '—'}`}
              className="dashboard-stat"
              key={card.label}
            >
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
                      <tr
                        className="applications-row"
                        key={application.id}
                        onClick={() => onOpenApplication(application.id)}
                      >
                        <td data-label="ФИО">
                          <a
                            className="application-name-link"
                            href={`/organizer/applications/${application.id}`}
                            onClick={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                              onOpenApplication(application.id)
                            }}
                          >
                            {application.full_name}
                          </a>
                        </td>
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
