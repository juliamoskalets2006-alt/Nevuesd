/**
 * Кабинет организатора: статистика, список заявок, поиск, фильтр и пагинация.
 *
 * Тесты проверяют, что данные приходят с backend, фильтры уходят в query-параметрах,
 * а состояния загрузки, ошибки, пустого списка и отсутствия результатов различаются.
 */

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import App from '../App.tsx'
import AuthProvider from '../auth/AuthProvider.tsx'
import { server } from '../test/mocks/server.ts'
import type { ApplicationStats, OrganizerApplication } from '../api/organizer.ts'

const ORGANIZER = { id: 7, login: 'organizer' }
const STATUSES = { all: 2, under_review: 1, approved: 1, rejected: 0 }

const ITEMS: OrganizerApplication[] = [
  {
    id: 1,
    full_name: 'Иван Петров',
    course: '22ПИ-1',
    age: 20,
    created_at: '2026-02-03T10:30:00',
    status: 'under_review',
  },
  {
    id: 2,
    full_name: 'Пётр Сидоров',
    course: '22ПИ-2',
    age: 21,
    created_at: '2026-02-02T09:00:00',
    status: 'approved',
  },
]

function renderDashboard() {
  window.history.replaceState(null, '', '/organizer')
  return render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  )
}

function authenticated() {
  server.use(http.get('/api/auth/me', () => HttpResponse.json(ORGANIZER)))
}

function applications(
  items: OrganizerApplication[] = ITEMS,
  total = items.length,
  stats: ApplicationStats = STATUSES,
) {
  server.use(
    http.get('/api/organizer/applications', () =>
      HttpResponse.json({ items, total, stats }),
    ),
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  sessionStorage.clear()
})

describe('Кабинет организатора', () => {
  it('показывает логин, статистику, список и кнопки навигации', async () => {
    authenticated()
    applications()
    renderDashboard()

    expect(
      await screen.findByRole('heading', { name: 'Кабинет организатора' }),
    ).toBeInTheDocument()
    expect(screen.getByText('organizer')).toBeInTheDocument()
    await screen.findByText('Иван Петров')

    const summary = screen.getByRole('region', { name: 'Сводка по заявкам' })
    expect(within(summary).getByText('Всего').closest('article')).toHaveTextContent('2')
    expect(
      within(summary).getByText('На рассмотрении').closest('article'),
    ).toHaveTextContent('1')
    expect(within(summary).getByText('Одобрены').closest('article')).toHaveTextContent('1')

    expect(await screen.findByText('Иван Петров')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Иван Петров' })).toHaveAttribute(
      'href',
      '/organizer/applications/1',
    )
    expect(screen.getByText('Пётр Сидоров')).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByText('На рассмотрении')).toBeInTheDocument()
    expect(within(table).getByText('Одобрена')).toBeInTheDocument()
    expect(screen.getByText('03.02.2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument()
  })

  it('ищет по ФИО через backend и сбрасывает страницу', async () => {
    const user = userEvent.setup()
    let lastSearch: string | null = null
    let lastOffset: string | null = null
    authenticated()
    server.use(
      http.get('/api/organizer/applications', ({ request }) => {
        const url = new URL(request.url)
        lastSearch = url.searchParams.get('search')
        lastOffset = url.searchParams.get('offset')
        const filtered = lastSearch === 'Пётр' ? [ITEMS[1]] : ITEMS
        return HttpResponse.json({ items: filtered, total: filtered.length, stats: STATUSES })
      }),
    )
    renderDashboard()

    await screen.findByText('Иван Петров')
    await user.type(screen.getByLabelText('Поиск по ФИО'), 'Пётр')

    await waitFor(() => {
      expect(lastSearch).toBe('Пётр')
    })
    await waitFor(() => {
      expect(screen.queryByText('Иван Петров')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Пётр Сидоров')).toBeInTheDocument()
    expect(lastOffset).toBe('0')
  })

  it('фильтрует по статусу через backend', async () => {
    const user = userEvent.setup()
    let lastStatus: string | null = null
    let lastOffset: string | null = null
    authenticated()
    server.use(
      http.get('/api/organizer/applications', ({ request }) => {
        const url = new URL(request.url)
        lastStatus = url.searchParams.get('status')
        lastOffset = url.searchParams.get('offset')
        const filtered = lastStatus === 'approved' ? [ITEMS[1]] : ITEMS
        return HttpResponse.json({ items: filtered, total: filtered.length, stats: STATUSES })
      }),
    )
    renderDashboard()

    await screen.findByText('Иван Петров')
    await user.selectOptions(screen.getByLabelText('Статус'), 'approved')

    await waitFor(() => {
      expect(lastStatus).toBe('approved')
    })
    await waitFor(() => {
      expect(screen.queryByText('Иван Петров')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Пётр Сидоров')).toBeInTheDocument()
    expect(lastOffset).toBe('0')
  })

  it('листает страницы и передаёт offset', async () => {
    const user = userEvent.setup()
    let lastOffset: string | null = null
    authenticated()
    server.use(
      http.get('/api/organizer/applications', ({ request }) => {
        const url = new URL(request.url)
        lastOffset = url.searchParams.get('offset')
        const offset = Number(lastOffset)
        return HttpResponse.json({
          items: [
            {
              id: offset + 1,
              full_name: `Заявка ${offset + 1}`,
              course: '22ПИ-1',
              age: 20,
              created_at: '2026-02-03T10:30:00',
              status: 'under_review',
            },
          ],
          total: 25,
          stats: { all: 25, under_review: 25, approved: 0, rejected: 0 },
        })
      }),
    )
    renderDashboard()

    expect(await screen.findByText('Заявка 1')).toBeInTheDocument()
    expect(screen.getByText(/Страница 1 из 3/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Вперёд' }))

    expect(await screen.findByText('Заявка 11')).toBeInTheDocument()
    expect(screen.getByText(/Страница 2 из 3/)).toBeInTheDocument()
    expect(lastOffset).toBe('10')
  })

  it('показывает загрузку', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/applications', async () => {
        await delay(80)
        return HttpResponse.json({ items: ITEMS, total: ITEMS.length, stats: STATUSES })
      }),
    )
    renderDashboard()

    await screen.findByRole('heading', { name: 'Кабинет организатора' })
    expect(screen.getByText('Загружаем заявки…')).toBeInTheDocument()
    expect(await screen.findByText('Иван Петров')).toBeInTheDocument()
  })

  it('показывает ошибку API и кнопку повтора', async () => {
    authenticated()
    server.use(
      http.get('/api/organizer/applications', () =>
        HttpResponse.json(
          { detail: 'Не удалось загрузить заявки. Попробуйте ещё раз.' },
          { status: 500 },
        ),
      ),
    )
    renderDashboard()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Не удалось загрузить заявки')
    expect(within(alert).getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
  })

  it('различает пустой список и отсутствие результатов', async () => {
    const user = userEvent.setup()
    authenticated()
    let search: string | null = null
    server.use(
      http.get('/api/organizer/applications', ({ request }) => {
        search = new URL(request.url).searchParams.get('search')
        return HttpResponse.json({
          items: [],
          total: 0,
          stats: { all: 0, under_review: 0, approved: 0, rejected: 0 },
        })
      }),
    )
    renderDashboard()

    expect(await screen.findByText('Заявок пока нет')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Поиск по ФИО'), 'нет такого')
    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument()
    expect(search).toBe('нет такого')
  })

  it('уводит на вход, если сессия истекла во время загрузки', async () => {
    let meCalls = 0
    server.use(
      http.get('/api/auth/me', () => {
        meCalls += 1
        if (meCalls === 1) return HttpResponse.json(ORGANIZER)
        return HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 })
      }),
      http.get('/api/organizer/applications', () =>
        HttpResponse.json({ detail: 'Требуется авторизация' }, { status: 401 }),
      ),
    )
    renderDashboard()

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/organizer/login')
  })
})
