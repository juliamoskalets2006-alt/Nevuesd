/**
 * Маршруты кабинета куратора, отдельные от организаторских.
 */

import { useCallback, useEffect } from 'react'
import { useCuratorAuth } from '../auth/curatorAuthContext.ts'
import CuratorHomePage from './CuratorHomePage.tsx'
import CuratorLoginPage from './CuratorLoginPage.tsx'
import CuratorTeamPage from './CuratorTeamPage.tsx'

type CuratorRoutesProps = {
  path: string
  onNavigate: (path: string) => void
}

function SessionLoading() {
  return (
    <main className="auth-page curator-auth-page">
      <p className="auth-loading" role="status">
        Проверяем сессию куратора…
      </p>
    </main>
  )
}

export default function CuratorRoutes({ path, onNavigate }: CuratorRoutesProps) {
  const { status } = useCuratorAuth()
  const isLogin = path === '/curator/login'
  const teamMatch = path.match(/^\/curator\/teams\/(\d+)$/)
  const teamId = teamMatch ? Number(teamMatch[1]) : null
  const goToLogin = useCallback(() => onNavigate('/curator/login'), [onNavigate])
  const goToHome = useCallback(() => onNavigate('/curator'), [onNavigate])
  const openTeam = useCallback(
    (id: number) => onNavigate(`/curator/teams/${id}`),
    [onNavigate],
  )

  useEffect(() => {
    if (status === 'loading') return
    if (status === 'authenticated' && isLogin) onNavigate('/curator')
    if (status === 'anonymous' && !isLogin) onNavigate('/curator/login')
  }, [status, isLogin, onNavigate])

  if (status === 'loading') return <SessionLoading />
  if (isLogin && status === 'anonymous') {
    return <CuratorLoginPage onSuccess={goToHome} />
  }
  if (teamId !== null && status === 'authenticated') {
    return <CuratorTeamPage teamId={teamId} onBack={goToHome} onLoggedOut={goToLogin} />
  }
  if (!isLogin && teamId === null && status === 'authenticated') {
    return <CuratorHomePage onLoggedOut={goToLogin} onOpenTeam={openTeam} />
  }
  return <SessionLoading />
}
