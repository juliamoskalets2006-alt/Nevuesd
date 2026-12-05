/**
 * Подписи и варианты статусов заявки для интерфейса кабинета.
 *
 * Технические значения стабильны, русские подписи живут только здесь.
 */

import type {
  ApplicationStatus,
  HistoricalApplicationStatus,
} from '../api/organizer.ts'

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  under_review: 'На рассмотрении',
  approved: 'Одобрена',
  rejected: 'Отклонена',
}

export const HISTORY_STATUS_LABELS: Record<HistoricalApplicationStatus, string> = {
  new: 'Новая',
  ...STATUS_LABELS,
}

export const STATUS_OPTIONS: Array<{ value: ApplicationStatus | ''; label: string }> = [
  { value: '', label: 'Все статусы' },
  { value: 'under_review', label: STATUS_LABELS.under_review },
  { value: 'approved', label: STATUS_LABELS.approved },
  { value: 'rejected', label: STATUS_LABELS.rejected },
]
