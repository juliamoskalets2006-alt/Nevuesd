/** Шапка личного кабинета участника, отдельная от организатора и куратора. */
import Logo from './Logo.tsx'

type ParticipantHeaderProps = {
  fullName: string
  isLoggingOut: boolean
  onLogout: () => void
}

export default function ParticipantHeader({
  fullName,
  isLoggingOut,
  onLogout,
}: ParticipantHeaderProps) {
  return (
    <header className="participant-header">
      <div className="dashboard-header-inner">
        <div className="dashboard-logo">
          <Logo href="/" />
        </div>
        <span className="participant-badge">Личный кабинет участника</span>
        <div className="dashboard-actions">
          <span className="dashboard-user">
            Вы вошли как <strong>{fullName}</strong>
          </span>
          <a className="dashboard-home-link" href="/participant/announcements">
            Объявления
          </a>
          <a className="dashboard-home-link" href="/">
            На главную
          </a>
          <button
            className="btn-cta dashboard-logout participant-logout"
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
