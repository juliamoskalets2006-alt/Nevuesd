/**
 * Корневой компонент приложения.
 *
 * Две страницы по хэшу: главная и полная анкета участника (`#apply`). Хэш выбран
 * вместо роутера, чтобы не добавлять зависимость; браузерные «назад/вперёд»
 * работают через hashchange.
 */
import { useEffect, useState } from 'react'
import ApplicationPage from './pages/ApplicationPage.tsx'
import Landing from './pages/Landing.tsx'

type Page = 'home' | 'apply'

const pageFromHash = (): Page => (window.location.hash === '#apply' ? 'apply' : 'home')

const scrollToTop = () => {
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
}

export default function App() {
  const [page, setPage] = useState<Page>(pageFromHash)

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

  return page === 'apply' ? (
    <ApplicationPage onHome={openHome} />
  ) : (
    <Landing onApply={openApply} />
  )
}
