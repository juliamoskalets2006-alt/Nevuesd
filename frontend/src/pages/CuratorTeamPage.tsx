/** Карточки участников команды куратора с интересами и безопасными контактами. */

import { useEffect, useState } from 'react'
import { CuratorApiError, fetchCuratorTeam } from '../api/curator.ts'
import type { CuratorTeamDetail } from '../api/curator.ts'
import { useCuratorAuth } from '../auth/curatorAuthContext.ts'
import CuratorHeader from '../components/CuratorHeader.tsx'

type LoadedTeam = CuratorTeamDetail & { key: string }
type LoadError = { message: string; key: string; notFound: boolean }

function safeExternalUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function ContactAction({ value, label }: { value: string | null; label: string }) {
  const url = safeExternalUrl(value)
  if (!value) return <span className="curator-contact-missing">Не указано</span>
  if (!url) return <span className="curator-contact-raw">{value}</span>
  return (
    <a className="curator-contact-link" href={url} rel="noopener noreferrer" target="_blank">
      {label}
    </a>
  )
}

type CuratorTeamPageProps = {
  teamId: number
  onBack: () => void
  onLoggedOut: () => void
}

export default function CuratorTeamPage({
  teamId,
  onBack,
  onLoggedOut,
}: CuratorTeamPageProps) {
  const { curator, logout, refresh } = useCuratorAuth()
  const [data, setData] = useState<LoadedTeam | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const requestKey = `${teamId}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = `${teamId}|${reloadKey}`
    fetchCuratorTeam(teamId, controller.signal)
      .then((payload) => {
        if (!active) return
        setData({ ...payload, key })
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof CuratorApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setError({
          message: err instanceof Error ? err.message : 'Не удалось загрузить команду',
          key,
          notFound: err instanceof CuratorApiError && err.status === 404,
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [teamId, reloadKey, refresh, onLoggedOut])

  if (!curator) return null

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
  const team = data?.key === requestKey ? data : null

  return (
    <div className="curator-page">
      <CuratorHeader
        displayName={curator.display_name}
        isLoggingOut={isLoggingOut}
        onLogout={submitLogout}
      />

      <main className="dashboard-main application-detail curator-main">
        <a
          className="dashboard-back"
          href="/curator"
          onClick={(event) => {
            event.preventDefault()
            onBack()
          }}
        >
          ← В кабинет куратора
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
            <button className="btn-cta" onClick={() => setReloadKey((value) => value + 1)} type="button">
              Повторить
            </button>
          </div>
        ) : isLoading || !team ? (
          <p className="dashboard-state" role="status">
            Загружаем команду…
          </p>
        ) : (
          <>
            <p className="section-kicker">Моя команда</p>
            <h1 className="dashboard-title">{team.name}</h1>
            <p className="dashboard-lead">{team.member_count} участников</p>

            {team.members.length === 0 ? (
              <p className="dashboard-state">В команде пока нет участников.</p>
            ) : (
              <ul className="curator-members">
                {team.members.map((member) => (
                  <li className="curator-member-card" key={member.id}>
                    <div className="curator-member-head">
                      <h2>{member.full_name}</h2>
                      <p className="team-meta">
                        {member.course} · {member.age} лет
                      </p>
                    </div>

                    <div className="curator-member-section">
                      <h3>Интересы и увлечения</h3>
                      <p className="curator-member-facts">
                        {member.facts || 'Не указано'}
                      </p>
                    </div>

                    <div className="curator-member-section">
                      <h3>Контакты</h3>
                      <div className="curator-contact-actions">
                        <ContactAction label="Написать в Telegram" value={member.telegram} />
                        <ContactAction label="Открыть ВКонтакте" value={member.vk} />
                      </div>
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
