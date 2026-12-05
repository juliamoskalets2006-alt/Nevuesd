/**
 * API личного кабинета участника.
 *
 * Отдельные cookie participant_session/participant_csrf; пароль и токены не
 * сохраняются в браузерных хранилищах.
 */

import type { ApplicationStatus } from './organizer.ts'

export type Participant = {
  id: number
  login: string
  full_name: string
}

export type ParticipantConsentData = {
  consent_school: boolean
  consent_responsibility: boolean
  consent_refund: boolean
}

export type ParticipantTeamInfo = { id: number; name: string }
export type ParticipantCuratorInfo = { display_name: string }

export type ParticipantApplication = {
  id: number
  full_name: string
  birth_date: string
  age: number
  course: string
  telegram: string
  vk: string | null
  organizations: string | null
  source: string | null
  motivation: string
  facts: string
  meme: string | null
  visited: string
  fee: string
  health: string
  health_details: string | null
  created_at: string
  status: ApplicationStatus
  last_status_changed_at: string | null
  team: ParticipantTeamInfo | null
  curator: ParticipantCuratorInfo | null
  consents: ParticipantConsentData | null
}

export const PARTICIPANT_CSRF_COOKIE_NAME = 'participant_csrf'

export class ParticipantApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ParticipantApiError'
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
    throw new ParticipantApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as T
}

export function loginParticipant(login: string, password: string): Promise<Participant> {
  return request<Participant>('/api/participant/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  })
}

export async function fetchCurrentParticipant(): Promise<Participant | null> {
  const response = await fetch('/api/participant/auth/me', {
    credentials: 'same-origin',
  })
  if (response.status === 401) return null
  if (!response.ok) {
    throw new ParticipantApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as Participant
}

export async function logoutParticipant(): Promise<void> {
  const csrf = readCookie(PARTICIPANT_CSRF_COOKIE_NAME)
  const response = await fetch('/api/participant/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: csrf ? { 'X-CSRF-Token': csrf } : {},
  })
  if (!response.ok) {
    throw new ParticipantApiError(await errorMessage(response), response.status)
  }
}

export function fetchParticipantApplication(
  signal?: AbortSignal,
): Promise<ParticipantApplication> {
  return request<ParticipantApplication>('/api/participant/me/application', { signal })
}

export function changeParticipantPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const csrf = readCookie(PARTICIPANT_CSRF_COOKIE_NAME)
  return request<void>('/api/participant/auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
    },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  })
}
