/**
 * E2E авторизации и кабинета организатора.
 *
 * Организатор и синтетические заявки создаются seed-скриптами в изолированной
 * тестовой базе. Проверяется вход, список, фильтр, мобильное меню, перезагрузка,
 * выход и закрытый повторный доступ.
 */
import { expect, test } from '@playwright/test'

test('организатор входит, работает с заявками и после выхода теряет доступ', async ({ page }) => {
  await page.goto('/organizer/login')
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()

  await page.getByLabel('Логин').fill('e2e_organizer')
  await page.getByLabel('Пароль').fill('e2e-organizer-password')
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()
  await expect(page.getByText('e2e_organizer')).toBeVisible()
  await expect(page.getByText('E2E Анна Новая')).toBeVisible()

  await page.getByLabel('Статус').selectOption('approved')
  await expect(page.getByText('E2E Вера Одобрена')).toBeVisible()
  await expect(page.getByText('E2E Анна Новая')).toHaveCount(0)

  await page.getByLabel('Статус').selectOption('')
  await page.getByLabel('Поиск по ФИО').fill('Борис')
  await expect(page.getByText('E2E Борис На Рассмотрении')).toBeVisible()
  await expect(page.getByText('E2E Анна Новая')).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()
  await page.getByLabel('Поиск по ФИО').fill('')
  await expect(page.getByText('E2E Анна Новая')).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Открыть меню' }).click()
  await page
    .getByRole('navigation', { name: 'Мобильное меню' })
    .getByRole('link', { name: 'Кабинет организатора' })
    .click()

  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()
  await expect(page.getByText('E2E Анна Новая')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true)

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
  await expect(page).toHaveURL(/\/organizer\/login$/)

  await page.goto('/organizer')
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
  await expect(page).toHaveURL(/\/organizer\/login$/)

  const me = await page.request.get('/api/auth/me')
  expect(me.status()).toBe(401)
})
