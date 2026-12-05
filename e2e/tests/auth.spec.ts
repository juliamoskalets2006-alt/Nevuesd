/**
 * E2E авторизации организатора: вход, сохранение сессии после перезагрузки и выход.
 *
 * Организатор создаётся одноразовым seed-скриптом в изолированной тестовой базе
 * (docker-compose.test.yml → organizer-seed). Рабочие данные не затрагиваются.
 */
import { expect, test } from '@playwright/test'

test('организатор входит, остаётся в сессии и после выхода теряет доступ', async ({ page }) => {
  await page.goto('/organizer/login')
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()

  await page.getByLabel('Логин').fill('e2e_organizer')
  await page.getByLabel('Пароль').fill('e2e-organizer-password')
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page.getByRole('heading', { name: 'Вы вошли' })).toBeVisible()
  await expect(page.getByText('e2e_organizer')).toBeVisible()
  await expect(page).toHaveURL(/\/organizer$/)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Вы вошли' })).toBeVisible()

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
  await expect(page).toHaveURL(/\/organizer\/login$/)

  await page.goto('/organizer')
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
  await expect(page).toHaveURL(/\/organizer\/login$/)

  const me = await page.request.get('/api/auth/me')
  expect(me.status()).toBe(401)
})
