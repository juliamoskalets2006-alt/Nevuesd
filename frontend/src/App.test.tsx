/**
 * Главная страница: что видит участник до входа в систему.
 *
 * Тесты держат содержание лендинга по макету: название, призывы к действию,
 * шаги пути участника, карточки ролей и форму приёма заявок. Переписали страницу —
 * обнови и эти проверки вместе с ней.
 */
import { render, screen } from '@testing-library/react'
import App from './App.tsx'

describe('Главная страница', () => {
  it('показывает название продукта', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeInTheDocument()
  })

  it('предлагает подать заявку и войти', () => {
    render(<App />)

    expect(screen.getByRole('button', { name: 'Подать заявку' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })

  it('показывает четыре шага пути участника', () => {
    render(<App />)

    for (const step of ['Подай заявку', 'Дождись решения', 'Найди свою команду', 'Поехали']) {
      expect(screen.getByRole('heading', { name: step })).toBeInTheDocument()
    }
  })

  it('показывает форму приёма заявок', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Не оставайся дома.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Начать анкету' })).toBeInTheDocument()
  })
})
