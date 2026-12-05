/**
 * API кабинета организатора: список заявок.
 *
 * Запросы идут с credentials: same-origin — сессия в HttpOnly cookie. Все
 * фильтры, поиск и пагинация передаются backend, чтобы не грузить все заявки.
 */

import { CSRF_COOKIE_NAME } from './auth.ts'

export type ApplicationStatus = 'under_review' | 'approved' | 'rejected'
export type HistoricalApplicationStatus = ApplicationStatus | 'new'

export type OrganizerApplication = {
  id: number
  full_name: string
  course: string
  age: number
  created_at: string
  status: ApplicationStatus
}

export type ApplicationStats = {
  all: number
  under_review: number
  approved: number
  rejected: number
}

export type ApplicationList = {
  items: OrganizerApplication[]
  total: number
  stats: ApplicationStats
}

export class OrganizerApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'OrganizerApiError'
    this.status = status
  }
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown }
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // Тело не JSON — покажем общий текст ниже.
  }
  return 'Не удалось загрузить заявки. Попробуйте ещё раз.'
}

type FetchApplicationsParams = {
  search: string
  status: ApplicationStatus | ''
  limit: number
  offset: number
  signal?: AbortSignal
}

export async function fetchOrganizerApplications({
  search,
  status,
  limit,
  offset,
  signal,
}: FetchApplicationsParams): Promise<ApplicationList> {
  const params = new URLSearchParams()
  if (search) params.set('search', search)
  if (status) params.set('status', status)
  params.set('limit', String(limit))
  params.set('offset', String(offset))

  const response = await fetch(`/api/organizer/applications?${params.toString()}`, {
    credentials: 'same-origin',
    signal,
  })
  if (!response.ok) {
    throw new OrganizerApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as ApplicationList
}

export type ApplicationConsentData = {
  consent_school: boolean
  consent_responsibility: boolean
  consent_refund: boolean
}

export type StatusHistoryItem = {
  previous_status: HistoricalApplicationStatus
  new_status: HistoricalApplicationStatus
  organizer_login: string
  changed_at: string
}

export type ApplicationDetail = {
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
  consents: ApplicationConsentData | null
  history: StatusHistoryItem[]
  allowed_transitions: ApplicationStatus[]
  participant_account: { login: string; is_active: boolean } | null
}

export type StatusChangeResult = {
  id: number
  status: ApplicationStatus
  changed: boolean
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

export async function fetchOrganizerApplication(
  applicationId: number,
  signal?: AbortSignal,
): Promise<ApplicationDetail> {
  const response = await fetch(`/api/organizer/applications/${applicationId}`, {
    credentials: 'same-origin',
    signal,
  })
  if (!response.ok) {
    throw new OrganizerApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as ApplicationDetail
}

export async function updateOrganizerApplicationStatus(
  applicationId: number,
  status: ApplicationStatus,
): Promise<StatusChangeResult> {
  const csrfToken = readCookie(CSRF_COOKIE_NAME)
  const response = await fetch(`/api/organizer/applications/${applicationId}/status`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: JSON.stringify({ status }),
  })
  if (!response.ok) {
    throw new OrganizerApiError(await errorMessage(response), response.status)
  }
  return (await response.json()) as StatusChangeResult
}
