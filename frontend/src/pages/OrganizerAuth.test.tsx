/**
 * Вход организатора: форма, восстановление сессии, ошибки и выход.
 *
 * Тесты проверяют пользовательский сценарий целиком: /api/auth/me при загрузке,
 * успешный и неуспешный вход, сохранение авторизации после перемонтирования,
 * CSRF-заголовок при выходе и отсутствие токенов в localStorage/sessionStorage.
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'

const ORGANIZER = { id: 7, login: 'organizer' }

function renderAt(path: string) {
  window.history.replaceState(null, '', path)
  return render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  )
}

function anonymous() {
  server.use(
    http.get('/api/auth/me', () =>
      HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 }),
    ),
  )
}

function authenticated() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'organizer_csrf=; Max-Age=0; path=/'
  localStorage.clear()
  sessionStorage.clear()
})

describe('Вход организатора', () => {
  it('показывает форму входа', async () => {
    anonymous()
    renderAt('/organizer/login')

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(screen.getByLabelText('Логин')).toBeInTheDocument()
    expect(screen.getByLabelText('Пароль')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })

  it('успешно входит и показывает кабинет без токенов в storage', async () => {
    const user = userEvent.setup()
    anonymous()
    server.use(http.post('/api/auth/login', () => HttpResponse.json(ORGANIZER)))
    renderAt('/organizer/login')

    await screen.findByRole('heading', { name: 'Вход' })
    await user.type(screen.getByLabelText('Логин'), 'organizer')
    await user.type(screen.getByLabelText('Пароль'), 'strong-test-password')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByRole('heading', { name: 'Кабинет организатора' }),
    ).toBeInTheDocument()
    expect(screen.getByText('organizer')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer')
    expect(localStorage.length).toBe(0)
    const stored = JSON.stringify({ ...sessionStorage }).toLowerCase()
    expect(stored).not.toContain('password')
    expect(stored).not.toContain('token')
    expect(stored).not.toContain('csrf')
    expect(stored).not.toContain('organizer_session')
  })

  it('показывает ошибку при неверных данных', async () => {
    const user = userEvent.setup()
    anonymous()
    renderAt('/organizer/login')

    await screen.findByRole('heading', { name: 'Вход' })
    await user.type(screen.getByLabelText('Логин'), 'organizer')
    await user.type(screen.getByLabelText('Пароль'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Неверный логин или пароль')
    expect(screen.getByRole('heading', { name: 'Вход' })).toBeInTheDocument()
  })

  it('восстанавливает авторизацию после перезагрузки', async () => {
    authenticated()
    renderAt('/organizer')

    expect(
      await screen.findByRole('heading', { name: 'Кабинет организатора' }),
    ).toBeInTheDocument()
    expect(screen.getByText('organizer')).toBeInTheDocument()
  })

  it('выходит с CSRF-заголовком и закрывает доступ', async () => {
    const user = userEvent.setup()
    authenticated()
    document.cookie = 'organizer_csrf=test-csrf-token; path=/'
    server.use(
      http.post('/api/auth/logout', ({ request }) => {
        if (request.headers.get('x-csrf-token') !== 'test-csrf-token') {
          return HttpResponse.json({ detail: 'Неверный CSRF-токен' }, { status: 403 })
        }
        return HttpResponse.json({ status: 'ok' })
      }),
    )
    renderAt('/organizer')

    await screen.findByRole('heading', { name: 'Кабинет организатора' })
    await user.click(screen.getByRole('button', { name: 'Выйти' }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/organizer/login')
    })
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('переводит на вход, если сессия истекла', async () => {
    anonymous()
    renderAt('/organizer')

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer/login')
  })
})
