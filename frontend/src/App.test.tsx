/**
 * Главная страница: что видит участник до входа в систему.
 *
 * Тесты держат содержание лендинга по макету: название, призывы к действию,
 * шаги пути участника и форму заявки с подтверждением после отправки.
 * Переписали страницу — обнови и эти проверки вместе с ней.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import App from './App.tsx'
import { server } from './test/mocks/server.ts'

describe('Главная страница', () => {
  afterEach(() => {
    window.history.replaceState(null, '', window.location.pathname)
  })

  it('показывает название продукта', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeInTheDocument()
  })

  it('предлагает подать заявку', async () => {
    render(<App />)

    expect(await screen.findByRole('link', { name: 'Подать заявку' })).toHaveAttribute(
      'href',
      '#apply',
    )
  })

  it('скрывает подачу заявки для авторизованного участника', async () => {
    let checked = false
    server.use(
      http.get('/api/participant/auth/me', () => {
        checked = true
        return HttpResponse.json({ id: 1, login: 'participant-1', full_name: 'Иван' })
      }),
    )
    render(<App />)

    await waitFor(() => expect(checked).toBe(true))
    expect(screen.queryByRole('link', { name: 'Подать заявку' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Начать анкету' })).not.toBeInTheDocument()
  })

  it('ведёт к секции фото', () => {
    render(<App />)

    expect(screen.getByRole('link', { name: 'Фото' })).toHaveAttribute('href', '#gallery')
    expect(screen.getByRole('heading', { level: 2, name: /Моменты/ })).toBeInTheDocument()
  })

  it('показывает апрельские даты и обновлённые шаги пути', () => {
    render(<App />)

    expect(screen.getByText('24–25 апреля')).toBeInTheDocument()
    expect(screen.getByText('Приём заявок до 10 апреля')).toBeInTheDocument()
    expect(screen.getByText('Организаторы свяжутся с тобой.')).toBeInTheDocument()
    expect(
      screen.getByText('После распределения узнаешь участников и куратора.'),
    ).toBeInTheDocument()
  })

  it('показывает четыре шага пути участника', () => {
    render(<App />)

    for (const step of ['Подай заявку', 'Дождись решения', 'Найди свою команду', 'Поехали']) {
      expect(screen.getByRole('heading', { name: step })).toBeInTheDocument()
    }
  })

  it('по кнопке «Начать анкету» открывает полную анкету', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('link', { name: /Начать/ }))

    expect(screen.getByRole('heading', { level: 1, name: /Расскажи/ })).toBeInTheDocument()
  })

  it('по адресу #apply открывает анкету', () => {
    window.location.hash = '#apply'
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: /Расскажи/ })).toBeInTheDocument()
  })

  it('ведёт в кабинет организатора из шапки', () => {
    render(<App />)

    expect(screen.getByRole('link', { name: 'Кабинет организатора' })).toHaveAttribute(
      'href',
      '/organizer',
    )
    expect(screen.getByRole('link', { name: 'Кабинет куратора' })).toHaveAttribute(
      'href',
      '/curator',
    )
    expect(screen.getByRole('link', { name: 'Личный кабинет участника' })).toHaveAttribute(
      'href',
      '/participant',
    )
  })

  it('показывает кабинет организатора в мобильном меню', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Открыть меню' }))

    const menu = screen.getByRole('navigation', { name: 'Мобильное меню' })
    expect(within(menu).getByRole('link', { name: 'Кабинет организатора' })).toHaveAttribute(
      'href',
      '/organizer',
    )
    expect(within(menu).getByRole('link', { name: 'Кабинет куратора' })).toHaveAttribute(
      'href',
      '/curator',
    )
    expect(
      within(menu).getByRole('link', { name: 'Личный кабинет участника' }),
    ).toHaveAttribute('href', '/participant')
  })
})
