/**
 * Ответы бэкенда по умолчанию для тестов фронта.
 *
 * Здесь — успешные ответы. Тест, которому нужен отказ, подменяет ответ у себя:
 * server.use(http.get(...)).
 */
import { http, HttpResponse } from 'msw'
import type { Health } from '../../api/health.ts'

export const handlers = [
  http.get('/api/health', () => HttpResponse.json<Health>({ status: 'ok', database: 'ok' })),
  http.post('/api/applications', () =>
    HttpResponse.json(
      { id: 1, status: 'ok', participant_login: 'participant-1' },
      { status: 201 },
    ),
  ),
  http.get('/api/auth/me', () =>
    HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 }),
  ),
  http.post('/api/auth/login', () =>
    HttpResponse.json({ detail: 'Неверный логин или пароль' }, { status: 401 }),
  ),
  http.post('/api/auth/logout', () => HttpResponse.json({ status: 'ok' })),
  http.get('/api/organizer/applications', () =>
    HttpResponse.json({
      items: [],
      total: 0,
      stats: { all: 0, new: 0, under_review: 0, approved: 0, rejected: 0 },
    }),
  ),
  http.get('/api/organizer/applications/:id', () =>
    HttpResponse.json({ detail: 'Заявка не найдена' }, { status: 404 }),
  ),
  http.patch('/api/organizer/applications/:id/status', () =>
    HttpResponse.json({ detail: 'Заявка не найдена' }, { status: 404 }),
  ),
  http.get('/api/organizer/teams', () => HttpResponse.json({ items: [] })),
  http.get('/api/organizer/teams/unassigned', () =>
    HttpResponse.json({ items: [], total: 0 }),
  ),
  http.get('/api/organizer/teams/:id', () =>
    HttpResponse.json({ detail: 'Команда не найдена' }, { status: 404 }),
  ),
  http.patch('/api/organizer/applications/:id/team', () =>
    HttpResponse.json({ detail: 'Заявка не найдена' }, { status: 404 }),
  ),
  http.get('/api/organizer/curators', () => HttpResponse.json({ items: [] })),
  http.post('/api/organizer/curators', () =>
    HttpResponse.json({ detail: 'Куратор не найден' }, { status: 404 }),
  ),
  http.patch('/api/organizer/curators/:id/active', () =>
    HttpResponse.json({ detail: 'Куратор не найден' }, { status: 404 }),
  ),
  http.patch('/api/organizer/teams/:id/curator', () =>
    HttpResponse.json({ detail: 'Команда не найдена' }, { status: 404 }),
  ),
  http.get('/api/curator/auth/me', () =>
    HttpResponse.json({ detail: 'Требуется авторизация куратора' }, { status: 401 }),
  ),
  http.post('/api/curator/auth/login', () =>
    HttpResponse.json({ detail: 'Неверный логин или пароль' }, { status: 401 }),
  ),
  http.post('/api/curator/auth/logout', () => HttpResponse.json({ status: 'ok' })),
  http.get('/api/curator/teams', () => HttpResponse.json({ items: [] })),
  http.get('/api/curator/teams/:id', () =>
    HttpResponse.json({ detail: 'Команда не найдена' }, { status: 404 }),
  ),
  http.get('/api/participant/auth/me', () =>
    HttpResponse.json({ detail: 'Требуется авторизация участника' }, { status: 401 }),
  ),
  http.post('/api/participant/auth/login', () =>
    HttpResponse.json({ detail: 'Неверный логин или пароль' }, { status: 401 }),
  ),
  http.post('/api/participant/auth/logout', () => HttpResponse.json({ status: 'ok' })),
  http.post('/api/participant/auth/change-password', () =>
    HttpResponse.json({ status: 'ok' }),
  ),
  http.get('/api/participant/me/application', () =>
    HttpResponse.json({ detail: 'Заявка не найдена' }, { status: 404 }),
  ),
  http.patch('/api/organizer/applications/:id/participant-account/active', () =>
    HttpResponse.json({ detail: 'Личный кабинет не создан' }, { status: 404 }),
  ),
  http.post('/api/organizer/applications/:id/participant-account/password', () =>
    HttpResponse.json({ detail: 'Личный кабинет не создан' }, { status: 404 }),
  ),
  http.get('/api/organizer/announcements', () => HttpResponse.json({ items: [] })),
  http.post('/api/organizer/announcements', () =>
    HttpResponse.json({ detail: 'Не найдено' }, { status: 404 }),
  ),
  http.get('/api/participant/announcements', () => HttpResponse.json({ items: [] })),
]
