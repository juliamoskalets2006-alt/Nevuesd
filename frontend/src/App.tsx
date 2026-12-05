/**
 * Корневой компонент приложения.
 *
 * Публичная часть живёт по хэшу: главная и полная анкета (`#apply`). Служебная
 * зона организатора — по обычным путям `/organizer` и `/organizer/login`, чтобы
 * ссылку на вход можно было открыть напрямую и сохранить после перезагрузки.
 */

import { useCallback, useEffect, useState } from 'react'
import CuratorAuthProvider from './auth/CuratorAuthProvider.tsx'
import ParticipantAuthProvider from './auth/ParticipantAuthProvider.tsx'
import ApplicationPage from './pages/ApplicationPage.tsx'
import CuratorRoutes from './pages/CuratorRoutes.tsx'
import Landing from './pages/Landing.tsx'
import OrganizerRoutes from './pages/OrganizerRoutes.tsx'
import ParticipantRoutes from './pages/ParticipantRoutes.tsx'
import { setParticipantNotice } from './pages/participantNotice.ts'

type Page = 'home' | 'apply'

const pageFromHash = (): Page => (window.location.hash === '#apply' ? 'apply' : 'home')

const normalizePath = (path: string): string => {
  const trimmed = path.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

const isOrganizerPath = (path: string): boolean =>
  path === '/organizer' || path.startsWith('/organizer/')

const isCuratorPath = (path: string): boolean =>
  path === '/curator' || path.startsWith('/curator/')

const isParticipantPath = (path: string): boolean =>
  path === '/participant' || path.startsWith('/participant/')

const scrollToTop = () => {
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
}

export default function App() {
  const [page, setPage] = useState<Page>(pageFromHash)
  const [path, setPath] = useState(() => normalizePath(window.location.pathname))

  useEffect(() => {
    const syncPath = () => setPath(normalizePath(window.location.pathname))
    window.addEventListener('popstate', syncPath)
    return () => window.removeEventListener('popstate', syncPath)
  }, [])

  useEffect(() => {
    const syncPage = () => {
      const hash = window.location.hash
      setPage(pageFromHash())

      if (hash === '#apply') {
        requestAnimationFrame(scrollToTop)
        return
      }

      if (hash) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            document.querySelector(hash)?.scrollIntoView()
          })
        })
      }
    }

    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  const navigate = useCallback((next: string) => {
    window.history.pushState(null, '', next)
    setPath(normalizePath(next))
    scrollToTop()
  }, [])

  const openApply = () => {
    if (window.location.hash !== '#apply') window.location.hash = '#apply'
    setPage('apply')
    scrollToTop()
  }

  const openHome = () => {
    if (window.location.hash) window.location.hash = ''
    setPage('home')
    scrollToTop()
  }

  if (isParticipantPath(path)) {
    return (
      <ParticipantAuthProvider>
        <ParticipantRoutes path={path} onNavigate={navigate} />
      </ParticipantAuthProvider>
    )
  }

  if (isCuratorPath(path)) {
    return (
      <CuratorAuthProvider>
        <CuratorRoutes path={path} onNavigate={navigate} />
      </CuratorAuthProvider>
    )
  }

  if (isOrganizerPath(path)) {
    return <OrganizerRoutes path={path} onNavigate={navigate} />
  }

  return page === 'apply' ? (
    <ApplicationPage
      onApplied={(participantLogin) => {
        setParticipantNotice(participantLogin)
        navigate('/participant')
      }}
      onHome={openHome}
    />
  ) : (
    <Landing onApply={openApply} />
  )
}
