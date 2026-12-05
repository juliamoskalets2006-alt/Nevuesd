/**
 * Роутинг служебной зоны организатора.
 *
 * Пока сессия проверяется, показываем загрузку. Авторизованного пользователя
 * с /organizer/login уводим на /organizer, а неавторизованного с /organizer —
 * на страницу входа.
 */

import { useEffect } from 'react'
import { useAuth } from '../auth/authContext.ts'
import OrganizerHomePage from './OrganizerHomePage.tsx'
import OrganizerLoginPage from './OrganizerLoginPage.tsx'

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

  useEffect(() => {
    if (status === 'loading') return
    if (status === 'authenticated' && isLogin) onNavigate('/organizer')
    if (status === 'anonymous' && !isLogin) onNavigate('/organizer/login')
  }, [status, isLogin, onNavigate])

  if (status === 'loading') return <SessionLoading />
  if (isLogin && status === 'anonymous') {
    return <OrganizerLoginPage onSuccess={() => onNavigate('/organizer')} />
  }
  if (!isLogin && status === 'authenticated') {
    return <OrganizerHomePage onLoggedOut={() => onNavigate('/organizer/login')} />
  }
  return <SessionLoading />
}
