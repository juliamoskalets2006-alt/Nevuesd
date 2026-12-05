/** Маршруты личного кабинета участника. */
import { useCallback, useEffect } from 'react'
import { useParticipantAuth } from '../auth/participantAuthContext.ts'
import ParticipantAnnouncementsPage from './ParticipantAnnouncementsPage.tsx'
import ParticipantApplicationPage from './ParticipantApplicationPage.tsx'
import ParticipantChangePasswordPage from './ParticipantChangePasswordPage.tsx'
import ParticipantHomePage from './ParticipantHomePage.tsx'
import ParticipantLoginPage from './ParticipantLoginPage.tsx'

type Props = { path: string; onNavigate: (path: string) => void }

function SessionLoading() {
  return <main className="auth-page participant-auth-page"><p className="auth-loading" role="status">Проверяем сессию участника…</p></main>
}

export default function ParticipantRoutes({ path, onNavigate }: Props) {
  const { status } = useParticipantAuth()
  const isLogin = path === '/participant/login'
  const isApplication = path === '/participant/application'
  const isPassword = path === '/participant/change-password'
  const isAnnouncements = path === '/participant/announcements'
  const goToLogin = useCallback(() => onNavigate('/participant/login'), [onNavigate])
  const goToHome = useCallback(() => onNavigate('/participant'), [onNavigate])
  const goToApplication = useCallback(() => onNavigate('/participant/application'), [onNavigate])
  const goToPassword = useCallback(() => onNavigate('/participant/change-password'), [onNavigate])
  const goToAnnouncements = useCallback(() => onNavigate('/participant/announcements'), [onNavigate])

  useEffect(() => {
    if (status === 'loading') return
    if (status === 'authenticated' && isLogin) onNavigate('/participant')
    if (status === 'anonymous' && !isLogin) onNavigate('/participant/login')
  }, [status, isLogin, onNavigate])

  if (status === 'loading') return <SessionLoading />
  if (isLogin && status === 'anonymous') return <ParticipantLoginPage onSuccess={goToHome} />
  if (isApplication && status === 'authenticated') {
    return <ParticipantApplicationPage onBack={goToHome} onLoggedOut={goToLogin} />
  }
  if (isPassword && status === 'authenticated') {
    return <ParticipantChangePasswordPage onBack={goToHome} onLoggedOut={goToLogin} />
  }
  if (isAnnouncements && status === 'authenticated') {
    return <ParticipantAnnouncementsPage onBack={goToHome} onLoggedOut={goToLogin} />
  }
  if (!isLogin && !isApplication && !isPassword && !isAnnouncements && status === 'authenticated') {
    return (
      <ParticipantHomePage
        onAnnouncements={goToAnnouncements}
        onChangePassword={goToPassword}
        onLoggedOut={goToLogin}
        onOpenApplication={goToApplication}
      />
    )
  }
  return <SessionLoading />
}
