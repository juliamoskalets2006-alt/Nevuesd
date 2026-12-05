/**
 * Раздел «Команды»: пустое состояние, ручное создание, переименование, удаление,
 * поиск кандидатов и назначение в команду.
 */

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'
import type { TeamSummary, UnassignedApplication } from '../api/teams.ts'

const ORGANIZER = { id: 7, login: 'organizer' }
const TEAM: TeamSummary = {
  id: 1,
  name: 'Тигры',
  created_at: '2026-02-01T10:00:00',
  member_count: 0,
  curator: null,
}
const UNSASSIGNED: UnassignedApplication = {
  id: 10,
  full_name: 'Иван Петров',
  course: '22ПИ-1',
  age: 20,
  created_at: '2026-02-03T10:30:00',
}

function renderTeams() {
  window.history.replaceState(null, '', '/organizer/teams')
  return render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  )
}

function authenticated() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
}

function teamsGet(items: TeamSummary[]) {
  server.use(http.get('/api/organizer/teams', () => HttpResponse.json({ items })))
}

function unassignedGet(items: UnassignedApplication[], total = items.length) {
  server.use(
    http.get('/api/organizer/teams/unassigned', () =>
      HttpResponse.json({ items, total }),
    ),
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'organizer_csrf=; Max-Age=0; path=/'
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('Команды', () => {
  it('показывает пустое состояние без выдуманных команд', async () => {
    authenticated()
    teamsGet([])
    unassignedGet([])
    renderTeams()

    expect(await screen.findByRole('heading', { name: 'Команды' })).toBeInTheDocument()
    expect(await screen.findByText('Пока нет ни одной команды.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Создать первую команду' })).toBeInTheDocument()
    expect(screen.getByLabelText('Команд: 0')).toBeInTheDocument()
    expect(screen.getByLabelText('Распределено: 0')).toBeInTheDocument()
    expect(screen.getByLabelText('Без команды: 0')).toBeInTheDocument()
  })

  it('создаёт команду с введённым названием и показывает её', async () => {
    const user = userEvent.setup()
    let teams: TeamSummary[] = []
    authenticated()
    server.use(
      http.get('/api/organizer/teams', () => HttpResponse.json({ items: teams })),
      http.post('/api/organizer/teams', async ({ request }) => {
        const body = (await request.json()) as { name: string }
        const created = { ...TEAM, name: body.name }
        teams = [created]
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    renderTeams()

    await screen.findByRole('heading', { name: 'Команды' })
    await user.click(screen.getByRole('button', { name: 'Создать команду' }))
    await user.type(screen.getByLabelText('Название команды'), 'Тигры')
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    expect(await screen.findByText('Тигры')).toBeInTheDocument()
    expect(screen.getByLabelText('Команд: 1')).toBeInTheDocument()
  })

  it('создаёт несколько команд с разными названиями', async () => {
    const user = userEvent.setup()
    let teams: TeamSummary[] = []
    authenticated()
    server.use(
      http.get('/api/organizer/teams', () => HttpResponse.json({ items: teams })),
      http.post('/api/organizer/teams', async ({ request }) => {
        const body = (await request.json()) as { name: string }
        const created = { ...TEAM, id: teams.length + 1, name: body.name }
        teams = [...teams, created]
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    renderTeams()

    await screen.findByRole('button', { name: 'Создать команду' })
    for (const name of ['Тигры', 'Львы']) {
      await user.click(screen.getByRole('button', { name: 'Создать команду' }))
      await user.type(screen.getByLabelText('Название команды'), name)
      await user.click(screen.getByRole('button', { name: 'Создать' }))
      await screen.findByText(name)
    }

    expect(screen.getByText('Тигры')).toBeInTheDocument()
    expect(screen.getByText('Львы')).toBeInTheDocument()
    expect(screen.getByLabelText('Команд: 2')).toBeInTheDocument()
  })

  it('сохраняет введённое название при ошибке дубликата', async () => {
    const user = userEvent.setup()
    authenticated()
    teamsGet([])
    server.use(
      http.post('/api/organizer/teams', () =>
        HttpResponse.json(
          { detail: 'Команда с таким названием уже существует' },
          { status: 409 },
        ),
      ),
    )
    renderTeams()

    await screen.findByRole('button', { name: 'Создать команду' })
    await user.click(screen.getByRole('button', { name: 'Создать команду' }))
    await user.type(screen.getByLabelText('Название команды'), 'Тигры')
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('уже существует')
    expect(screen.getByLabelText('Название команды')).toHaveValue('Тигры')
  })

  it('переименовывает команду', async () => {
    const user = userEvent.setup()
    let teams = [{ ...TEAM }]
    authenticated()
    server.use(
      http.get('/api/organizer/teams', () => HttpResponse.json({ items: teams })),
      http.patch('/api/organizer/teams/1', async ({ request }) => {
        const body = (await request.json()) as { name: string }
        teams = teams.map((team) => ({ ...team, name: body.name }))
        return HttpResponse.json(teams[0])
      }),
    )
    renderTeams()

    await screen.findByText('Тигры')
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))
    const input = screen.getByLabelText('Название команды')
    await user.clear(input)
    await user.type(input, 'Львы')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(await screen.findByText('Львы')).toBeInTheDocument()
  })

  it('удаляет пустую команду и не предлагает удалять непустую', async () => {
    const user = userEvent.setup()
    let teams = [{ ...TEAM }]
    authenticated()
    server.use(
      http.get('/api/organizer/teams', () => HttpResponse.json({ items: teams })),
      http.delete('/api/organizer/teams/1', () => {
        teams = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderTeams()

    await screen.findByText('Тигры')
    await user.click(screen.getByRole('button', { name: 'Удалить' }))

    expect(await screen.findByText('Пока нет ни одной команды.')).toBeInTheDocument()
  })

  it('не показывает удаление для команды с участниками', async () => {
    authenticated()
    teamsGet([{ ...TEAM, member_count: 1 }])
    renderTeams()

    await screen.findByText('Тигры')
    expect(screen.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument()
  })

  it('ищет кандидатов и назначает их в выбранную команду', async () => {
    const user = userEvent.setup()
    let teams = [{ ...TEAM }]
    let unassigned: UnassignedApplication[] = [UNSASSIGNED]
    authenticated()
    server.use(
      http.get('/api/organizer/teams', () => HttpResponse.json({ items: teams })),
      http.get('/api/organizer/teams/unassigned', ({ request }) => {
        const search = new URL(request.url).searchParams.get('search')
        const items = search
          ? unassigned.filter((item) => item.full_name.includes(search))
          : unassigned
        return HttpResponse.json({ items, total: items.length })
      }),
      http.patch('/api/organizer/applications/10/team', ({ request }) => {
        if (request.headers.get('x-csrf-token') !== 'test-csrf') {
          return HttpResponse.json({ detail: 'Неверный CSRF-токен' }, { status: 403 })
        }
        teams = teams.map((team) => ({ ...team, member_count: 1 }))
        unassigned = []
        return HttpResponse.json({ id: 10, team_id: 1, changed: true })
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderTeams()

    await screen.findByText('Иван Петров')
    await user.type(screen.getByLabelText('Поиск по ФИО'), 'Иван')
    await waitFor(() => {
      expect(screen.getByText('Иван Петров')).toBeInTheDocument()
    })
    await user.selectOptions(screen.getByLabelText('Команда для Иван Петров'), '1')
    await user.click(screen.getByRole('button', { name: 'Назначить' }))

    expect(await screen.findByText('Участник назначен в команду.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('Ничего не найдено.')).toBeInTheDocument()
    })
    expect(screen.getByLabelText('Распределено: 1')).toBeInTheDocument()
  })

  it('показывает загрузку и ошибку API', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/teams', async () => {
        await delay(50)
        return HttpResponse.json({ detail: 'Сервис недоступен' }, { status: 500 })
      }),
    )
    renderTeams()

    expect(await screen.findByText('Загружаем команды…')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Сервис недоступен')
  })

  it('уводит на вход при истёкшей сессии', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 }),
      ),
    )
    renderTeams()

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer/login')
  })

  it('ссылка открывает состав команды', async () => {
    authenticated()
    teamsGet([TEAM])
    renderTeams()

    const link = await screen.findByRole('link', { name: 'Тигры' })
    expect(link).toHaveAttribute('href', '/organizer/teams/1')
    expect(screen.getByRole('navigation', { name: 'Разделы кабинета' })).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Разделы кабинета' })).getByRole('link', { name: 'Команды' })).toHaveAttribute(
      'href',
      '/organizer/teams',
    )
  })
})
