/** Объявления: management API организатора и лента участника. */
import { CSRF_COOKIE_NAME } from './auth.ts'

export type AnnouncementAudience = 'all' | 'team' | 'status'
export type AnnouncementStatus = 'draft' | 'published'
export type AnnouncementTeam = { id: number; name: string }

export type OrganizerAnnouncement = {
  id: number
  title: string
  body: string
  audience: AnnouncementAudience
  team: AnnouncementTeam | null
  target_status: import('./organizer.ts').ApplicationStatus | null
  status: AnnouncementStatus
  created_at: string
  published_at: string | null
}

export type ParticipantAnnouncement = {
  id: number
  title: string
  body: string
  audience: AnnouncementAudience
  team_name: string | null
  target_status: import('./organizer.ts').ApplicationStatus | null
  published_at: string
}

export type AnnouncementInput = {
  title: string
  body: string
  audience: AnnouncementAudience
  team_id: number | null
  target_status: import('./organizer.ts').ApplicationStatus | null
}

export class AnnouncementsApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'AnnouncementsApiError'
    this.status = status
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown }
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // non-JSON
  }
  return 'Не удалось выполнить запрос.'
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  if (!response.ok) throw new AnnouncementsApiError(await errorMessage(response), response.status)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function orgHeaders(): Record<string, string> {
  const csrf = readCookie(CSRF_COOKIE_NAME)
  return {
    'Content-Type': 'application/json',
    ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
  }
}

export function fetchOrganizerAnnouncements(signal?: AbortSignal): Promise<{ items: OrganizerAnnouncement[] }> {
  return request<{ items: OrganizerAnnouncement[] }>('/api/organizer/announcements', { signal })
}

export function createAnnouncement(data: AnnouncementInput): Promise<OrganizerAnnouncement> {
  return request('/api/organizer/announcements', {
    method: 'POST',
    headers: orgHeaders(),
    body: JSON.stringify(data),
  })
}

export function updateAnnouncement(id: number, data: AnnouncementInput): Promise<OrganizerAnnouncement> {
  return request(`/api/organizer/announcements/${id}`, {
    method: 'PATCH',
    headers: orgHeaders(),
    body: JSON.stringify(data),
  })
}

export function publishAnnouncement(id: number): Promise<OrganizerAnnouncement> {
  return request(`/api/organizer/announcements/${id}/publish`, {
    method: 'POST',
    headers: orgHeaders(),
  })
}

export function deleteAnnouncement(id: number): Promise<void> {
  return request<void>(`/api/organizer/announcements/${id}`, {
    method: 'DELETE',
    headers: orgHeaders(),
  })
}

export function fetchParticipantAnnouncements(signal?: AbortSignal): Promise<{ items: ParticipantAnnouncement[] }> {
  return request<{ items: ParticipantAnnouncement[] }>('/api/participant/announcements', { signal })
}
