/** Управление личным кабинетом участника организатором. */
import { CSRF_COOKIE_NAME } from './auth.ts'
import { OrganizerApiError } from './organizer.ts'

export type ParticipantAccountInfo = { login: string; is_active: boolean }

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

function headers(): Record<string, string> {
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
    // non-JSON
  }
  return 'Не удалось выполнить запрос.'
}

async function request<T>(url: string, options: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  if (!response.ok) throw new OrganizerApiError(await errorMessage(response), response.status)
  return (await response.json()) as T
}

export function setParticipantActive(
  applicationId: number,
  isActive: boolean,
): Promise<ParticipantAccountInfo> {
  return request<ParticipantAccountInfo>(
    `/api/organizer/applications/${applicationId}/participant-account/active`,
    { method: 'PATCH', headers: headers(), body: JSON.stringify({ is_active: isActive }) },
  )
}

export function resetParticipantPassword(
  applicationId: number,
  newPassword: string,
): Promise<{ status: string }> {
  return request<{ status: string }>(
    `/api/organizer/applications/${applicationId}/participant-account/password`,
    { method: 'POST', headers: headers(), body: JSON.stringify({ new_password: newPassword }) },
  )
}
