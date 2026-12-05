/**
 * Раздел «Кураторы»: создание учётных записей, активация и назначение на команды.
 *
 * Пароль показывается только в форме создания и никуда не сохраняется. Свободные
 * кураторы предлагаются только для команд без куратора; уже занятые не попадают
 * в список кандидатов.
 */

import { useEffect, useRef, useState } from 'react'
import {
  assignTeamCurator,
  createCurator,
  fetchCurators,
  setCuratorActive,
} from '../api/curators.ts'
import type { CuratorAccount, CuratorList } from '../api/curators.ts'
import { OrganizerApiError } from '../api/organizer.ts'
import { fetchTeams } from '../api/teams.ts'
import type { TeamList, TeamSummary } from '../api/teams.ts'
import { useAuth } from '../auth/authContext.ts'
import OrganizerHeader from '../components/OrganizerHeader.tsx'

type LoadedCurators = CuratorList & { key: string }
type LoadedTeams = TeamList & { key: string }
type LoadError = { message: string; key: string }

type OrganizerCuratorsPageProps = {
  onLoggedOut: () => void
}

function formatDate(value: string): string {
  const parts = value.slice(0, 10).split('-')
  if (parts.length !== 3) return value
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

export default function OrganizerCuratorsPage({
  onLoggedOut,
}: OrganizerCuratorsPageProps) {
  const { organizer, logout, refresh } = useAuth()
  const [curators, setCurators] = useState<LoadedCurators | null>(null)
  const [teams, setTeams] = useState<LoadedTeams | null>(null)
  const [curatorsError, setCuratorsError] = useState<LoadError | null>(null)
  const [teamsError, setTeamsError] = useState<LoadError | null>(null)
  const [curatorsReload, setCuratorsReload] = useState(0)
  const [teamsReload, setTeamsReload] = useState(0)
  const [showCreate, setShowCreate] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [operationError, setOperationError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busyCuratorId, setBusyCuratorId] = useState<number | null>(null)
  const [busyTeamId, setBusyTeamId] = useState<number | null>(null)
  const [selectedCurators, setSelectedCurators] = useState<Record<number, number | ''>>({})
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const creatingRef = useRef(false)
  const operationRef = useRef(false)

  const curatorsRequestKey = String(curatorsReload)
  const teamsRequestKey = String(teamsReload)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(curatorsReload)
    fetchCurators(controller.signal)
      .then((payload) => {
        if (!active) return
        setCurators({ ...payload, key })
        setCuratorsError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof OrganizerApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setCuratorsError({
          message: err instanceof Error ? err.message : 'Не удалось загрузить кураторов',
          key,
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [curatorsReload, refresh, onLoggedOut])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(teamsReload)
    fetchTeams(controller.signal)
      .then((payload) => {
        if (!active) return
        setTeams({ ...payload, key })
        setTeamsError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof OrganizerApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setTeamsError({
          message: err instanceof Error ? err.message : 'Не удалось загрузить команды',
          key,
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [teamsReload, refresh, onLoggedOut])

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

  const curatorsLoading =
    curators?.key !== curatorsRequestKey && curatorsError?.key !== curatorsRequestKey
  const currentCuratorsError =
    curatorsError?.key === curatorsRequestKey ? curatorsError : null
  const curatorItems = curators?.key === curatorsRequestKey ? curators.items : []
  const teamsLoading = teams?.key !== teamsRequestKey && teamsError?.key !== teamsRequestKey
  const currentTeamsError = teamsError?.key === teamsRequestKey ? teamsError : null
  const teamItems = teams?.key === teamsRequestKey ? teams.items : []
  const freeCurators = curatorItems.filter((curator) => curator.is_active && !curator.team)

  const handleError = async (err: unknown) => {
    if (err instanceof OrganizerApiError && err.status === 401) {
      await refresh()
      onLoggedOut()
      return
    }
    setOperationError(err instanceof Error ? err.message : 'Не удалось выполнить операцию.')
  }

  const submitCreate = async () => {
    if (creatingRef.current) return
    if (!displayName.trim() || !login.trim()) {
      setCreateError('Заполните имя и логин куратора.')
      return
    }
    if (password.length < 8) {
      setCreateError('Пароль должен быть не короче 8 символов.')
      return
    }
    if (password !== confirmPassword) {
      setCreateError('Пароли не совпадают.')
      return
    }
    creatingRef.current = true
    setIsCreating(true)
    setCreateError(null)
    setSuccess(null)
    try {
      await createCurator({ login, display_name: displayName, password })
      setDisplayName('')
      setLogin('')
      setPassword('')
      setConfirmPassword('')
      setShowCreate(false)
      setSuccess('Куратор создан.')
      setCuratorsReload((value) => value + 1)
    } catch (err) {
      if (err instanceof OrganizerApiError && err.status === 401) {
        await refresh()
        onLoggedOut()
        return
      }
      setCreateError(err instanceof Error ? err.message : 'Не удалось создать куратора.')
    } finally {
      creatingRef.current = false
      setIsCreating(false)
    }
  }

  const toggleActive = async (curator: CuratorAccount) => {
    if (operationRef.current) return
    operationRef.current = true
    setBusyCuratorId(curator.id)
    setOperationError(null)
    setSuccess(null)
    try {
      await setCuratorActive(curator.id, !curator.is_active)
      setSuccess(curator.is_active ? 'Куратор деактивирован.' : 'Куратор активирован.')
      setCuratorsReload((value) => value + 1)
    } catch (err) {
      await handleError(err)
    } finally {
      operationRef.current = false
      setBusyCuratorId(null)
    }
  }

  const assignCurator = async (team: TeamSummary) => {
    const curatorId = selectedCurators[team.id]
    if (!curatorId || operationRef.current) return
    operationRef.current = true
    setBusyTeamId(team.id)
    setOperationError(null)
    setSuccess(null)
    try {
      await assignTeamCurator(team.id, curatorId)
      setSelectedCurators((current) => ({ ...current, [team.id]: '' }))
      setSuccess('Куратор назначен на команду.')
      setCuratorsReload((value) => value + 1)
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleError(err)
    } finally {
      operationRef.current = false
      setBusyTeamId(null)
    }
  }

  const unassignCurator = async (team: TeamSummary) => {
    if (operationRef.current) return
    operationRef.current = true
    setBusyTeamId(team.id)
    setOperationError(null)
    setSuccess(null)
    try {
      await assignTeamCurator(team.id, null)
      setSuccess('Назначение куратора снято.')
      setCuratorsReload((value) => value + 1)
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleError(err)
    } finally {
      operationRef.current = false
      setBusyTeamId(null)
    }
  }

  return (
    <div className="dashboard-page">
      <OrganizerHeader
        isLoggingOut={isLoggingOut}
        login={organizer.login}
        onLogout={submitLogout}
        section="curators"
      />

      <main className="dashboard-main">
        <p className="section-kicker">НЕвыезд · организаторы</p>
        <div className="teams-title-row">
          <div>
            <h1 className="dashboard-title">Кураторы</h1>
            <p className="dashboard-lead">
              Создавайте учётные записи кураторов и назначайте каждого не более чем на одну команду.
            </p>
          </div>
          <button
            className="btn-cta"
            onClick={() => {
              setShowCreate(true)
              setCreateError(null)
            }}
            type="button"
          >
            Добавить куратора
          </button>
        </div>

        {logoutError && (
          <div className="auth-error" role="alert">
            {logoutError}
          </div>
        )}

        {showCreate && (
          <section className="teams-panel teams-create" aria-labelledby="create-curator-title">
            <h2 id="create-curator-title">Новый куратор</h2>
            <form
              className="curator-create-form"
              onSubmit={(event) => {
                event.preventDefault()
                void submitCreate()
              }}
            >
              <label className="dashboard-field">
                <span>Отображаемое имя</span>
                <input
                  maxLength={100}
                  onChange={(event) => setDisplayName(event.target.value)}
                  value={displayName}
                />
              </label>
              <label className="dashboard-field">
                <span>Логин</span>
                <input
                  autoComplete="off"
                  maxLength={100}
                  onChange={(event) => setLogin(event.target.value)}
                  value={login}
                />
              </label>
              <label className="dashboard-field">
                <span>Пароль</span>
                <input
                  autoComplete="new-password"
                  maxLength={1024}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  value={password}
                />
              </label>
              <label className="dashboard-field">
                <span>Повторите пароль</span>
                <input
                  autoComplete="new-password"
                  maxLength={1024}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  type="password"
                  value={confirmPassword}
                />
              </label>
              <div className="teams-form-actions">
                <button className="btn-cta" disabled={isCreating} type="submit">
                  {isCreating ? 'Создаём…' : 'Создать куратора'}
                </button>
                <button
                  className="dashboard-page-button"
                  onClick={() => {
                    setShowCreate(false)
                    setCreateError(null)
                  }}
                  type="button"
                >
                  Отмена
                </button>
              </div>
            </form>
            {createError && (
              <div className="auth-error" role="alert">
                {createError}
              </div>
            )}
          </section>
        )}

        {success && (
          <p className="detail-success" role="status">
            {success}
          </p>
        )}
        {operationError && (
          <div className="auth-error" role="alert">
            {operationError}
          </div>
        )}

        <section className="teams-panel" aria-labelledby="curators-list-title">
          <div className="dashboard-panel-head">
            <h2 id="curators-list-title">Созданные кураторы</h2>
            <span className="dashboard-total">{curatorItems.length} всего</span>
          </div>

          {currentCuratorsError ? (
            <div className="dashboard-state dashboard-error" role="alert">
              <p>{currentCuratorsError.message}</p>
              <button className="btn-cta" onClick={() => setCuratorsReload((value) => value + 1)} type="button">
                Повторить
              </button>
            </div>
          ) : curatorsLoading ? (
            <p className="dashboard-state" role="status">Загружаем кураторов…</p>
          ) : curatorItems.length === 0 ? (
            <div className="dashboard-state">
              <p>Кураторов пока нет.</p>
              <button className="btn-cta" onClick={() => setShowCreate(true)} type="button">
                Добавить первого куратора
              </button>
            </div>
          ) : (
            <ul className="teams-list">
              {curatorItems.map((curator) => (
                <li className="team-row curator-row" key={curator.id}>
                  <div className="team-row-main">
                    <span className="team-name">{curator.display_name}</span>
                    <span className="team-meta">
                      {curator.login} · {formatDate(curator.created_at)} ·{' '}
                      {curator.team ? `команда «${curator.team.name}»` : 'Не назначен'}
                    </span>
                  </div>
                  <div className="team-row-actions">
                    <span className={`status-badge ${curator.is_active ? 'status-approved' : 'status-rejected'}`}>
                      {curator.is_active ? 'Активен' : 'Деактивирован'}
                    </span>
                    <button
                      className="dashboard-page-button"
                      disabled={busyCuratorId === curator.id}
                      onClick={() => void toggleActive(curator)}
                      type="button"
                    >
                      {busyCuratorId === curator.id
                        ? 'Сохраняем…'
                        : curator.is_active
                          ? 'Деактивировать'
                          : 'Активировать'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="teams-panel" aria-labelledby="curator-teams-title">
          <div className="dashboard-panel-head">
            <h2 id="curator-teams-title">Команды и кураторы</h2>
            <span className="dashboard-total">{teamItems.length} команд</span>
          </div>

          {currentTeamsError ? (
            <div className="dashboard-state dashboard-error" role="alert">
              <p>{currentTeamsError.message}</p>
              <button className="btn-cta" onClick={() => setTeamsReload((value) => value + 1)} type="button">
                Повторить
              </button>
            </div>
          ) : teamsLoading ? (
            <p className="dashboard-state" role="status">Загружаем команды…</p>
          ) : teamItems.length === 0 ? (
            <p className="dashboard-state">Сначала создайте команду в разделе «Команды».</p>
          ) : (
            <ul className="teams-list">
              {teamItems.map((team) => (
                <li className="team-row" key={team.id}>
                  <div className="team-row-main">
                    <span className="team-name">{team.name}</span>
                    <span className="team-meta">
                      {team.curator
                        ? `Куратор: ${team.curator.display_name} (${team.curator.login})`
                        : 'Куратор не назначен'}
                    </span>
                  </div>
                  <div className="team-row-actions">
                    {team.curator ? (
                      <button
                        className="dashboard-page-button"
                        disabled={busyTeamId === team.id}
                        onClick={() => void unassignCurator(team)}
                        type="button"
                      >
                        {busyTeamId === team.id ? 'Снимаем…' : 'Снять назначение'}
                      </button>
                    ) : freeCurators.length === 0 ? (
                      <span className="team-meta">Нет свободных активных кураторов</span>
                    ) : (
                      <>
                        <select
                          aria-label={`Куратор для ${team.name}`}
                          onChange={(event) =>
                            setSelectedCurators((current) => ({
                              ...current,
                              [team.id]: event.target.value
                                ? Number(event.target.value)
                                : '',
                            }))
                          }
                          value={selectedCurators[team.id] ?? ''}
                        >
                          <option value="">Выберите куратора</option>
                          {freeCurators.map((curator) => (
                            <option key={curator.id} value={curator.id}>
                              {curator.display_name} ({curator.login})
                            </option>
                          ))}
                        </select>
                        <button
                          className="btn-cta"
                          disabled={!selectedCurators[team.id] || busyTeamId === team.id}
                          onClick={() => void assignCurator(team)}
                          type="button"
                        >
                          {busyTeamId === team.id ? 'Назначаем…' : 'Назначить'}
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
