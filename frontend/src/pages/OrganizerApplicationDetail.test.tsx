/**
 * Полная заявка организатора: анкета, согласия, история и смена статуса.
 *
 * Тесты проверяют, что страница показывает все разделы, предлагает только переходы
 * из backend-матрицы, отправляет CSRF-заголовок и обновляет историю после PATCH.
 */

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import type { ApplicationDetail } from '../api/organizer.ts'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'

const ORGANIZER = { id: 7, login: 'organizer' }

function baseDetail(overrides: Partial<ApplicationDetail> = {}): ApplicationDetail {
  return {
    id: 1,
    full_name: 'Иван Петров',
    birth_date: '2004-05-12',
    age: 20,
    course: '22ПИ-1',
    telegram: 'https://t.me/ivan',
    vk: 'https://vk.com/ivan',
    organizations: 'Клуб программистов',
    source: 'Telegram',
    motivation: 'Хочу на НЕвыезд',
    facts: 'Умею играть на гитаре',
    meme: 'Кот в наушниках',
    visited: 'no',
    fee: 'yes',
    health: 'yes',
    health_details: 'Аллергия на цитрусовые',
    created_at: '2026-02-03T10:30:00',
    status: 'new',
    consents: {
      consent_school: true,
      consent_responsibility: true,
      consent_refund: true,
    },
    history: [],
    allowed_transitions: ['under_review', 'rejected'],
    ...overrides,
  }
}

function renderDetail() {
  window.history.replaceState(null, '', '/organizer/applications/1')
  return render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  )
}

function authenticated() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
}

function detailHandler(detail: ApplicationDetail) {
  server.use(
    http.get('/api/organizer/applications/1', () => HttpResponse.json(detail)),
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.cookie = 'organizer_csrf=; Max-Age=0; path=/'
  sessionStorage.clear()
})

describe('Полная заявка', () => {
  it('показывает все разделы, согласия и историю', async () => {
    authenticated()
    detailHandler(
      baseDetail({
        history: [
          {
            previous_status: 'new',
            new_status: 'under_review',
            organizer_login: 'organizer',
            changed_at: '2026-02-04T12:00:00',
          },
        ],
        status: 'under_review',
        allowed_transitions: ['approved', 'rejected'],
      }),
    )
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Иван Петров' })).toBeInTheDocument()
    expect(screen.getByText('12.05.2004')).toBeInTheDocument()
    expect(screen.getByText('22ПИ-1')).toBeInTheDocument()
    expect(screen.getByText('03.02.2026')).toBeInTheDocument()

    const telegram = screen.getByRole('link', { name: 'https://t.me/ivan' })
    expect(telegram).toHaveAttribute('href', 'https://t.me/ivan')
    expect(telegram).toHaveAttribute('target', '_blank')
    expect(telegram).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: 'https://vk.com/ivan' })).toHaveAttribute(
      'href',
      'https://vk.com/ivan',
    )

    expect(screen.getByText('Клуб программистов')).toBeInTheDocument()
    expect(screen.getByText('Хочу на НЕвыезд')).toBeInTheDocument()
    expect(screen.getByText('Умею играть на гитаре')).toBeInTheDocument()
    expect(screen.getByText('Кот в наушниках')).toBeInTheDocument()

    const health = screen.getByRole('heading', { name: 'Здоровье' }).closest('section')
    expect(health).toHaveTextContent('Аллергия на цитрусовые')

    const consents = screen.getByRole('heading', { name: 'Согласия' }).closest('section')
    expect(within(consents!).getAllByText(/Да/).length).toBeGreaterThanOrEqual(3)

    const history = screen
      .getByRole('heading', { name: 'История статусов' })
      .closest('section')
    expect(within(history!).getByText('organizer')).toBeInTheDocument()
    expect(within(history!).getByText('Новая')).toBeInTheDocument()
    expect(within(history!).getByText('На рассмотрении')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← К списку заявок' })).toHaveAttribute(
      'href',
      '/organizer',
    )
  })

  it('предлагает только допустимые переходы', async () => {
    authenticated()
    detailHandler(baseDetail())
    renderDetail()

    const select = await screen.findByLabelText('Новый статус')
    const options = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options).toEqual(['Выберите статус', 'На рассмотрении', 'Отклонена'])
    expect(within(select).queryByRole('option', { name: 'Одобрена' })).not.toBeInTheDocument()
  })

  it('меняет статус с CSRF и обновляет историю', async () => {
    const user = userEvent.setup()
    authenticated()
    let current = baseDetail()
    server.use(
      http.get('/api/organizer/applications/1', () => HttpResponse.json(current)),
      http.patch('/api/organizer/applications/1/status', ({ request }) => {
        if (request.headers.get('x-csrf-token') !== 'test-csrf') {
          return HttpResponse.json({ detail: 'Неверный CSRF-токен' }, { status: 403 })
        }
        current = baseDetail({
          status: 'under_review',
          allowed_transitions: ['approved', 'rejected'],
          history: [
            {
              previous_status: 'new',
              new_status: 'under_review',
              organizer_login: 'organizer',
              changed_at: '2026-02-04T12:00:00',
            },
          ],
        })
        return HttpResponse.json({ id: 1, status: 'under_review', changed: true })
      }),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderDetail()

    await screen.findByLabelText('Новый статус')
    await user.selectOptions(screen.getByLabelText('Новый статус'), 'under_review')
    await user.click(screen.getByRole('button', { name: 'Изменить статус' }))

    expect(await screen.findByText('Статус обновлён.')).toBeInTheDocument()
    await waitFor(() => {
      const history = screen
        .getByRole('heading', { name: 'История статусов' })
        .closest('section')
      expect(within(history!).getByText('На рассмотрении')).toBeInTheDocument()
    })
  })

  it('показывает 409 при устаревшем переходе', async () => {
    const user = userEvent.setup()
    authenticated()
    detailHandler(baseDetail())
    server.use(
      http.patch('/api/organizer/applications/1/status', () =>
        HttpResponse.json({ detail: 'Недопустимый переход статуса' }, { status: 409 }),
      ),
    )
    document.cookie = 'organizer_csrf=test-csrf; path=/'
    renderDetail()

    await screen.findByLabelText('Новый статус')
    await user.selectOptions(screen.getByLabelText('Новый статус'), 'under_review')
    await user.click(screen.getByRole('button', { name: 'Изменить статус' }))

    expect(
      await screen.findByText('Этот переход статуса больше недоступен. Обновите страницу.'),
    ).toBeInTheDocument()
  })

  it('показывает отсутствие согласий', async () => {
    authenticated()
    detailHandler(baseDetail({ consents: null }))
    renderDetail()

    expect(await screen.findByText('Данные согласий отсутствуют.')).toBeInTheDocument()
  })

  it('показывает 404 для отсутствующей заявки', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/applications/1', () =>
        HttpResponse.json({ detail: 'Заявка не найдена' }, { status: 404 }),
      ),
    )
    renderDetail()

    expect(await screen.findByText('Заявка не найдена.')).toBeInTheDocument()
  })

  it('показывает загрузку', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/applications/1', async () => {
        await delay(50)
        return HttpResponse.json(baseDetail())
      }),
    )
    renderDetail()

    expect(await screen.findByText('Загружаем заявку…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Иван Петров' })).toBeInTheDocument()
  })

  it('показывает ошибку сети и повтор', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/applications/1', () =>
        HttpResponse.json({ detail: 'Сервис недоступен' }, { status: 500 }),
      ),
    )
    renderDetail()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Сервис недоступен')
    expect(within(alert).getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
  })

  it('уводит на вход при истёкшей сессии', async () => {
    server.use(
      http.get('/api/auth/me', () => HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 })),
    )
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer/login')
  })

  it('не делает ссылку из javascript-URL', async () => {
    authenticated()
    detailHandler(baseDetail({ telegram: 'javascript:alert(1)' }))
    renderDetail()

    expect(await screen.findByText('javascript:alert(1)')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'javascript:alert(1)' })).not.toBeInTheDocument()
  })
})
