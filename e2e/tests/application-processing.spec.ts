/**
 * E2E обработки заявки: полная анкета, смена статуса, история и возврат в список.
 *
 * Используется синтетическая заявка из e2e/seed-applications.sql в изолированной
 * тестовой базе; рабочая база не затрагивается.
 */
import { expect, test } from '@playwright/test'

test('организатор открывает заявку, меняет статус и видит историю', async ({ page }) => {
  await page.goto('/organizer/login')
  await page.getByLabel('Логин').fill('e2e_organizer')
  await page.getByLabel('Пароль').fill('e2e-organizer-password')
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()
  await page.getByRole('link', { name: 'E2E Дмитрий Обработка' }).click()

  await expect(page.getByRole('heading', { name: 'E2E Дмитрий Обработка' })).toBeVisible()
  await expect(page.getByText('Синтетическая аллергия')).toBeVisible()
  await expect(page.getByText(/Соблюдение правил мероприятия/)).toBeVisible()

  await page.getByLabel('Новый статус').selectOption('under_review')
  await page.getByRole('button', { name: 'Изменить статус' }).click()
  await expect(page.getByText('Статус обновлён.')).toBeVisible()

  const history = page
    .getByRole('heading', { name: 'История статусов' })
    .locator('..')
  await expect(history.getByText('e2e_organizer')).toBeVisible()
  await expect(history.getByText('Новая')).toBeVisible()
  await expect(history.getByText('На рассмотрении')).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'E2E Дмитрий Обработка' })).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true)

  await page.getByRole('link', { name: /К списку заявок/ }).click()
  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()
  const row = page.locator('tr', { hasText: 'E2E Дмитрий Обработка' })
  await expect(row.getByText('На рассмотрении')).toBeVisible()
  await expect(page.getByLabel('На рассмотрении: 2')).toBeVisible()

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
})
