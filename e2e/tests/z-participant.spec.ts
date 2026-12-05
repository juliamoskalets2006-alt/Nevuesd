/**
 * E2E участника: анкета создаёт аккаунт, кабинет открывается автоматически,
 * видны только свои данные, пароль меняется, выход и повторный вход работают.
 */
import { expect, test } from '@playwright/test'

test('анкета создаёт личный кабинет и участник управляет доступом', async ({ page }) => {
  const fullName = 'Е2Е Участник Кабинет'
  await page.goto('/')
  await page.getByRole('link', { name: 'Личный кабинет участника' }).click()
  await expect(page.getByRole('heading', { name: 'Вход участника' })).toBeVisible()
  await expect(
    page.getByText(/Личный кабинет создается автоматически после заполнения и отправки анкеты/),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Подать заявку' }).click()
  await page.getByLabel(/ФИО/).fill(fullName)
  await page.getByLabel(/Дата рождения/).fill('2004-05-12')
  await page.getByLabel(/Количество полных лет/).fill('20')
  await page.getByLabel(/Курс и направление/).fill('22ПИ-1')
  await page.getByLabel(/Ссылка на аккаунт в ТГ/).fill('https://t.me/e2e_participant')
  const visited = page.getByRole('group', { name: /Был\(а\) ли ты уже на НЕвыезде/ })
  await visited.getByLabel('Нет', { exact: true }).check()
  const fee = page.getByRole('group', { name: /Готов\(а\) ли ты внести организационный взнос/ })
  await fee.getByLabel('Да', { exact: true }).check()
  const health = page.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })
  await health.getByLabel('Нет', { exact: true }).check()
  await page.getByLabel(/Почему ты хочешь поехать/).fill('Хочу на НЕвыезд')
  await page.getByLabel(/Три необычных факта/).fill('Люблю шахматы и Python')
  await page.getByLabel(/^Пароль/).fill('participant-e2e-password')
  await page.getByLabel(/^Повтори пароль/).fill('participant-e2e-password')
  await page.getByLabel(/Я понимаю, что НЕвыезд/).check()
  await page.getByLabel(/Я согласен\(а\) полностью/).check()
  await page.getByLabel(/Если ты сообщаешь/).check()
  await page.getByRole('button', { name: /Отправить заявку/ }).click()

  await expect(page).toHaveURL(/\/participant$/)
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible()
  await expect(page.getByText(/Анкета отправлена! Ваш логин для входа:/)).toBeVisible()
  const login = (await page.getByText(/^participant-\d+$/).first().textContent())?.trim()
  expect(login).toMatch(/^participant-\d+$/)
  await expect(page.getByRole('heading', { name: fullName })).toBeVisible()

  const meResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/participant/auth/me'),
  )
  await page.goto('/')
  await meResponse
  await expect(page.getByRole('link', { name: 'Подать заявку' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Начать анкету' })).toHaveCount(0)

  await page.setViewportSize({ width: 375, height: 800 })
  await page.getByRole('button', { name: 'Открыть меню' }).click()
  const mobileMenu = page.getByRole('navigation', { name: 'Мобильное меню' })
  await expect(mobileMenu.getByRole('link', { name: 'Подать заявку' })).toHaveCount(0)
  await page.setViewportSize({ width: 1280, height: 800 })

  await page.goto('/participant')
  await page.getByRole('button', { name: 'Моя анкета' }).click()
  await expect(page.getByRole('heading', { name: fullName })).toBeVisible()
  await expect(page.getByText('Люблю шахматы и Python')).toBeVisible()
  await expect(page.getByText('На рассмотрении')).toBeVisible()

  await page.goto('/participant/change-password')
  await page.getByLabel('Текущий пароль').fill('participant-e2e-password')
  await page.getByLabel('Новый пароль', { exact: true }).fill('participant-new-password')
  await page.getByLabel('Повторите новый пароль', { exact: true }).fill('participant-new-password')
  await page.getByRole('button', { name: 'Изменить пароль' }).click()
  await expect(page.getByText('Пароль изменён.')).toBeVisible()

  await page.goto('/participant')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход участника' })).toBeVisible()

  await page.getByLabel('Логин').fill(login!)
  await page.getByLabel('Пароль').fill('participant-e2e-password')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('alert')).toHaveText(/Неверный логин или пароль/)

  await page.getByLabel('Пароль').fill('participant-new-password')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible()
  expect((await page.request.get('/api/organizer/applications')).status()).toBe(401)
  expect((await page.request.get('/api/curator/teams')).status()).toBe(401)

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход участника' })).toBeVisible()
  await page.goto('/participant')
  await expect(page.getByRole('heading', { name: 'Вход участника' })).toBeVisible()
  const anonymousMe = page.waitForResponse((response) =>
    response.url().endsWith('/api/participant/auth/me'),
  )
  await page.goto('/')
  await anonymousMe
  await expect(page.getByRole('link', { name: 'Подать заявку' })).toBeVisible()
})
