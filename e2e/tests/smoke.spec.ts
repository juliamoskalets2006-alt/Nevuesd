/**
 * Дымовой e2e: приложение открывается, цепочка «фронт → бэкенд → база» работает,
 * кнопки заявки открывают полную анкету, фотоархив раскрывает кадр.
 *
 * Если первый тест красный, остальные e2e смотреть бессмысленно — стек не поднялся.
 */
import { expect, test } from '@playwright/test'

test('главная страница открывается и показывает лендинг', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Подать заявку' }).first()).toBeVisible()
})

test('секция фото открывается по ссылке и кадр раскрывается', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Фото', exact: true }).click()

  await expect(page).toHaveURL(/#gallery$/)
  await expect(page.getByRole('heading', { level: 2, name: /Моменты/ })).toBeVisible()
  await page.getByRole('button', { name: 'Открыть фотографию: Первые испытания' }).click()
  await expect(page.getByRole('dialog', { name: 'Просмотр фотографии' })).toBeVisible()
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden')
  await page.waitForTimeout(800)

  const scrollBefore = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0, 1200)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore)

  await page.getByRole('button', { name: 'Закрыть фотографию' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible')
})

test('кнопка «Подать заявку» открывает полную анкету', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Подать заявку', exact: true }).click()

  await expect(page).toHaveURL(/#apply$/)
  await expect(page.getByRole('heading', { level: 1, name: /Расскажи/ })).toBeVisible()
  await expect(page.getByLabel(/ФИО/)).toBeVisible()

  const health = page.getByRole('group', { name: /Есть ли у тебя хронические заболевания/ })
  await health.getByLabel('Да', { exact: true }).check()
  await expect(page.getByLabel(/Другое/)).toBeVisible()

  await page.getByRole('link', { name: 'На главную', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'НЕвыезд' })).toBeVisible()
})

test('кнопка «Начать анкету» открывает полную анкету', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Начать/ }).click()

  await expect(page).toHaveURL(/#apply$/)
  await expect(page.getByRole('heading', { level: 1, name: /Расскажи/ })).toBeVisible()
})

test('API доступно через фронт и видит базу', async ({ request }) => {
  const response = await request.get('/api/health')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok', database: 'ok' })
})
