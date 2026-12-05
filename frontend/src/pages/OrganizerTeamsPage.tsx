/**
 * Раздел «Команды»: ручное создание команд, переименование/удаление и назначение
 * одобренных участников, у которых ещё нет команды.
 *
 * Никаких команд по умолчанию нет: список начинается с пустого состояния, а имя
 * вводит организатор. Все ограничения повторно проверяет backend.
 */

import { useEffect, useRef, useState } from 'react'
import {
  assignApplicationTeam,
  createTeam,
  deleteTeam,
  fetchTeams,
  fetchUnassigned,
  renameTeam,
} from '../api/teams.ts'
import type { TeamList, TeamSummary, UnassignedList } from '../api/teams.ts'
import { OrganizerApiError } from '../api/organizer.ts'
import { useAuth } from '../auth/authContext.ts'
import OrganizerHeader from '../components/OrganizerHeader.tsx'

const PAGE_SIZE = 10

type LoadedTeams = TeamList & { key: string }
type LoadedUnassigned = UnassignedList & { key: string }
type LoadError = { message: string; key: string }

type OrganizerTeamsPageProps = {
  onOpenTeam: (teamId: number) => void
  onLoggedOut: () => void
}

function formatDate(value: string): string {
  const parts = value.slice(0, 10).split('-')
  if (parts.length !== 3) return value
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

export default function OrganizerTeamsPage({
  onOpenTeam,
  onLoggedOut,
}: OrganizerTeamsPageProps) {
  const { organizer, logout, refresh } = useAuth()
  const [teams, setTeams] = useState<LoadedTeams | null>(null)
  const [teamsError, setTeamsError] = useState<LoadError | null>(null)
  const [teamsReload, setTeamsReload] = useState(0)
  const [unassigned, setUnassigned] = useState<LoadedUnassigned | null>(null)
  const [unassignedError, setUnassignedError] = useState<LoadError | null>(null)
  const [unassignedReload, setUnassignedReload] = useState(0)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [isRenaming, setIsRenaming] = useState(false)
  const [selectedTeams, setSelectedTeams] = useState<Record<number, number | ''>>({})
  const [assigningId, setAssigningId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [operationError, setOperationError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const creatingRef = useRef(false)
  const renamingRef = useRef(false)
  const assigningRef = useRef(false)
  const deletingRef = useRef(false)

  const teamsRequestKey = String(teamsReload)
  const unassignedRequestKey = `${search}|${offset}|${unassignedReload}`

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

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = `${search}|${offset}|${unassignedReload}`

    fetchUnassigned({
      search,
      limit: PAGE_SIZE,
      offset,
      signal: controller.signal,
    })
      .then((payload) => {
        if (!active) return
        setUnassigned({ ...payload, key })
        setUnassignedError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof OrganizerApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setUnassignedError({
          message: err instanceof Error ? err.message : 'Не удалось загрузить участников',
          key,
        })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [search, offset, unassignedReload, refresh, onLoggedOut])

  if (!organizer) return null

  const teamsLoading =
    teams?.key !== teamsRequestKey && teamsError?.key !== teamsRequestKey
  const currentTeamsError = teamsError?.key === teamsRequestKey ? teamsError : null
  const teamItems = teams?.key === teamsRequestKey ? teams.items : []
  const unassignedLoading =
    unassigned?.key !== unassignedRequestKey &&
    unassignedError?.key !== unassignedRequestKey
  const currentUnassignedError =
    unassignedError?.key === unassignedRequestKey ? unassignedError : null
  const unassignedItems =
    unassigned?.key === unassignedRequestKey ? unassigned.items : []
  const unassignedTotal = unassigned?.key === unassignedRequestKey ? unassigned.total : 0
  const assignedCount = teamItems.reduce((sum, team) => sum + team.member_count, 0)
  const totalPages = Math.max(1, Math.ceil(unassignedTotal / PAGE_SIZE))
  const page = Math.floor(offset / PAGE_SIZE) + 1
  const rangeStart = unassignedTotal === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + PAGE_SIZE, unassignedTotal)
  const hasSearch = Boolean(search)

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

  const handleMutationError = async (err: unknown, setter: (message: string) => void) => {
    if (err instanceof OrganizerApiError && err.status === 401) {
      await refresh()
      onLoggedOut()
      return
    }
    setter(err instanceof Error ? err.message : 'Не удалось выполнить операцию.')
  }

  const submitCreate = async () => {
    if (creatingRef.current) return
    creatingRef.current = true
    setIsCreating(true)
    setCreateError(null)
    setSuccess(null)
    try {
      await createTeam(newName)
      setNewName('')
      setShowCreate(false)
      setSuccess('Команда создана.')
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleMutationError(err, setCreateError)
    } finally {
      creatingRef.current = false
      setIsCreating(false)
    }
  }

  const startRename = (team: TeamSummary) => {
    setEditingId(team.id)
    setEditName(team.name)
    setRenameError(null)
    setSuccess(null)
  }

  const submitRename = async () => {
    if (editingId === null || renamingRef.current) return
    renamingRef.current = true
    setIsRenaming(true)
    setRenameError(null)
    setSuccess(null)
    try {
      await renameTeam(editingId, editName)
      setEditingId(null)
      setSuccess('Команда переименована.')
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleMutationError(err, setRenameError)
    } finally {
      renamingRef.current = false
      setIsRenaming(false)
    }
  }

  const removeTeam = async (team: TeamSummary) => {
    if (deletingRef.current) return
    if (!window.confirm(`Удалить пустую команду «${team.name}»?`)) return
    deletingRef.current = true
    setDeletingId(team.id)
    setOperationError(null)
    setSuccess(null)
    try {
      await deleteTeam(team.id)
      setSuccess('Команда удалена.')
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleMutationError(err, setOperationError)
    } finally {
      deletingRef.current = false
      setDeletingId(null)
    }
  }

  const assignParticipant = async (applicationId: number) => {
    const teamId = selectedTeams[applicationId]
    if (!teamId || assigningRef.current) return
    assigningRef.current = true
    setAssigningId(applicationId)
    setOperationError(null)
    setSuccess(null)
    try {
      await assignApplicationTeam(applicationId, teamId)
      setSelectedTeams((current) => ({ ...current, [applicationId]: '' }))
      setSuccess('Участник назначен в команду.')
      setTeamsReload((value) => value + 1)
      setUnassignedReload((value) => value + 1)
    } catch (err) {
      await handleMutationError(err, setOperationError)
    } finally {
      assigningRef.current = false
      setAssigningId(null)
    }
  }

  return (
    <div className="dashboard-page">
      <OrganizerHeader
        isLoggingOut={isLoggingOut}
        login={organizer.login}
        onLogout={submitLogout}
        section="teams"
      />

      <main className="dashboard-main">
        <p className="section-kicker">НЕвыезд · организаторы</p>
        <div className="teams-title-row">
          <div>
            <h1 className="dashboard-title">Команды</h1>
            <p className="dashboard-lead">
              Создавайте команды сами и вручную распределяйте в них одобренных участников.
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
            Создать команду
          </button>
        </div>

        {logoutError && (
          <div className="auth-error" role="alert">
            {logoutError}
          </div>
        )}

        <section aria-label="Сводка по командам" className="dashboard-stats">
          <article
            aria-label={`Команд: ${teamsLoading ? '—' : teamItems.length}`}
            className="dashboard-stat"
          >
            <p className="dashboard-stat-value">{teamsLoading ? '—' : teamItems.length}</p>
            <p className="dashboard-stat-label">Команд</p>
          </article>
          <article
            aria-label={`Распределено: ${teamsLoading ? '—' : assignedCount}`}
            className="dashboard-stat"
          >
            <p className="dashboard-stat-value">{teamsLoading ? '—' : assignedCount}</p>
            <p className="dashboard-stat-label">Распределено</p>
          </article>
          <article
            aria-label={`Без команды: ${unassignedLoading ? '—' : unassignedTotal}`}
            className="dashboard-stat"
          >
            <p className="dashboard-stat-value">{unassignedLoading ? '—' : unassignedTotal}</p>
            <p className="dashboard-stat-label">Без команды</p>
          </article>
        </section>

        {showCreate && (
          <section className="teams-panel teams-create" aria-labelledby="create-team-title">
            <h2 id="create-team-title">Новая команда</h2>
            <form
              className="teams-create-form"
              onSubmit={(event) => {
                event.preventDefault()
                void submitCreate()
              }}
            >
              <label className="dashboard-field">
                <span>Название команды</span>
                <input
                  maxLength={100}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="Например, «Тигры»"
                  value={newName}
                />
              </label>
              <div className="teams-form-actions">
                <button className="btn-cta" disabled={isCreating} type="submit">
                  {isCreating ? 'Создаём…' : 'Создать'}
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

        <section className="teams-panel" aria-labelledby="teams-list-title">
          <div className="dashboard-panel-head">
            <h2 id="teams-list-title">Созданные команды</h2>
            <span className="dashboard-total">{teamItems.length} всего</span>
          </div>

          {currentTeamsError ? (
            <div className="dashboard-state dashboard-error" role="alert">
              <p>{currentTeamsError.message}</p>
              <button
                className="btn-cta"
                onClick={() => setTeamsReload((value) => value + 1)}
                type="button"
              >
                Повторить
              </button>
            </div>
          ) : teamsLoading ? (
            <p className="dashboard-state" role="status">
              Загружаем команды…
            </p>
          ) : teamItems.length === 0 ? (
            <div className="dashboard-state">
              <p>Пока нет ни одной команды.</p>
              <button
                className="btn-cta"
                onClick={() => setShowCreate(true)}
                type="button"
              >
                Создать первую команду
              </button>
            </div>
          ) : (
            <ul className="teams-list">
              {teamItems.map((team) => (
                <li className="team-row" key={team.id}>
                  {editingId === team.id ? (
                    <form
                      className="team-rename-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void submitRename()
                      }}
                    >
                      <label className="dashboard-field">
                        <span>Название команды</span>
                        <input
                          maxLength={100}
                          onChange={(event) => setEditName(event.target.value)}
                          value={editName}
                        />
                      </label>
                      <div className="teams-form-actions">
                        <button className="btn-cta" disabled={isRenaming} type="submit">
                          {isRenaming ? 'Сохраняем…' : 'Сохранить'}
                        </button>
                        <button
                          className="dashboard-page-button"
                          onClick={() => {
                            setEditingId(null)
                            setRenameError(null)
                          }}
                          type="button"
                        >
                          Отмена
                        </button>
                      </div>
                      {renameError && (
                        <div className="auth-error" role="alert">
                          {renameError}
                        </div>
                      )}
                    </form>
                  ) : (
                    <>
                      <div className="team-row-main">
                        <a
                          className="team-name"
                          href={`/organizer/teams/${team.id}`}
                          onClick={(event) => {
                            event.preventDefault()
                            onOpenTeam(team.id)
                          }}
                        >
                          {team.name}
                        </a>
                        <span className="team-meta">
                          {team.member_count} участников · {formatDate(team.created_at)}
                        </span>
                      </div>
                      <div className="team-row-actions">
                        <button
                          className="dashboard-page-button"
                          onClick={() => onOpenTeam(team.id)}
                          type="button"
                        >
                          Открыть состав
                        </button>
                        <button
                          className="dashboard-page-button"
                          onClick={() => startRename(team)}
                          type="button"
                        >
                          Переименовать
                        </button>
                        {team.member_count === 0 && (
                          <button
                            className="dashboard-page-button dashboard-danger"
                            disabled={deletingId === team.id}
                            onClick={() => void removeTeam(team)}
                            type="button"
                          >
                            {deletingId === team.id ? 'Удаляем…' : 'Удалить'}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="teams-panel" aria-labelledby="unassigned-title">
          <div className="dashboard-panel-head">
            <h2 id="unassigned-title">Участники без команды</h2>
            <span className="dashboard-total">{unassignedTotal} найдено</span>
          </div>

          {teamItems.length === 0 ? (
            <p className="dashboard-state">
              Сначала создайте команду, чтобы распределять участников.
            </p>
          ) : (
            <>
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
              </div>

              {currentUnassignedError ? (
                <div className="dashboard-state dashboard-error" role="alert">
                  <p>{currentUnassignedError.message}</p>
                  <button
                    className="btn-cta"
                    onClick={() => setUnassignedReload((value) => value + 1)}
                    type="button"
                  >
                    Повторить
                  </button>
                </div>
              ) : unassignedLoading ? (
                <p className="dashboard-state" role="status">
                  Загружаем участников…
                </p>
              ) : unassignedItems.length === 0 ? (
                <p className="dashboard-state">
                  {hasSearch
                    ? 'Ничего не найдено.'
                    : 'Нет одобренных участников без команды.'}
                </p>
              ) : (
                <>
                  <ul className="unassigned-list">
                    {unassignedItems.map((application) => (
                      <li className="unassigned-row" key={application.id}>
                        <div className="team-row-main">
                          <span className="team-name">{application.full_name}</span>
                          <span className="team-meta">
                            {application.course} · {application.age} лет ·{' '}
                            {formatDate(application.created_at)}
                          </span>
                        </div>
                        <div className="unassigned-actions">
                          <select
                            aria-label={`Команда для ${application.full_name}`}
                            onChange={(event) =>
                              setSelectedTeams((current) => ({
                                ...current,
                                [application.id]: event.target.value
                                  ? Number(event.target.value)
                                  : '',
                              }))
                            }
                            value={selectedTeams[application.id] ?? ''}
                          >
                            <option value="">Выберите команду</option>
                            {teamItems.map((team) => (
                              <option key={team.id} value={team.id}>
                                {team.name}
                              </option>
                            ))}
                          </select>
                          <button
                            className="btn-cta"
                            disabled={
                              !selectedTeams[application.id] ||
                              assigningId === application.id
                            }
                            onClick={() => void assignParticipant(application.id)}
                            type="button"
                          >
                            {assigningId === application.id ? 'Назначаем…' : 'Назначить'}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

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
                      Страница {page} из {totalPages} · показано {rangeStart}–{rangeEnd} из{' '}
                      {unassignedTotal}
                    </span>
                    <button
                      className="dashboard-page-button"
                      disabled={offset + PAGE_SIZE >= unassignedTotal}
                      onClick={() => setOffset(offset + PAGE_SIZE)}
                      type="button"
                    >
                      Вперёд
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}
