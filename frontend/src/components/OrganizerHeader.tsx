/**
 * Шапка кабинета организатора с навигацией «Заявки / Команды».
 *
 * Общая для списка заявок, полной заявки и раздела команд, чтобы переходы и выход
 * выглядели одинаково на всех страницах.
 */

import Logo from './Logo.tsx'

type OrganizerHeaderProps = {
  login: string
  section: 'applications' | 'teams' | 'curators' | 'announcements'
  isLoggingOut: boolean
  onLogout: () => void
}

export default function OrganizerHeader({
  login,
  section,
  isLoggingOut,
  onLogout,
}: OrganizerHeaderProps) {
  return (
    <header className="dashboard-header">
      <div className="dashboard-header-inner">
        <div className="dashboard-logo">
          <Logo href="/" />
        </div>
        <nav className="dashboard-nav" aria-label="Разделы кабинета">
          <a
            aria-current={section === 'applications' ? 'page' : undefined}
            className={
              'dashboard-nav-link' +
              (section === 'applications' ? ' is-active' : '')
            }
            href="/organizer"
          >
            Заявки
          </a>
          <a
            aria-current={section === 'teams' ? 'page' : undefined}
            className={
              'dashboard-nav-link' + (section === 'teams' ? ' is-active' : '')
            }
            href="/organizer/teams"
          >
            Команды
          </a>
          <a
            aria-current={section === 'curators' ? 'page' : undefined}
            className={
              'dashboard-nav-link' + (section === 'curators' ? ' is-active' : '')
            }
            href="/organizer/curators"
          >
            Кураторы
          </a>
          <a
            aria-current={section === 'announcements' ? 'page' : undefined}
            className={
              'dashboard-nav-link' + (section === 'announcements' ? ' is-active' : '')
            }
            href="/organizer/announcements"
          >
            Объявления
          </a>
        </nav>
        <div className="dashboard-actions">
          <span className="dashboard-user">
            Вы вошли как <strong>{login}</strong>
          </span>
          <a className="dashboard-home-link" href="/">
            На главную
          </a>
          <button
            className="btn-cta dashboard-logout"
            disabled={isLoggingOut}
            onClick={onLogout}
            type="button"
          >
            {isLoggingOut ? 'Выход…' : 'Выйти'}
          </button>
        </div>
      </div>
    </header>
  )
}
