/**
 * Шапка кабинета куратора.
 *
 * Визуально отделена от организаторской: другой акцент и только кураторские
 * действия (домой и выход), без управления командами и заявками.
 */

import Logo from './Logo.tsx'

type CuratorHeaderProps = {
  displayName: string
  isLoggingOut: boolean
  onLogout: () => void
}

export default function CuratorHeader({
  displayName,
  isLoggingOut,
  onLogout,
}: CuratorHeaderProps) {
  return (
    <header className="curator-header">
      <div className="dashboard-header-inner">
        <div className="dashboard-logo">
          <Logo href="/" />
        </div>
        <span className="curator-badge">Кабинет куратора</span>
        <div className="dashboard-actions">
          <span className="dashboard-user">
            Вы вошли как <strong>{displayName}</strong>
          </span>
          <a className="dashboard-home-link" href="/">
            На главную
          </a>
          <button
            className="btn-cta dashboard-logout curator-logout"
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
