/**
 * Полная анкета участника: вопросы, условное поле здоровья и отправка.
 *
 * Тесты держат сценарий: страница показывает все вопросы, «Другое» появляется
 * только при выборе «Да» в здоровье, после отправки показывается подтверждение.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ApplicationPage from './ApplicationPage.tsx'

describe('Полная анкета', () => {
  it('показывает все вопросы', () => {
    render(<ApplicationPage onHome={() => {}} />)

    expect(screen.getByRole('heading', { level: 1, name: /Расскажи/ })).toBeInTheDocument()

    for (const label of [
      /ФИО/,
      /Дата рождения/,
      /Количество полных лет на момент выезда/,
      /Курс и направление/,
      /Ссылка на аккаунт в ТГ/,
      /Ссылка на страницу в ВК/,
      /В каких студенческих организациях/,
      /Откуда ты узнал про НЕвыезд/,
      /Почему ты хочешь поехать на НЕвыезд/,
      /Три необычных факта о тебе/,
      /Какой твой любимый мем/,
      /Я понимаю, что НЕвыезд/,
      /Я согласен\(а\) полностью нести ответственность/,
      /Если ты сообщаешь о пропуске выезда/,
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument()
    }

    expect(screen.getByRole('group', { name: /Был\(а\) ли ты уже на НЕвыезде/ })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /Готов\(а\) ли ты внести организационный взнос/ })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })).toBeInTheDocument()
  })

  it('показывает поле «Другое» только при проблемах со здоровьем', async () => {
    const user = userEvent.setup()
    render(<ApplicationPage onHome={() => {}} />)

    const healthGroup = screen.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })
    expect(screen.queryByLabelText(/Другое/)).not.toBeInTheDocument()

    await user.click(within(healthGroup).getByLabelText('Да'))
    expect(screen.getByLabelText(/Другое/)).toBeInTheDocument()

    await user.click(within(healthGroup).getByLabelText('Нет'))
    expect(screen.queryByLabelText(/Другое/)).not.toBeInTheDocument()
  })

  it('показывает подтверждение после отправки', async () => {
    const user = userEvent.setup()
    render(<ApplicationPage onHome={() => {}} />)

    await user.type(screen.getByLabelText(/ФИО/), 'Иванов Иван Иванович')
    await user.type(screen.getByLabelText(/Дата рождения/), '2004-05-12')
    await user.type(screen.getByLabelText(/Количество полных лет/), '20')
    await user.type(screen.getByLabelText(/Курс и направление/), '22ПИ-1')
    await user.type(screen.getByLabelText(/Ссылка на аккаунт в ТГ/), 'https://t.me/test')

    const visitedGroup = screen.getByRole('group', { name: /Был\(а\) ли ты уже на НЕвыезде/ })
    await user.click(within(visitedGroup).getByLabelText('Нет'))

    const feeGroup = screen.getByRole('group', { name: /Готов\(а\) ли ты внести организационный взнос/ })
    await user.click(within(feeGroup).getByLabelText('Да'))

    const healthGroup = screen.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })
    await user.click(within(healthGroup).getByLabelText('Нет'))

    await user.type(screen.getByLabelText(/Почему ты хочешь поехать/), 'Хочу поехать')
    await user.type(screen.getByLabelText(/Три необычных факта/), 'Факты о себе')

    await user.click(screen.getByLabelText(/Я понимаю, что НЕвыезд/))
    await user.click(screen.getByLabelText(/Я согласен\(а\) полностью нести ответственность/))
    await user.click(screen.getByLabelText(/Если ты сообщаешь о пропуске выезда/))

    await user.click(screen.getByRole('button', { name: /Отправить заявку/ }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Анкета заполнена' })).toBeInTheDocument()
    })
  })

  it('возвращает на главную по ссылке', async () => {
    const user = userEvent.setup()
    const onHome = vi.fn()
    render(<ApplicationPage onHome={onHome} />)

    await user.click(screen.getByRole('link', { name: 'На главную' }))

    expect(onHome).toHaveBeenCalledTimes(1)
  })
})
