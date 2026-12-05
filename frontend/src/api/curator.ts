/**
 * API кабинета куратора.
 *
 * Использует отдельные cookie curator_session/curator_csrf; организаторская
 * сессия сюда не подходит и наоборот.
 */

export type Curator = {
  id: number
  login: string
  display_name: string
}

export type CuratorTeamSummary = {
  id: number
  name: string
  created_at: string
  member_count: number
}

export type CuratorTeamList = {
  items: CuratorTeamSummary[]
}

export type CuratorTeamMember = {
  id: number
  full_name: string
  course: string
  age: number
  telegram: string
  vk: string | null
  facts: string
}

export type CuratorTeamDetail = CuratorTeamSummary & {
  members: CuratorTeamMember[]
}

export const CURATOR_CSRF_COOKIE_NAME = 'curator_csrf'

export class CuratorApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'CuratorApiError'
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
    // Тело не JSON.
  }
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  if (!response.ok) {
    throw new CuratorApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as T
}

export function loginCurator(login: string, password: string): Promise<Curator> {
  return request<Curator>('/api/curator/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  })
}

export async function fetchCurrentCurator(): Promise<Curator | null> {
  const response = await fetch('/api/curator/auth/me', {
    credentials: 'same-origin',
  })
  if (response.status === 401) return null
  if (!response.ok) {
    throw new CuratorApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as Curator
}

export async function logoutCurator(): Promise<void> {
  const csrf = readCookie(CURATOR_CSRF_COOKIE_NAME)
  const response = await fetch('/api/curator/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: csrf ? { 'X-CSRF-Token': csrf } : {},
  })
  if (!response.ok) {
    throw new CuratorApiError(await errorMessage(response), response.status)
  }
}

export function fetchCuratorTeams(signal?: AbortSignal): Promise<CuratorTeamList> {
  return request<CuratorTeamList>('/api/curator/teams', { signal })
}

export function fetchCuratorTeam(
  teamId: number,
  signal?: AbortSignal,
): Promise<CuratorTeamDetail> {
  return request<CuratorTeamDetail>(`/api/curator/teams/${teamId}`, { signal })
}
