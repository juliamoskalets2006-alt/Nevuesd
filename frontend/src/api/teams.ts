/**
 * API команд и ручного распределения участников.
 *
 * Изменяющие запросы отправляют CSRF-заголовок из cookie и работают с той же
 * серверной сессией. Никаких команд по умолчанию клиент не создаёт.
 */

import { CSRF_COOKIE_NAME } from './auth.ts'
import { OrganizerApiError } from './organizer.ts'
import type { ApplicationStatus } from './organizer.ts'

export type TeamCuratorInfo = {
  id: number
  login: string
  display_name: string
}

export type TeamSummary = {
  id: number
  name: string
  created_at: string
  member_count: number
  curator: TeamCuratorInfo | null
}

export type TeamList = {
  items: TeamSummary[]
}

export type TeamMember = {
  id: number
  full_name: string
  course: string
  age: number
  status: ApplicationStatus
}

export type TeamDetail = TeamSummary & {
  members: TeamMember[]
}

export type UnassignedApplication = {
  id: number
  full_name: string
  course: string
  age: number
  created_at: string
}

export type UnassignedList = {
  items: UnassignedApplication[]
  total: number
}

export type TeamAssignmentResult = {
  id: number
  team_id: number | null
  changed: boolean
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

function mutationHeaders(): Record<string, string> {
  const csrf = readCookie(CSRF_COOKIE_NAME)
  return {
    'Content-Type': 'application/json',
    ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
  }
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown }
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // Тело не JSON — покажем общий текст.
  }
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  if (!response.ok) {
    throw new OrganizerApiError(await errorMessage(response), response.status)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export function fetchTeams(signal?: AbortSignal): Promise<TeamList> {
  return request<TeamList>('/api/organizer/teams', { signal })
}

export function createTeam(name: string): Promise<TeamSummary> {
  return request<TeamSummary>('/api/organizer/teams', {
    method: 'POST',
    headers: mutationHeaders(),
    body: JSON.stringify({ name }),
  })
}

export function renameTeam(teamId: number, name: string): Promise<TeamSummary> {
  return request<TeamSummary>(`/api/organizer/teams/${teamId}`, {
    method: 'PATCH',
    headers: mutationHeaders(),
    body: JSON.stringify({ name }),
  })
}

export function deleteTeam(teamId: number): Promise<void> {
  return request<void>(`/api/organizer/teams/${teamId}`, {
    method: 'DELETE',
    headers: mutationHeaders(),
  })
}

export function fetchTeam(teamId: number, signal?: AbortSignal): Promise<TeamDetail> {
  return request<TeamDetail>(`/api/organizer/teams/${teamId}`, { signal })
}

type UnassignedParams = {
  search: string
  limit: number
  offset: number
  signal?: AbortSignal
}

export function fetchUnassigned({
  search,
  limit,
  offset,
  signal,
}: UnassignedParams): Promise<UnassignedList> {
  const params = new URLSearchParams()
  if (search) params.set('search', search)
  params.set('limit', String(limit))
  params.set('offset', String(offset))
  return request<UnassignedList>(
    `/api/organizer/teams/unassigned?${params.toString()}`,
    { signal },
  )
}

export function assignApplicationTeam(
  applicationId: number,
  teamId: number | null,
): Promise<TeamAssignmentResult> {
  return request<TeamAssignmentResult>(
    `/api/organizer/applications/${applicationId}/team`,
    {
      method: 'PATCH',
      headers: mutationHeaders(),
      body: JSON.stringify({ team_id: teamId }),
    },
  )
}
