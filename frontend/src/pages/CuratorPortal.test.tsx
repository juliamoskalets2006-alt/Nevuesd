/**
 * Отдельный кабинет куратора: вход, сессия, назначенная команда и состав.
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { CuratorTeamDetail } from '../api/curator.ts'
import App from '../App.tsx'
import { server } from '../test/mocks/server.ts'

const CURATOR = { id: 1, login: 'curator', display_name: 'Анна Куратор' }
const TEAM: CuratorTeamDetail = {
  id: 1,
  name: 'Тигры',
  created_at: '2026-02-01T10:00:00',
  member_count: 1,
  members: [
    {
      id: 10,
      full_name: 'Иван Петров',
      course: '22ПИ-1',
      age: 20,
      telegram: 'https://t.me/ivan',
      vk: 'https://vk.com/ivan',
      facts: 'Люблю шахматы и Python',
    },
  ],
}

function renderAt(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

function authenticated() {
  server.use(http.get('/api/curator/auth/me', () => HttpResponse.json(CURATOR)))
}

function teamsGet(team: CuratorTeamDetail | null) {
  server.use(
    http.get('/api/curator/teams', () =>
      HttpResponse.json({ items: team ? [{ ...team, members: undefined }] : [] }),
    ),
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'curator_csrf=; Max-Age=0; path=/'
  sessionStorage.clear()
})

describe('Кабинет куратора', () => {
  it('показывает отдельную форму входа', async () => {
    renderAt('/curator/login')

    expect(await screen.findByRole('heading', { name: 'Вход куратора' })).toBeInTheDocument()
    expect(screen.getByLabelText('Логин')).toBeInTheDocument()
    expect(screen.getByLabelText('Пароль')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })

  it('успешно входит в кабинет куратора', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/curator/auth/login', () => HttpResponse.json(CURATOR)),
    )
    teamsGet(null)
    renderAt('/curator/login')

    await screen.findByRole('heading', { name: 'Вход куратора' })
    await user.type(screen.getByLabelText('Логин'), 'curator')
    await user.type(screen.getByLabelText('Пароль'), 'curator-password')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(await screen.findByRole('heading', { name: 'Кабинет куратора' })).toBeInTheDocument()
    expect(screen.getByText('Анна Куратор')).toBeInTheDocument()
    expect(screen.getByText('Вам пока не назначена команда.')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/curator')
  })

  it('показывает ошибку неверных данных', async () => {
    const user = userEvent.setup()
    renderAt('/curator/login')

    await screen.findByRole('heading', { name: 'Вход куратора' })
    await user.type(screen.getByLabelText('Логин'), 'curator')
    await user.type(screen.getByLabelText('Пароль'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный логин или пароль')
  })

  it('восстанавливает сессию после перезагрузки', async () => {
    authenticated()
    teamsGet(null)
    renderAt('/curator')

    expect(await screen.findByRole('heading', { name: 'Кабинет куратора' })).toBeInTheDocument()
    expect(screen.getByText('Анна Куратор')).toBeInTheDocument()
  })

  it('выходит с CSRF и закрывает доступ', async () => {
    const user = userEvent.setup()
    authenticated()
    teamsGet(null)
    document.cookie = 'curator_csrf=test-curator-csrf; path=/'
    server.use(
      http.post('/api/curator/auth/logout', ({ request }) => {
        if (request.headers.get('x-csrf-token') !== 'test-curator-csrf') {
          return HttpResponse.json({ detail: 'Неверный CSRF-токен' }, { status: 403 })
        }
        return HttpResponse.json({ status: 'ok' })
      }),
    )
    renderAt('/curator')

    await screen.findByRole('heading', { name: 'Кабинет куратора' })
    await user.click(screen.getByRole('button', { name: 'Выйти' }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/curator/login')
    })
    expect(await screen.findByRole('heading', { name: 'Вход куратора' })).toBeInTheDocument()
  })

  it('показывает назначенную команду и её состав без чувствительных полей', async () => {
    const user = userEvent.setup()
    authenticated()
    teamsGet(TEAM)
    server.use(http.get('/api/curator/teams/1', () => HttpResponse.json(TEAM)))
    renderAt('/curator')

    expect(await screen.findByRole('heading', { name: 'Тигры' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Открыть состав' }))

    expect(await screen.findByText('Иван Петров')).toBeInTheDocument()
    expect(screen.getByText(/22ПИ-1/)).toBeInTheDocument()
    expect(screen.getByText(/20 лет/)).toBeInTheDocument()
    expect(screen.getByText('Люблю шахматы и Python')).toBeInTheDocument()
    const telegram = screen.getByRole('link', { name: 'Написать в Telegram' })
    expect(telegram).toHaveAttribute('href', 'https://t.me/ivan')
    expect(telegram).toHaveAttribute('target', '_blank')
    expect(telegram).toHaveAttribute('rel', 'noopener noreferrer')
    const vk = screen.getByRole('link', { name: 'Открыть ВКонтакте' })
    expect(vk).toHaveAttribute('href', 'https://vk.com/ivan')
    expect(vk).toHaveAttribute('target', '_blank')
    expect(vk).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.queryByText(/Аллергия/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Мотивация/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← В кабинет куратора' })).toHaveAttribute(
      'href',
      '/curator',
    )
  })

  it('показывает «Не указано» без VK и интересов', async () => {
    const user = userEvent.setup()
    authenticated()
    const team = {
      ...TEAM,
      members: [{ ...TEAM.members[0], vk: null, facts: '' }],
    }
    teamsGet(team)
    server.use(http.get('/api/curator/teams/1', () => HttpResponse.json(team)))
    renderAt('/curator')

    await screen.findByRole('heading', { name: 'Тигры' })
    await user.click(screen.getByRole('button', { name: 'Открыть состав' }))

    expect(await screen.findByText('Иван Петров')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Открыть ВКонтакте' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Не указано').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('link', { name: 'Написать в Telegram' })).toBeInTheDocument()
  })

  it('не делает кликабельными небезопасные URL', async () => {
    const user = userEvent.setup()
    authenticated()
    const team = {
      ...TEAM,
      members: [
        {
          ...TEAM.members[0],
          telegram: 'javascript:alert(1)',
          vk: 'javascript:alert(2)',
        },
      ],
    }
    teamsGet(team)
    server.use(http.get('/api/curator/teams/1', () => HttpResponse.json(team)))
    renderAt('/curator')

    await screen.findByRole('heading', { name: 'Тигры' })
    await user.click(screen.getByRole('button', { name: 'Открыть состав' }))

    expect(await screen.findByText('javascript:alert(1)')).toBeInTheDocument()
    expect(screen.getByText('javascript:alert(2)')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Написать в Telegram' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Открыть ВКонтакте' })).not.toBeInTheDocument()
  })

  it('не показывает чужую команду по прямому URL', async () => {
    authenticated()
    renderAt('/curator/teams/2')

    expect(await screen.findByText('Команда не найдена.')).toBeInTheDocument()
  })

  it('переводит на вход без действующей сессии', async () => {
    renderAt('/curator')

    expect(await screen.findByRole('heading', { name: 'Вход куратора' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/curator/login')
  })
})
