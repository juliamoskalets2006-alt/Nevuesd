/**
 * Дымовой e2e: приложение открывается, цепочка «фронт → бэкенд → база» работает,
 * и форма заявки показывает подтверждение после отправки.
 *
 * Если первый тест красный, остальные e2e смотреть бессмысленно — стек не поднялся.
 */
import { expect, test } from '@playwright/test'

test('главная страница открывается и показывает лендинг', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Подать заявку' }).first()).toBeVisible()
})

test('форма заявки показывает подтверждение после отправки', async ({ page }) => {
  await page.goto('/')

  await page.getByLabel('Как тебя зовут').fill('Иван Петров')
  await page.getByLabel('Электронная почта').fill('ivan@example.com')
  await page.getByLabel('Образовательная программа').fill('Дизайн')
  await page.getByRole('button', { name: 'Начать анкету' }).click()

  await expect(page.getByRole('heading', { name: 'Начало положено' })).toBeVisible()
})

test('API доступно через фронт и видит базу', async ({ request }) => {
  const response = await request.get('/api/health')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok', database: 'ok' })
})
