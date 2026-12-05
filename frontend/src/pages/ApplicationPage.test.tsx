/**
 * Полная анкета участника: вопросы, условное поле здоровья, отправка и её ошибки.
 *
 * Тесты держат сценарий: страница показывает все вопросы, «Другое» появляется
 * только при выборе «Да» в здоровье, двойная отправка не создаёт две заявки,
 * ошибка сервера показывается и не стирает введённые данные.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { server } from '../test/mocks/server.ts'
import ApplicationPage from './ApplicationPage.tsx'

type User = ReturnType<typeof userEvent.setup>

async function fillRequiredFields(user: User) {
  await user.type(screen.getByLabelText(/ФИО/), 'Иванов Иван Иванович')
  await user.type(screen.getByLabelText(/Дата рождения/), '2004-05-12')
  await user.type(screen.getByLabelText(/Количество полных лет/), '20')
  await user.type(screen.getByLabelText(/Курс и направление/), '22ПИ-1')
  await user.type(screen.getByLabelText(/Ссылка на аккаунт в ТГ/), 'https://t.me/test')

  const visited = screen.getByRole('group', { name: /Был\(а\) ли ты уже на НЕвыезде/ })
  await user.click(within(visited).getByLabelText('Нет'))

  const fee = screen.getByRole('group', { name: /Готов\(а\) ли ты внести организационный взнос/ })
  await user.click(within(fee).getByLabelText('Да'))

  const health = screen.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })
  await user.click(within(health).getByLabelText('Нет', { exact: true }))

  await user.type(screen.getByLabelText(/Почему ты хочешь поехать/), 'Хочу поехать')
  await user.type(screen.getByLabelText(/Три необычных факта/), 'Факты о себе')
  await user.type(screen.getByLabelText(/^Пароль \*/), 'participant-password')
  await user.type(screen.getByLabelText(/^Повтори пароль \*/), 'participant-password')

  await user.click(screen.getByLabelText(/Я понимаю, что НЕвыезд/))
  await user.click(screen.getByLabelText(/Я согласен\(а\) полностью нести ответственность/))
  await user.click(screen.getByLabelText(/Если ты сообщаешь о пропуске выезда/))
}

describe('Полная анкета', () => {
  it('показывает все вопросы', () => {
    render(<ApplicationPage onApplied={() => {}} onHome={() => {}} />)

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
    render(<ApplicationPage onApplied={() => {}} onHome={() => {}} />)

    const healthGroup = screen.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })
    expect(screen.queryByLabelText(/Другое/)).not.toBeInTheDocument()

    await user.click(within(healthGroup).getByLabelText('Да'))
    expect(screen.getByLabelText(/Другое/)).toBeInTheDocument()

    await user.click(within(healthGroup).getByLabelText('Нет'))
    expect(screen.queryByLabelText(/Другое/)).not.toBeInTheDocument()
  })

  it('показывает подтверждение после отправки', async () => {
    const user = userEvent.setup()
    const onApplied = vi.fn()
    render(<ApplicationPage onApplied={onApplied} onHome={() => {}} />)

    await fillRequiredFields(user)
    await user.click(screen.getByRole('button', { name: /Отправить заявку/ }))

    await waitFor(() => {
      expect(onApplied).toHaveBeenCalledTimes(1)
    })
  })

  it('не отправляет заявку дважды при двойной отправке', async () => {
    const user = userEvent.setup()
    let calls = 0
    server.use(
      http.post('/api/applications', async () => {
        calls += 1
        await delay(30)
        return HttpResponse.json({ id: 1, status: 'ok' }, { status: 201 })
      }),
    )
    render(<ApplicationPage onApplied={() => {}} onHome={() => {}} />)

    await fillRequiredFields(user)
    const form = screen.getByRole('form', { name: 'Анкета участника' })

    // AI: два submit подряд в одном тике — Enter и клик до перерисовки disabled.
    fireEvent.submit(form)
    fireEvent.submit(form)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Анкета заполнена' })).toBeInTheDocument()
    })
    expect(calls).toBe(1)
  })

  it('показывает ошибку сервера и не теряет введённые данные', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/applications', () =>
        HttpResponse.json({ detail: 'Не удалось сохранить заявку.' }, { status: 503 }),
      ),
    )
    render(<ApplicationPage onApplied={() => {}} onHome={() => {}} />)

    await fillRequiredFields(user)
    await user.click(screen.getByRole('button', { name: /Отправить заявку/ }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Не удалось отправить заявку/)
    expect(screen.getByLabelText(/ФИО/)).toHaveValue('Иванов Иван Иванович')
    expect(screen.queryByRole('heading', { name: 'Анкета заполнена' })).not.toBeInTheDocument()
  })

  it('возвращает на главную по ссылке', async () => {
    const user = userEvent.setup()
    const onHome = vi.fn()
    render(<ApplicationPage onApplied={() => {}} onHome={onHome} />)

    await user.click(screen.getByRole('link', { name: 'На главную' }))

    expect(onHome).toHaveBeenCalledTimes(1)
  })
})
