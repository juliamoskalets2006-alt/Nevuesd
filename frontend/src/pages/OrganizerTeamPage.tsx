/**
 * Состав команды: участники, перемещение между командами и исключение.
 *
 * В составе только разрешённые поля заявки: ФИО, курс, возраст, статус. Медицинские
 * данные и мотивация здесь не показываются. Действия требуют CSRF через API.
 */

import { useEffect, useRef, useState } from 'react'
import {
  assignApplicationTeam,
  fetchTeam,
  fetchTeams,
} from '../api/teams.ts'
import type { TeamDetail, TeamList, TeamMember, TeamSummary } from '../api/teams.ts'
import { OrganizerApiError } from '../api/organizer.ts'
import { useAuth } from '../auth/authContext.ts'
import OrganizerHeader from '../components/OrganizerHeader.tsx'
import { STATUS_LABELS } from './applicationStatus.ts'

type LoadedTeam = TeamDetail & { key: string }
type LoadedTeams = TeamList & { key: string }
type LoadError = { message: string; key: string; notFound: boolean }

type OrganizerTeamPageProps = {
  teamId: number
  onBack: () => void
  onLoggedOut: () => void
}

function formatDate(value: string): string {
  const parts = value.slice(0, 10).split('-')
  if (parts.length !== 3) return value
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

export default function OrganizerTeamPage({
  teamId,
  onBack,
  onLoggedOut,
}: OrganizerTeamPageProps) {
  const { organizer, logout, refresh } = useAuth()
  const [team, setTeam] = useState<LoadedTeam | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [allTeams, setAllTeams] = useState<LoadedTeams | null>(null)
  const [teamsReload, setTeamsReload] = useState(0)
  const [moveTargets, setMoveTargets] = useState<Record<number, number | ''>>({})
  const [movingId, setMovingId] = useState<number | null>(null)
  const [removingId, setRemovingId] = useState<number | null>(null)
  const [operationError, setOperationError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const movingRef = useRef(false)
  const removingRef = useRef(false)
  const requestKey = `${teamId}|${reloadKey}`
  const teamsRequestKey = String(teamsReload)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = `${teamId}|${reloadKey}`

    fetchTeam(teamId, controller.signal)
      .then((payload) => {
        if (!active) return
        setTeam({ ...payload, key })
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof OrganizerApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setError({
          message: err instanceof Error ? err.message : 'Не удалось загрузить команду',
          key,
          notFound: err instanceof OrganizerApiError && err.status === 404,
        })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [teamId, reloadKey, refresh, onLoggedOut])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(teamsReload)

    fetchTeams(controller.signal)
      .then((payload) => {
        if (!active) return
        setAllTeams({ ...payload, key })
      })
      .catch(() => {
        // Список нужен только для перемещения; ошибку покажет основная загрузка.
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

  const isLoading = team?.key !== requestKey && error?.key !== requestKey
  const currentError = error?.key === requestKey ? error : null
  const currentTeam = team?.key === requestKey ? team : null
  const otherTeams: TeamSummary[] =
    allTeams?.key === teamsRequestKey
      ? allTeams.items.filter((item) => item.id !== teamId)
      : []

  const handleError = async (err: unknown) => {
    if (err instanceof OrganizerApiError && err.status === 401) {
      await refresh()
      onLoggedOut()
      return
    }
    setOperationError(err instanceof Error ? err.message : 'Не удалось выполнить операцию.')
  }

  const moveMember = async (member: TeamMember) => {
    const target = moveTargets[member.id]
    if (!target || movingRef.current) return
    movingRef.current = true
    setMovingId(member.id)
    setOperationError(null)
    setSuccess(null)
    try {
      await assignApplicationTeam(member.id, target)
      setMoveTargets((current) => ({ ...current, [member.id]: '' }))
      setSuccess('Участник переведён в другую команду.')
      setReloadKey((value) => value + 1)
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleError(err)
    } finally {
      movingRef.current = false
      setMovingId(null)
    }
  }

  const removeMember = async (member: TeamMember) => {
    if (removingRef.current) return
    if (!window.confirm(`Исключить ${member.full_name} из команды?`)) return
    removingRef.current = true
    setRemovingId(member.id)
    setOperationError(null)
    setSuccess(null)
    try {
      await assignApplicationTeam(member.id, null)
      setSuccess('Участник исключён из команды.')
      setReloadKey((value) => value + 1)
      setTeamsReload((value) => value + 1)
    } catch (err) {
      await handleError(err)
    } finally {
      removingRef.current = false
      setRemovingId(null)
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

      <main className="dashboard-main application-detail">
        <a
          className="dashboard-back"
          href="/organizer/teams"
          onClick={(event) => {
            event.preventDefault()
            onBack()
          }}
        >
          ← К списку команд
        </a>

        {logoutError && (
          <div className="auth-error" role="alert">
            {logoutError}
          </div>
        )}

        {currentError?.notFound ? (
          <p className="dashboard-state">Команда не найдена.</p>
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
        ) : isLoading || !currentTeam ? (
          <p className="dashboard-state" role="status">
            Загружаем команду…
          </p>
        ) : (
          <>
            <p className="section-kicker">Команда</p>
            <h1 className="dashboard-title">{currentTeam.name}</h1>
            <p className="dashboard-lead">
              {currentTeam.member_count} участников · создана{' '}
              {formatDate(currentTeam.created_at)}
            </p>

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

            {currentTeam.members.length === 0 ? (
              <p className="dashboard-state">В команде пока нет участников.</p>
            ) : (
              <ul className="team-members">
                {currentTeam.members.map((member) => (
                  <li className="team-member-row" key={member.id}>
                    <div className="team-row-main">
                      <span className="team-name">{member.full_name}</span>
                      <span className="team-meta">
                        {member.course} · {member.age} лет ·{' '}
                        <span className={`status-badge status-${member.status}`}>
                          {STATUS_LABELS[member.status]}
                        </span>
                      </span>
                    </div>
                    <div className="team-member-actions">
                      {otherTeams.length > 0 && (
                        <>
                          <select
                            aria-label={`Переместить ${member.full_name}`}
                            onChange={(event) =>
                              setMoveTargets((current) => ({
                                ...current,
                                [member.id]: event.target.value
                                  ? Number(event.target.value)
                                  : '',
                              }))
                            }
                            value={moveTargets[member.id] ?? ''}
                          >
                            <option value="">Другая команда</option>
                            {otherTeams.map((team) => (
                              <option key={team.id} value={team.id}>
                                {team.name}
                              </option>
                            ))}
                          </select>
                          <button
                            className="dashboard-page-button"
                            disabled={!moveTargets[member.id] || movingId === member.id}
                            onClick={() => void moveMember(member)}
                            type="button"
                          >
                            {movingId === member.id ? 'Перемещаем…' : 'Переместить'}
                          </button>
                        </>
                      )}
                      <button
                        className="dashboard-page-button dashboard-danger"
                        disabled={removingId === member.id}
                        onClick={() => void removeMember(member)}
                        type="button"
                      >
                        {removingId === member.id ? 'Исключаем…' : 'Исключить'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  )
}
