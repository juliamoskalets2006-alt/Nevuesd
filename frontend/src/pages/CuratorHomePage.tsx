/**
 * Главная куратора: только назначенная команда или пустое состояние.
 */

import { useEffect, useState } from 'react'
import { fetchCuratorTeams } from '../api/curator.ts'
import type { CuratorTeamList } from '../api/curator.ts'
import { CuratorApiError } from '../api/curator.ts'
import { useCuratorAuth } from '../auth/curatorAuthContext.ts'
import CuratorHeader from '../components/CuratorHeader.tsx'

type LoadedTeams = CuratorTeamList & { key: string }
type LoadError = { message: string; key: string }

type CuratorHomePageProps = {
  onOpenTeam: (teamId: number) => void
  onLoggedOut: () => void
}

export default function CuratorHomePage({
  onOpenTeam,
  onLoggedOut,
}: CuratorHomePageProps) {
  const { curator, logout, refresh } = useCuratorAuth()
  const [data, setData] = useState<LoadedTeams | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const requestKey = String(reloadKey)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(reloadKey)
    fetchCuratorTeams(controller.signal)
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
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey, refresh, onLoggedOut])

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
  const team = data?.key === requestKey ? data.items[0] : undefined

  return (
    <div className="curator-page">
      <CuratorHeader
        displayName={curator.display_name}
        isLoggingOut={isLoggingOut}
        onLogout={submitLogout}
      />

      <main className="dashboard-main curator-main">
        <p className="section-kicker">НЕвыезд · куратор</p>
        <h1 className="dashboard-title">Кабинет куратора</h1>
        <p className="dashboard-lead">Здесь видна только ваша команда и её участники.</p>

        {logoutError && (
          <div className="auth-error" role="alert">
            {logoutError}
          </div>
        )}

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
            Загружаем команду…
          </p>
        ) : team ? (
          <section className="curator-team-card" aria-labelledby="curator-team-title">
            <p className="section-kicker">Назначенная команда</p>
            <h2 id="curator-team-title">{team.name}</h2>
            <p className="dashboard-lead">{team.member_count} участников</p>
            <button
              className="btn-cta"
              onClick={() => onOpenTeam(team.id)}
              type="button"
            >
              Открыть состав
            </button>
          </section>
        ) : (
          <p className="dashboard-state">Вам пока не назначена команда.</p>
        )}
      </main>
    </div>
  )
}
