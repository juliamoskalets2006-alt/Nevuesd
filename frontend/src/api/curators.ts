/**
 * API управления кураторами для организатора.
 *
 * Пароль передаётся только при создании; в ответах его нет. Назначение куратора
 * на команду идёт через отдельный PATCH с CSRF-заголовком организатора.
 */

import { CSRF_COOKIE_NAME } from './auth.ts'
import { OrganizerApiError } from './organizer.ts'

export type CuratorTeamInfo = {
  id: number
  name: string
}

export type CuratorAccount = {
  id: number
  login: string
  display_name: string
  is_active: boolean
  created_at: string
  team: CuratorTeamInfo | null
}

export type CuratorList = {
  items: CuratorAccount[]
}

export type CuratorCreateData = {
  login: string
  display_name: string
  password: string
}

export type TeamCuratorAssignmentResult = {
  team_id: number
  curator_id: number | null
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
    // Тело не JSON.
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

export function fetchCurators(signal?: AbortSignal): Promise<CuratorList> {
  return request<CuratorList>('/api/organizer/curators', { signal })
}

export function createCurator(data: CuratorCreateData): Promise<CuratorAccount> {
  return request<CuratorAccount>('/api/organizer/curators', {
    method: 'POST',
    headers: mutationHeaders(),
    body: JSON.stringify(data),
  })
}

export function setCuratorActive(
  curatorId: number,
  isActive: boolean,
): Promise<CuratorAccount> {
  return request<CuratorAccount>(`/api/organizer/curators/${curatorId}/active`, {
    method: 'PATCH',
    headers: mutationHeaders(),
    body: JSON.stringify({ is_active: isActive }),
  })
}

export function assignTeamCurator(
  teamId: number,
  curatorId: number | null,
): Promise<TeamCuratorAssignmentResult> {
  return request<TeamCuratorAssignmentResult>(
    `/api/organizer/teams/${teamId}/curator`,
    {
      method: 'PATCH',
      headers: mutationHeaders(),
      body: JSON.stringify({ curator_id: curatorId }),
    },
  )
}
