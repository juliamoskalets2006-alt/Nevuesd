/** Личный кабинет участника: вход, своя заявка, смена пароля и выход. */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ParticipantApplication } from '../api/participant.ts'
import App from '../App.tsx'
import { clearParticipantNotice, setParticipantNotice } from './participantNotice.ts'
import { server } from '../test/mocks/server.ts'

const PARTICIPANT = { id: 1, login: 'participant-1', full_name: 'Иван Петров' }
const APPLICATION: ParticipantApplication = {
  id: 1,
  full_name: 'Иван Петров',
  birth_date: '2004-05-12',
  age: 20,
  course: '22ПИ-1',
  telegram: 'https://t.me/ivan',
  vk: 'https://vk.com/ivan',
  organizations: 'Клуб',
  source: 'Telegram',
  motivation: 'Хочу на НЕвыезд',
  facts: 'Люблю шахматы',
  meme: 'Кот',
  visited: 'no',
  fee: 'yes',
  health: 'yes',
  health_details: 'Аллергия',
  created_at: '2026-02-03T10:30:00',
  status: 'under_review',
  last_status_changed_at: '2026-02-04T12:00:00',
  team: { id: 1, name: 'Тигры' },
  curator: { display_name: 'Анна Куратор' },
  consents: {
    consent_school: true,
    consent_responsibility: true,
    consent_refund: true,
  },
}

function renderAt(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

function authenticated() {
  server.use(http.get('/api/participant/auth/me', () => HttpResponse.json(PARTICIPANT)))
}

function applicationGet(data: ParticipantApplication = APPLICATION) {
  server.use(
    http.get('/api/participant/me/application', () => HttpResponse.json(data)),
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'participant_csrf=; Max-Age=0; path=/'
  sessionStorage.clear()
  clearParticipantNotice()
})

describe('Личный кабинет участника', () => {
  it('показывает отдельную форму входа', async () => {
    renderAt('/participant/login')

    expect(await screen.findByRole('heading', { name: 'Вход участника' })).toBeInTheDocument()
    expect(
      screen.getByText(/Личный кабинет создается автоматически после заполнения/),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Подать заявку' })).toHaveAttribute(
      'href',
      '/#apply',
    )
    expect(screen.getByLabelText('Логин')).toBeInTheDocument()
    expect(screen.getByLabelText('Пароль')).toBeInTheDocument()
  })

  it('входит и показывает логин, статус и команду', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/participant/auth/login', () => HttpResponse.json(PARTICIPANT)),
    )
    applicationGet()
    renderAt('/participant/login')

    await screen.findByRole('heading', { name: 'Вход участника' })
    await user.type(screen.getByLabelText('Логин'), 'participant-1')
    await user.type(screen.getByLabelText('Пароль'), 'participant-password')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(await screen.findByRole('heading', { name: 'Личный кабинет' })).toBeInTheDocument()
    expect(screen.getByText('participant-1')).toBeInTheDocument()
    expect(screen.getByText('На рассмотрении')).toBeInTheDocument()
    expect(screen.getByText(/Команда: Тигры/)).toBeInTheDocument()
    expect(screen.getByText(/Куратор: Анна Куратор/)).toBeInTheDocument()
  })

  it('показывает одноразовое уведомление с логином после отправки', async () => {
    authenticated()
    applicationGet()
    setParticipantNotice('participant-42')
    renderAt('/participant')

    expect(await screen.findByText(/Анкета отправлена! Ваш логин для входа:/)).toHaveTextContent(
      'participant-42',
    )
  })

  it('не повторяет уведомление после повторного открытия', async () => {
    authenticated()
    applicationGet()
    setParticipantNotice('participant-42')
    const first = renderAt('/participant')

    expect(await screen.findByText(/Анкета отправлена! Ваш логин для входа:/)).toBeInTheDocument()
    first.unmount()
    renderAt('/participant')

    expect(await screen.findByRole('heading', { name: 'Личный кабинет' })).toBeInTheDocument()
    expect(screen.queryByText(/Анкета отправлена! Ваш логин/)).not.toBeInTheDocument()
  })

  it('восстанавливает сессию после перезагрузки', async () => {
    authenticated()
    applicationGet()
    renderAt('/participant')

    expect(await screen.findByRole('heading', { name: 'Личный кабинет' })).toBeInTheDocument()
    expect(screen.getByText('participant-1')).toBeInTheDocument()
  })

  it('показывает свою анкету, здоровье, интересы и согласия', async () => {
    const user = userEvent.setup()
    authenticated()
    applicationGet()
    renderAt('/participant')

    await screen.findByRole('heading', { name: 'Личный кабинет' })
    await user.click(await screen.findByRole('button', { name: 'Моя анкета' }))

    expect(await screen.findByRole('heading', { name: 'Иван Петров' })).toBeInTheDocument()
    expect(screen.getByText('Люблю шахматы')).toBeInTheDocument()
    expect(screen.getByText('Аллергия')).toBeInTheDocument()
    expect(screen.getAllByText(/Да/).length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('На рассмотрении')).toBeInTheDocument()
  })

  it('меняет пароль с CSRF', async () => {
    const user = userEvent.setup()
    authenticated()
    applicationGet()
    document.cookie = 'participant_csrf=test-participant-csrf; path=/'
    let header: string | null = null
    server.use(
      http.post('/api/participant/auth/change-password', ({ request }) => {
        header = request.headers.get('x-csrf-token')
        return HttpResponse.json({ status: 'ok' })
      }),
    )
    renderAt('/participant')

    await screen.findByRole('heading', { name: 'Личный кабинет' })
    await user.click(await screen.findByRole('button', { name: 'Изменить пароль' }))
    await user.type(screen.getByLabelText('Текущий пароль'), 'old-password')
    await user.type(screen.getByLabelText('Новый пароль'), 'new-password-123')
    await user.type(screen.getByLabelText('Повторите новый пароль'), 'new-password-123')
    await user.click(screen.getByRole('button', { name: 'Изменить пароль' }))

    expect(await screen.findByText('Пароль изменён.')).toBeInTheDocument()
    expect(header).toBe('test-participant-csrf')
  })

  it('выходит с CSRF', async () => {
    const user = userEvent.setup()
    authenticated()
    applicationGet()
    document.cookie = 'participant_csrf=test-participant-csrf; path=/'
    server.use(
      http.post('/api/participant/auth/logout', ({ request }) => {
        if (request.headers.get('x-csrf-token') !== 'test-participant-csrf') {
          return HttpResponse.json({ detail: 'Неверный CSRF-токен' }, { status: 403 })
        }
        return HttpResponse.json({ status: 'ok' })
      }),
    )
    renderAt('/participant')

    await screen.findByRole('heading', { name: 'Личный кабинет' })
    await user.click(screen.getByRole('button', { name: 'Выйти' }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/participant/login')
    })
    expect(await screen.findByRole('heading', { name: 'Вход участника' })).toBeInTheDocument()
  })

  it('переводит на вход без сессии', async () => {
    renderAt('/participant')

    expect(await screen.findByRole('heading', { name: 'Вход участника' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/participant/login')
  })
})
