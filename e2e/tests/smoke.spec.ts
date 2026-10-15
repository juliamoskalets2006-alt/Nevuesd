/**
 * Дымовой e2e: приложение открывается, и цепочка «фронт → бэкенд → база» работает.
 *
 * Если этот тест красный, остальные e2e смотреть бессмысленно — стек не поднялся.
 */
import { expect, test } from '@playwright/test'

test('главная страница открывается и показывает лендинг', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Подать заявку' })).toBeVisible()
})

test('API доступно через фронт и видит базу', async ({ request }) => {
  const response = await request.get('/api/health')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok', database: 'ok' })
})
