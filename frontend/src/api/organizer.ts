/**
 * API кабинета организатора: список заявок.
 *
 * Запросы идут с credentials: same-origin — сессия в HttpOnly cookie. Все
 * фильтры, поиск и пагинация передаются backend, чтобы не грузить все заявки.
 */

export type ApplicationStatus = 'new' | 'under_review' | 'approved' | 'rejected'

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
  new: number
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
