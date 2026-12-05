/**
 * Состав команды: участники, перемещение в другую команду и исключение.
 *
 * Проверяется, что страница показывает только разрешённые поля и после действий
 * обновляет состав; чувствительные данные анкеты сюда не попадают.
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'
import type { TeamDetail, TeamList } from '../api/teams.ts'

const ORGANIZER = { id: 7, login: 'organizer' }
const FIRST_TEAM: TeamDetail = {
  id: 1,
  name: 'Тигры',
  created_at: '2026-02-01T10:00:00',
  member_count: 1,
  curator: null,
  members: [
    {
      id: 10,
      full_name: 'Иван Петров',
      course: '22ПИ-1',
      age: 20,
      status: 'approved',
    },
  ],
}
const SECOND_TEAM = {
  id: 2,
  name: 'Львы',
  created_at: '2026-02-02T10:00:00',
  member_count: 0,
  curator: null,
}

function renderTeam() {
  window.history.replaceState(null, '', '/organizer/teams/1')
  return render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  )
}

function authenticated() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
}

function teamsList(): TeamList {
  return {
    items: [
      {
        id: FIRST_TEAM.id,
        name: FIRST_TEAM.name,
        created_at: FIRST_TEAM.created_at,
        member_count: FIRST_TEAM.member_count,
        curator: FIRST_TEAM.curator,
      },
      SECOND_TEAM,
    ],
  }
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'organizer_csrf=; Max-Age=0; path=/'
  vi.restoreAllMocks()
})

describe('Состав команды', () => {
  it('показывает команду, участника и безопасные поля', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/teams/1', () => HttpResponse.json(FIRST_TEAM)),
      http.get('/api/organizer/teams', () => HttpResponse.json(teamsList())),
    )
    renderTeam()

    expect(await screen.findByRole('heading', { name: 'Тигры' })).toBeInTheDocument()
    expect(screen.getByText('Иван Петров')).toBeInTheDocument()
    expect(screen.getByText(/22ПИ-1/)).toBeInTheDocument()
    expect(screen.getByText(/20 лет/)).toBeInTheDocument()
    expect(screen.getByText('Одобрена')).toBeInTheDocument()
    expect(screen.queryByText(/Аллергия/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Хочу на НЕвыезд/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← К списку команд' })).toHaveAttribute(
      'href',
      '/organizer/teams',
    )
  })

  it('перемещает участника в другую команду', async () => {
    const user = userEvent.setup()
    let current: TeamDetail = FIRST_TEAM
    authenticated()
    server.use(
      http.get('/api/organizer/teams/1', () => HttpResponse.json(current)),
      http.get('/api/organizer/teams', () => HttpResponse.json(teamsList())),
      http.patch('/api/organizer/applications/10/team', ({ request }) => {
        if (request.headers.get('x-csrf-token') !== 'test-csrf') {
          return HttpResponse.json({ detail: 'Неверный CSRF-токен' }, { status: 403 })
        }
        current = { ...FIRST_TEAM, member_count: 0, members: [] }
        return HttpResponse.json({ id: 10, team_id: 2, changed: true })
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderTeam()

    await screen.findByText('Иван Петров')
    await user.selectOptions(screen.getByLabelText('Переместить Иван Петров'), '2')
    await user.click(screen.getByRole('button', { name: 'Переместить' }))

    expect(await screen.findByText('Участник переведён в другую команду.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('В команде пока нет участников.')).toBeInTheDocument()
    })
  })

  it('исключает участника с подтверждением', async () => {
    const user = userEvent.setup()
    let current: TeamDetail = FIRST_TEAM
    authenticated()
    server.use(
      http.get('/api/organizer/teams/1', () => HttpResponse.json(current)),
      http.get('/api/organizer/teams', () => HttpResponse.json(teamsList())),
      http.patch('/api/organizer/applications/10/team', () => {
        current = { ...FIRST_TEAM, member_count: 0, members: [] }
        return HttpResponse.json({ id: 10, team_id: null, changed: true })
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderTeam()

    await screen.findByText('Иван Петров')
    await user.click(screen.getByRole('button', { name: 'Исключить' }))

    expect(await screen.findByText('Участник исключён из команды.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('В команде пока нет участников.')).toBeInTheDocument()
    })
  })

  it('показывает 404 для отсутствующей команды', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/teams/1', () =>
        HttpResponse.json({ detail: 'Команда не найдена' }, { status: 404 }),
      ),
    )
    renderTeam()

    expect(await screen.findByText('Команда не найдена.')).toBeInTheDocument()
  })

  it('уводит на вход при истёкшей сессии', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 }),
      ),
    )
    renderTeam()

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer/login')
  })
})
