/**
 * Главная страница: что видит участник до входа в систему.
 *
 * Тесты держат содержание лендинга по макету: название, призывы к действию,
 * шаги пути участника и форму заявки с подтверждением после отправки.
 * Переписали страницу — обнови и эти проверки вместе с ней.
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App.tsx'

describe('Главная страница', () => {
  it('показывает название продукта', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeInTheDocument()
  })

  it('предлагает подать заявку', () => {
    render(<App />)

    // «Подать заявку» есть и в меню шапки, и кнопкой справа — достаточно, что ссылки есть.
    expect(screen.getAllByRole('link', { name: 'Подать заявку' }).length).toBeGreaterThan(0)
  })

  it('ведёт к секции фото', () => {
    render(<App />)

    expect(screen.getByRole('link', { name: 'Фото' })).toHaveAttribute('href', '#gallery')
    expect(screen.getByRole('heading', { level: 2, name: /Моменты/ })).toBeInTheDocument()
  })

  it('показывает четыре шага пути участника', () => {
    render(<App />)

    for (const step of ['Подай заявку', 'Дождись решения', 'Найди свою команду', 'Поехали']) {
      expect(screen.getByRole('heading', { name: step })).toBeInTheDocument()
    }
  })

  it('после отправки формы показывает подтверждение', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('Как тебя зовут'), 'Иван Петров')
    await user.type(screen.getByLabelText('Электронная почта'), 'ivan@example.com')
    await user.type(screen.getByLabelText('Образовательная программа'), 'Дизайн')
    await user.click(screen.getByRole('button', { name: 'Начать анкету' }))

    expect(screen.getByRole('heading', { name: 'Начало положено' })).toBeInTheDocument()
  })
})
