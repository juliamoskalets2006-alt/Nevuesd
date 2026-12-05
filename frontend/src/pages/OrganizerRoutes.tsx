/**
 * Роутинг служебной зоны организатора.
 *
 * Пока сессия проверяется, показываем загрузку. Авторизованного пользователя
 * с /organizer/login уводим на /organizer, а неавторизованного с /organizer —
 * на страницу входа.
 */

import { useCallback, useEffect } from 'react'
import { useAuth } from '../auth/authContext.ts'
import OrganizerAnnouncementsPage from './OrganizerAnnouncementsPage.tsx'
import OrganizerApplicationPage from './OrganizerApplicationPage.tsx'
import OrganizerCuratorsPage from './OrganizerCuratorsPage.tsx'
import OrganizerHomePage from './OrganizerHomePage.tsx'
import OrganizerLoginPage from './OrganizerLoginPage.tsx'
import OrganizerTeamPage from './OrganizerTeamPage.tsx'
import OrganizerTeamsPage from './OrganizerTeamsPage.tsx'

type OrganizerRoutesProps = {
  path: string
  onNavigate: (path: string) => void
}

function SessionLoading() {
  return (
    <main className="auth-page">
      <p className="auth-loading" role="status">
        Проверяем сессию…
      </p>
    </main>
  )
}

export default function OrganizerRoutes({ path, onNavigate }: OrganizerRoutesProps) {
  const { status } = useAuth()
  const isLogin = path === '/organizer/login'
  const detailMatch = path.match(/^\/organizer\/applications\/(\d+)$/)
  const applicationId = detailMatch ? Number(detailMatch[1]) : null
  const teamDetailMatch = path.match(/^\/organizer\/teams\/(\d+)$/)
  const teamId = teamDetailMatch ? Number(teamDetailMatch[1]) : null
  const isTeams = path === '/organizer/teams'
  const isCurators = path === '/organizer/curators'
  const isAnnouncements = path === '/organizer/announcements'
  const goToLogin = useCallback(() => onNavigate('/organizer/login'), [onNavigate])
  const goToHome = useCallback(() => onNavigate('/organizer'), [onNavigate])
  const goToTeams = useCallback(() => onNavigate('/organizer/teams'), [onNavigate])
  const openApplication = useCallback(
    (id: number) => onNavigate(`/organizer/applications/${id}`),
    [onNavigate],
  )
  const openTeam = useCallback(
    (id: number) => onNavigate(`/organizer/teams/${id}`),
    [onNavigate],
  )

  useEffect(() => {
    if (status === 'loading') return
    if (status === 'authenticated' && isLogin) onNavigate('/organizer')
    if (status === 'anonymous' && !isLogin) onNavigate('/organizer/login')
  }, [status, isLogin, onNavigate])

  if (status === 'loading') return <SessionLoading />
  if (isLogin && status === 'anonymous') {
    return <OrganizerLoginPage onSuccess={goToHome} />
  }
  if (applicationId !== null && status === 'authenticated') {
    return (
      <OrganizerApplicationPage
        applicationId={applicationId}
        onBack={goToHome}
        onLoggedOut={goToLogin}
      />
    )
  }
  if (teamId !== null && status === 'authenticated') {
    return <OrganizerTeamPage teamId={teamId} onBack={goToTeams} onLoggedOut={goToLogin} />
  }
  if (isTeams && status === 'authenticated') {
    return <OrganizerTeamsPage onLoggedOut={goToLogin} onOpenTeam={openTeam} />
  }
  if (isCurators && status === 'authenticated') {
    return <OrganizerCuratorsPage onLoggedOut={goToLogin} />
  }
  if (isAnnouncements && status === 'authenticated') {
    return <OrganizerAnnouncementsPage onLoggedOut={goToLogin} />
  }
  if (
    !isLogin &&
    applicationId === null &&
    teamId === null &&
    !isTeams &&
    !isCurators &&
    !isAnnouncements &&
    status === 'authenticated'
  ) {
    return (
      <OrganizerHomePage
        onLoggedOut={goToLogin}
        onOpenApplication={openApplication}
      />
    )
  }
  return <SessionLoading />
}
