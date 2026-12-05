/**
 * Раздел «Кураторы» организатора: создание, активация, назначение на команды.
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import type { CuratorAccount } from '../api/curators.ts'
import type { TeamSummary } from '../api/teams.ts'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'

const ORGANIZER = { id: 7, login: 'organizer' }
const CURATOR: CuratorAccount = {
  id: 1,
  login: 'curator',
  display_name: 'Анна Куратор',
  is_active: true,
  created_at: '2026-02-01T10:00:00',
  team: null,
}
const TEAM: TeamSummary = {
  id: 1,
  name: 'Тигры',
  created_at: '2026-02-01T10:00:00',
  member_count: 0,
  curator: null,
}

function renderCurators() {
  window.history.replaceState(null, '', '/organizer/curators')
  return render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  )
}

function authenticated() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
}

function curatorsGet(items: CuratorAccount[]) {
  server.use(http.get('/api/organizer/curators', () => HttpResponse.json({ items })))
}

function teamsGet(items: TeamSummary[]) {
  server.use(http.get('/api/organizer/teams', () => HttpResponse.json({ items })))
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'organizer_csrf=; Max-Age=0; path=/'
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('Кураторы организатора', () => {
  it('показывает пустые состояния без выдуманных кураторов', async () => {
    authenticated()
    curatorsGet([])
    teamsGet([])
    renderCurators()

    expect(await screen.findByRole('heading', { name: 'Кураторы' })).toBeInTheDocument()
    expect(await screen.findByText('Кураторов пока нет.')).toBeInTheDocument()
    expect(screen.getByText('Сначала создайте команду в разделе «Команды».')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Кураторы' })).toHaveAttribute(
      'href',
      '/organizer/curators',
    )
  })

  it('создаёт куратора с введёнными данными', async () => {
    const user = userEvent.setup()
    let curators: CuratorAccount[] = []
    authenticated()
    server.use(
      http.get('/api/organizer/curators', () => HttpResponse.json({ items: curators })),
      http.post('/api/organizer/curators', async ({ request }) => {
        const body = (await request.json()) as {
          login: string
          display_name: string
        }
        const created = {
          ...CURATOR,
          login: body.login,
          display_name: body.display_name,
        }
        curators = [created]
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    teamsGet([])
    renderCurators()

    await screen.findByRole('heading', { name: 'Кураторы' })
    await user.click(screen.getByRole('button', { name: 'Добавить куратора' }))
    await user.type(screen.getByLabelText('Отображаемое имя'), 'Анна Куратор')
    await user.type(screen.getByLabelText('Логин'), 'curator')
    await user.type(screen.getByLabelText('Пароль'), 'strong-password')
    await user.type(screen.getByLabelText('Повторите пароль'), 'strong-password')
    await user.click(screen.getByRole('button', { name: 'Создать куратора' }))

    expect(await screen.findByText('Анна Куратор')).toBeInTheDocument()
    expect(screen.getByText(/curator/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Пароль')).not.toBeInTheDocument()
  })

  it('сохраняет введённые данные при дубликате логина', async () => {
    const user = userEvent.setup()
    authenticated()
    curatorsGet([])
    teamsGet([])
    server.use(
      http.post('/api/organizer/curators', () =>
        HttpResponse.json({ detail: 'Куратор с таким логином уже существует' }, { status: 409 }),
      ),
    )
    renderCurators()

    await screen.findByRole('heading', { name: 'Кураторы' })
    await user.click(screen.getByRole('button', { name: 'Добавить куратора' }))
    await user.type(screen.getByLabelText('Отображаемое имя'), 'Анна')
    await user.type(screen.getByLabelText('Логин'), 'curator')
    await user.type(screen.getByLabelText('Пароль'), 'strong-password')
    await user.type(screen.getByLabelText('Повторите пароль'), 'strong-password')
    await user.click(screen.getByRole('button', { name: 'Создать куратора' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('уже существует')
    expect(screen.getByLabelText('Логин')).toHaveValue('curator')
    expect(screen.getByLabelText('Отображаемое имя')).toHaveValue('Анна')
  })

  it('показывает активность и назначенную команду', async () => {
    authenticated()
    curatorsGet([{ ...CURATOR, team: { id: 1, name: 'Тигры' } }])
    teamsGet([{ ...TEAM, curator: { id: 1, login: 'curator', display_name: 'Анна Куратор' } }])
    renderCurators()

    expect(await screen.findByText('Анна Куратор')).toBeInTheDocument()
    expect(screen.getByText('Активен')).toBeInTheDocument()
    expect(screen.getByText(/команда «Тигры»/)).toBeInTheDocument()
    expect(screen.getByText(/Куратор: Анна Куратор/)).toBeInTheDocument()
  })

  it('деактивирует куратора', async () => {
    const user = userEvent.setup()
    let curators = [{ ...CURATOR }]
    authenticated()
    server.use(
      http.get('/api/organizer/curators', () => HttpResponse.json({ items: curators })),
      http.patch('/api/organizer/curators/1/active', async ({ request }) => {
        const body = (await request.json()) as { is_active: boolean }
        curators = curators.map((curator) => ({ ...curator, is_active: body.is_active }))
        return HttpResponse.json(curators[0])
      }),
    )
    teamsGet([])
    renderCurators()

    await screen.findByText('Анна Куратор')
    await user.click(screen.getByRole('button', { name: 'Деактивировать' }))

    expect(await screen.findByText('Деактивирован')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Активировать' })).toBeInTheDocument()
  })

  it('назначает свободного куратора на команду и снимает назначение', async () => {
    const user = userEvent.setup()
    let curators = [{ ...CURATOR }]
    let teams = [{ ...TEAM }]
    authenticated()
    server.use(
      http.get('/api/organizer/curators', () => HttpResponse.json({ items: curators })),
      http.get('/api/organizer/teams', () => HttpResponse.json({ items: teams })),
      http.patch('/api/organizer/teams/1/curator', async ({ request }) => {
        const body = (await request.json()) as { curator_id: number | null }
        curators = curators.map((curator) => ({
          ...curator,
          team: body.curator_id ? { id: 1, name: 'Тигры' } : null,
        }))
        teams = teams.map((team) => ({
          ...team,
          curator: body.curator_id
            ? { id: 1, login: 'curator', display_name: 'Анна Куратор' }
            : null,
        }))
        return HttpResponse.json({
          team_id: 1,
          curator_id: body.curator_id,
          changed: true,
        })
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderCurators()

    await screen.findByText('Анна Куратор')
    await user.selectOptions(screen.getByLabelText('Куратор для Тигры'), '1')
    await user.click(screen.getByRole('button', { name: 'Назначить' }))

    expect(await screen.findByText('Куратор назначен на команду.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText(/Куратор: Анна Куратор/)).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Снять назначение' }))
    expect(await screen.findByText('Назначение куратора снято.')).toBeInTheDocument()
    expect(await screen.findByText('Куратор не назначен')).toBeInTheDocument()
  })

  it('показывает 409 при попытке назначить занятого куратора', async () => {
    const user = userEvent.setup()
    authenticated()
    curatorsGet([{ ...CURATOR }])
    teamsGet([{ ...TEAM }])
    server.use(
      http.patch('/api/organizer/teams/1/curator', () =>
        HttpResponse.json({ detail: 'Куратор уже назначен на другую команду' }, { status: 409 }),
      ),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderCurators()

    await screen.findByText('Анна Куратор')
    await user.selectOptions(screen.getByLabelText('Куратор для Тигры'), '1')
    await user.click(screen.getByRole('button', { name: 'Назначить' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('уже назначен')
  })

  it('показывает загрузку и 401', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/curators', async () => {
        await delay(50)
        return HttpResponse.json({ detail: 'Сервис недоступен' }, { status: 500 })
      }),
    )
    teamsGet([])
    renderCurators()

    expect(await screen.findByRole('heading', { name: 'Кураторы' })).toBeInTheDocument()
    expect(await screen.findByText('Загружаем кураторов…')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Сервис недоступен')
  })

  it('уводит на вход организатора при истёкшей сессии', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 }),
      ),
    )
    renderCurators()

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer/login')
  })
})
