/**
 * Запросы авторизации организатора.
 *
 * Токены не сохраняются в localStorage/sessionStorage: сессия живёт в HttpOnly
 * cookie, а CSRF-токен фронт читает из отдельной cookie и отправляет заголовком.
 */

export type Organizer = {
  id: number
  login: string
}

export type Credentials = {
  login: string
  password: string
}

export const CSRF_COOKIE_NAME = 'organizer_csrf'

export class AuthError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'AuthError'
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
    // Тело не JSON — покажем общий текст ниже.
  }
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
}

export async function loginOrganizer(credentials: Credentials): Promise<Organizer> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  })
  if (!response.ok) {
    throw new AuthError(await errorMessage(response), response.status)
  }
  return (await response.json()) as Organizer
}

export async function fetchCurrentOrganizer(): Promise<Organizer | null> {
  const response = await fetch('/api/auth/me', { credentials: 'same-origin' })
  if (response.status === 401) return null
  if (!response.ok) {
    throw new AuthError(await errorMessage(response), response.status)
  }
  return (await response.json()) as Organizer
}

export async function logoutOrganizer(): Promise<void> {
  const csrfToken = readCookie(CSRF_COOKIE_NAME)
  const response = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
  })
  if (!response.ok) {
    throw new AuthError(await errorMessage(response), response.status)
  }
}
