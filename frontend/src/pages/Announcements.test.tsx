/** Объявления: черновики/публикация организатора и лента участника. */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { OrganizerAnnouncement, ParticipantAnnouncement } from '../api/announcements.ts'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'

const ORGANIZER = { id: 7, login: 'organizer' }
const PARTICIPANT = { id: 1, login: 'participant-1', full_name: 'Иван Петров' }
const DRAFT: OrganizerAnnouncement = {
  id: 1,
  title: 'Черновик',
  body: 'Текст черновика',
  audience: 'all',
  team: null,
  target_status: null,
  status: 'draft',
  created_at: '2026-02-01T10:00:00',
  published_at: null,
}
const PARTICIPANT_ITEM: ParticipantAnnouncement = {
  id: 2,
  title: 'Опубликовано',
  body: 'Текст для участника',
  audience: 'all',
  team_name: null,
  target_status: null,
  published_at: '2026-02-02T10:00:00',
}

function renderOrganizer() {
  window.history.replaceState(null, '', '/organizer/announcements')
  return render(<AuthProvider><App /></AuthProvider>)
}

function renderParticipant() {
  window.history.replaceState(null, '', '/participant/announcements')
  return render(<App />)
}

function organizerAuth() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
  server.use(http.get('/api/organizer/teams', () => HttpResponse.json({ items: [] })))
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'organizer_csrf=; Max-Age=0; path=/'
  document.cookie = 'participant_csrf=; Max-Age=0; path=/'
})

describe('Объявления', () => {
  it('организатор видит пустое состояние', async () => {
    organizerAuth()
    server.use(http.get('/api/organizer/announcements', () => HttpResponse.json({ items: [] })))
    renderOrganizer()

    expect(await screen.findByRole('heading', { name: 'Объявления' })).toBeInTheDocument()
    expect(await screen.findByText('Объявлений пока нет.')).toBeInTheDocument()
  })

  it('организатор сохраняет черновик и публикует его', async () => {
    const user = userEvent.setup()
    organizerAuth()
    let items: OrganizerAnnouncement[] = []
    server.use(
      http.get('/api/organizer/announcements', () => HttpResponse.json({ items })),
      http.post('/api/organizer/announcements', async ({ request }) => {
        const input = (await request.json()) as { title: string; body: string }
        items = [
          { ...DRAFT, id: 1, title: input.title, body: input.body },
        ]
        return HttpResponse.json(items[0], { status: 201 })
      }),
      http.post('/api/organizer/announcements/1/publish', () => {
        items = [{ ...items[0], status: 'published', published_at: '2026-02-02T10:00:00' }]
        return HttpResponse.json(items[0])
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderOrganizer()

    await screen.findByRole('heading', { name: 'Объявления' })
    await user.type(screen.getByLabelText('Заголовок'), 'Новое объявление')
    await user.type(screen.getByLabelText('Текст'), 'Текст объявления')
    await user.click(screen.getByRole('button', { name: 'Сохранить черновик' }))
    const title = await screen.findByRole('heading', { name: 'Новое объявление', level: 3 })
    expect(screen.getByText('Черновик')).toBeInTheDocument()

    const card = title.closest('li')!
    await user.click(within(card).getByRole('button', { name: 'Опубликовать' }))
    expect(await screen.findByText('Объявление опубликовано.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Опубликовано')).toBeInTheDocument())
  })

  it('организатор создаёт объявление по статусу заявки', async () => {
    const user = userEvent.setup()
    organizerAuth()
    let items: OrganizerAnnouncement[] = []
    let posted: { target_status?: string } = {}
    server.use(
      http.get('/api/organizer/announcements', () => HttpResponse.json({ items })),
      http.post('/api/organizer/announcements', async ({ request }) => {
        posted = (await request.json()) as { target_status?: string }
        items = [
          {
            ...DRAFT,
            id: 3,
            title: 'Статусное',
            audience: 'status',
            target_status: 'under_review',
          },
        ]
        return HttpResponse.json(items[0], { status: 201 })
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderOrganizer()

    await screen.findByRole('heading', { name: 'Объявления' })
    await user.selectOptions(screen.getByLabelText('Аудитория'), 'status')
    expect(
      screen.getByText(/Получатели определяются на момент публикации/),
    ).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Статус заявки'), 'under_review')
    await user.type(screen.getByLabelText('Заголовок'), 'Статусное')
    await user.type(screen.getByLabelText('Текст'), 'Текст')
    await user.click(screen.getByRole('button', { name: 'Сохранить черновик' }))

    expect(await screen.findByText('Статус: На рассмотрении')).toBeInTheDocument()
    expect(posted.target_status).toBe('under_review')
  })

  it('организатор видит ошибку API', async () => {
    organizerAuth()
    server.use(
      http.get('/api/organizer/announcements', () =>
        HttpResponse.json({ detail: 'Сервис недоступен' }, { status: 500 }),
      ),
    )
    renderOrganizer()

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервис недоступен')
  })

  it('участник видит опубликованные объявления и пустое состояние', async () => {
    server.use(
      http.get('/api/participant/auth/me', () => HttpResponse.json(PARTICIPANT)),
      http.get('/api/participant/announcements', () =>
        HttpResponse.json({ items: [PARTICIPANT_ITEM] }),
      ),
    )
    renderParticipant()

    expect(await screen.findByRole('heading', { name: 'Объявления' })).toBeInTheDocument()
    expect(await screen.findByText('Опубликовано')).toBeInTheDocument()
    expect(screen.getByText('Текст для участника')).toBeInTheDocument()
  })

  it('участник видит статусное объявление своей аудитории', async () => {
    server.use(
      http.get('/api/participant/auth/me', () => HttpResponse.json(PARTICIPANT)),
      http.get('/api/participant/announcements', () =>
        HttpResponse.json({
          items: [
            {
              ...PARTICIPANT_ITEM,
              title: 'Статусное',
              audience: 'status',
              target_status: 'under_review',
            },
          ],
        }),
      ),
    )
    renderParticipant()

    expect(await screen.findByText('Статусное')).toBeInTheDocument()
    expect(screen.getByText('Для статуса: На рассмотрении')).toBeInTheDocument()
  })

  it('участник видит пустое состояние без объявлений', async () => {
    server.use(
      http.get('/api/participant/auth/me', () => HttpResponse.json(PARTICIPANT)),
      http.get('/api/participant/announcements', () => HttpResponse.json({ items: [] })),
    )
    renderParticipant()

    expect(await screen.findByText('Пока нет объявлений.')).toBeInTheDocument()
  })

  it('участник уходит на вход при 401', async () => {
    renderParticipant()
    expect(await screen.findByRole('heading', { name: 'Вход участника' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/participant/login')
  })
})
