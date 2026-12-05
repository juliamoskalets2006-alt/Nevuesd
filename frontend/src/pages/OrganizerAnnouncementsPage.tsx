/** Объявления организатора: черновики, публикация, аудитория и удаление. */
import { useEffect, useRef, useState } from 'react'
import {
  AnnouncementsApiError,
  createAnnouncement,
  deleteAnnouncement,
  fetchOrganizerAnnouncements,
  publishAnnouncement,
  updateAnnouncement,
} from '../api/announcements.ts'
import type {
  AnnouncementAudience,
  OrganizerAnnouncement,
} from '../api/announcements.ts'
import type { ApplicationStatus } from '../api/organizer.ts'
import { STATUS_LABELS } from './applicationStatus.ts'
import { fetchTeams } from '../api/teams.ts'
import type { TeamSummary } from '../api/teams.ts'
import { useAuth } from '../auth/authContext.ts'
import OrganizerHeader from '../components/OrganizerHeader.tsx'

type Loaded = { items: OrganizerAnnouncement[]; key: string }
type LoadError = { message: string; key: string }

type Props = { onLoggedOut: () => void }

function formatDateTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
}

export default function OrganizerAnnouncementsPage({ onLoggedOut }: Props) {
  const { organizer, logout, refresh } = useAuth()
  const [data, setData] = useState<Loaded | null>(null)
  const [teams, setTeams] = useState<TeamSummary[]>([])
  const [error, setError] = useState<LoadError | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState<AnnouncementAudience>('all')
  const [teamId, setTeamId] = useState<number | ''>('')
  const [targetStatus, setTargetStatus] = useState<ApplicationStatus | ''>('')
  const [editingPublished, setEditingPublished] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const savingRef = useRef(false)
  const requestKey = String(reloadKey)
  const items = data?.key === requestKey ? data.items : []
  const isLoading = data?.key !== requestKey && error?.key !== requestKey
  const currentError = error?.key === requestKey ? error : null

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const key = String(reloadKey)
    Promise.all([fetchOrganizerAnnouncements(controller.signal), fetchTeams(controller.signal)])
      .then(([announcements, teamsPayload]) => {
        if (!active) return
        setData({ items: announcements.items, key })
        setTeams(teamsPayload.items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof AnnouncementsApiError && err.status === 401) {
          void refresh().then(onLoggedOut)
          return
        }
        setError({ message: err instanceof Error ? err.message : 'Не удалось загрузить объявления', key })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey, refresh, onLoggedOut])

  if (!organizer) return null

  const resetForm = () => {
    setEditingId(null)
    setTitle('')
    setBody('')
    setAudience('all')
    setTeamId('')
    setTargetStatus('')
    setEditingPublished(false)
    setFormError(null)
  }

  const startEdit = (item: OrganizerAnnouncement) => {
    setEditingId(item.id)
    setTitle(item.title)
    setBody(item.body)
    setAudience(item.audience)
    setTeamId(item.team?.id ?? '')
    setTargetStatus(item.target_status ?? '')
    setEditingPublished(item.status === 'published')
    setFormError(null)
    setSuccess(null)
  }

  const save = async (publish: boolean) => {
    if (savingRef.current) return
    if (!title.trim() || !body.trim()) {
      setFormError('Заполните заголовок и текст объявления.')
      return
    }
    if (audience === 'team' && !teamId) {
      setFormError('Выберите команду для командной аудитории.')
      return
    }
    if (audience === 'status' && !targetStatus) {
      setFormError('Выберите статус заявки.')
      return
    }
    savingRef.current = true
    setIsSaving(true)
    setFormError(null)
    setSuccess(null)
    const payload = {
      title,
      body,
      audience,
      team_id: audience === 'team' ? Number(teamId) : null,
      target_status:
        audience === 'status' ? (targetStatus as ApplicationStatus) : null,
    }
    try {
      let saved: OrganizerAnnouncement
      if (editingId === null) {
        saved = await createAnnouncement(payload)
      } else {
        saved = await updateAnnouncement(editingId, payload)
      }
      if (publish && saved.status !== 'published') {
        await publishAnnouncement(saved.id)
      }
      resetForm()
      setSuccess(publish ? 'Объявление опубликовано.' : 'Черновик сохранён.')
      setReloadKey((value) => value + 1)
    } catch (err) {
      if (err instanceof AnnouncementsApiError && err.status === 401) {
        await refresh()
        onLoggedOut()
        return
      }
      setFormError(err instanceof Error ? err.message : 'Не удалось сохранить объявление.')
    } finally {
      savingRef.current = false
      setIsSaving(false)
    }
  }

  const publish = async (item: OrganizerAnnouncement) => {
    try {
      await publishAnnouncement(item.id)
      setSuccess('Объявление опубликовано.')
      setReloadKey((value) => value + 1)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось опубликовать объявление.')
    }
  }

  const remove = async (item: OrganizerAnnouncement) => {
    if (!window.confirm(`Удалить объявление «${item.title}»?`)) return
    try {
      await deleteAnnouncement(item.id)
      setSuccess('Объявление удалено.')
      setReloadKey((value) => value + 1)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось удалить объявление.')
    }
  }

  const submitLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    setLogoutError(null)
    try {
      await logout()
      onLoggedOut()
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Не удалось выйти.')
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <div className="dashboard-page">
      <OrganizerHeader
        isLoggingOut={isLoggingOut}
        login={organizer.login}
        onLogout={submitLogout}
        section="announcements"
      />
      <main className="dashboard-main">
        <p className="section-kicker">НЕвыезд · организаторы</p>
        <h1 className="dashboard-title">Объявления</h1>
        <p className="dashboard-lead">Общие новости и сообщения конкретным командам.</p>
        {logoutError && <div className="auth-error" role="alert">{logoutError}</div>}

        <section className="teams-panel announcement-form-panel" aria-labelledby="announcement-form-title">
          <h2 id="announcement-form-title">{editingId === null ? 'Новое объявление' : 'Редактирование'}</h2>
          <div className="announcement-form">
            <label className="dashboard-field">
              <span>Заголовок</span>
              <input maxLength={200} onChange={(e) => setTitle(e.target.value)} value={title} />
            </label>
            <label className="dashboard-field">
              <span>Текст</span>
              <textarea maxLength={20000} onChange={(e) => setBody(e.target.value)} rows={5} value={body} />
            </label>
            <label className="dashboard-field">
              <span>Аудитория</span>
              <select
                disabled={editingPublished}
                onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}
                value={audience}
              >
                <option value="all">Все участники</option>
                <option value="team">Конкретная команда</option>
                <option value="status">По статусу заявки</option>
              </select>
            </label>
            {audience === 'team' && (
              <label className="dashboard-field">
                <span>Команда</span>
                <select
                  disabled={editingPublished}
                  onChange={(e) => setTeamId(e.target.value ? Number(e.target.value) : '')}
                  value={teamId}
                >
                  <option value="">Выберите команду</option>
                  {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </label>
            )}
            {audience === 'status' && (
              <>
                <label className="dashboard-field">
                  <span>Статус заявки</span>
                  <select
                    disabled={editingPublished}
                    onChange={(e) => setTargetStatus(e.target.value as ApplicationStatus | '')}
                    value={targetStatus}
                  >
                    <option value="">Выберите статус</option>
                    <option value="new">Новая заявка</option>
                    <option value="under_review">На рассмотрении</option>
                    <option value="approved">Заявка одобрена</option>
                    <option value="rejected">Заявка отклонена</option>
                  </select>
                </label>
                <p className="team-meta">
                  Получатели определяются на момент публикации. Объявление останется в их личных кабинетах, даже если статус заявки впоследствии изменится.
                </p>
              </>
            )}
            <div className="teams-form-actions">
              <button className="dashboard-page-button" disabled={isSaving} onClick={() => void save(false)} type="button">
                Сохранить черновик
              </button>
              <button className="btn-cta" disabled={isSaving} onClick={() => void save(true)} type="button">
                {isSaving ? 'Сохраняем…' : 'Опубликовать'}
              </button>
              {editingId !== null && (
                <button className="dashboard-page-button" onClick={resetForm} type="button">Отмена</button>
              )}
            </div>
          </div>
          {formError && <div className="auth-error" role="alert">{formError}</div>}
          {success && <p className="detail-success" role="status">{success}</p>}
        </section>

        <section className="teams-panel" aria-labelledby="announcements-list-title">
          <div className="dashboard-panel-head">
            <h2 id="announcements-list-title">Мои объявления</h2>
            <span className="dashboard-total">{items.length} всего</span>
          </div>
          {currentError ? (
            <div className="dashboard-state dashboard-error" role="alert">
              <p>{currentError.message}</p>
              <button className="btn-cta" onClick={() => setReloadKey((v) => v + 1)} type="button">Повторить</button>
            </div>
          ) : isLoading ? (
            <p className="dashboard-state" role="status">Загружаем объявления…</p>
          ) : items.length === 0 ? (
            <p className="dashboard-state">Объявлений пока нет.</p>
          ) : (
            <ul className="announcement-list">
              {items.map((item) => (
                <li className="announcement-card" key={item.id}>
                  <div className="announcement-head">
                    <h3>{item.title}</h3>
                    <span className={`status-badge ${item.status === 'published' ? 'status-approved' : 'status-new'}`}>
                      {item.status === 'published' ? 'Опубликовано' : 'Черновик'}
                    </span>
                  </div>
                  <p className="announcement-body">{item.body}</p>
                  <p className="team-meta">
                    {item.audience === 'all'
                      ? 'Все участники'
                      : item.audience === 'team'
                        ? `Команда: ${item.team?.name ?? '—'}`
                        : `Статус: ${item.target_status ? STATUS_LABELS[item.target_status] : '—'}`}
                    {item.published_at ? ` · Опубликовано ${formatDateTime(item.published_at)}` : ''}
                  </p>
                  <div className="team-row-actions">
                    <button className="dashboard-page-button" onClick={() => startEdit(item)} type="button">Редактировать</button>
                    {item.status === 'draft' && (
                      <button className="btn-cta" onClick={() => void publish(item)} type="button">Опубликовать</button>
                    )}
                    <button className="dashboard-page-button dashboard-danger" onClick={() => void remove(item)} type="button">Удалить</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
