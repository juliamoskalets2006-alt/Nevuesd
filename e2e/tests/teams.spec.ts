/**
 * E2E команд: пустой раздел, ручное создание двух команд, назначение, состав,
 * перемещение, исключение, счётчики и возврат к пустому состоянию.
 *
 * Команды создаются только через интерфейс в изолированной тестовой БД.
 */
import { expect, test } from '@playwright/test'

test('организатор вручную создаёт команды и распределяет участника', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())

  await page.goto('/organizer/login')
  await page.getByLabel('Логин').fill('e2e_organizer')
  await page.getByLabel('Пароль').fill('e2e-organizer-password')
  await page.getByRole('button', { name: 'Войти' }).click()

  await page.getByRole('link', { name: 'Команды' }).click()
  await expect(page.getByRole('heading', { name: 'Команды', exact: true })).toBeVisible()
  await expect(page.getByText('Пока нет ни одной команды.')).toBeVisible()

  await page.getByRole('button', { name: 'Создать первую команду' }).click()
  await page.getByLabel('Название команды').fill('Тигры')
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Тигры' })).toBeVisible()

  await page.getByRole('button', { name: 'Создать команду' }).click()
  await page.getByLabel('Название команды').fill('Львы')
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Львы' })).toBeVisible()
  await expect(page.getByLabel('Команд: 2')).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.setViewportSize({ width: 1280, height: 800 })

  await page.getByLabel('Поиск по ФИО').fill('Елена')
  const elenaRow = page.locator('li.unassigned-row', { hasText: 'E2E Елена Команда' })
  await expect(elenaRow).toBeVisible()
  await elenaRow
    .getByLabel('Команда для E2E Елена Команда')
    .selectOption({ label: 'Тигры' })
  await elenaRow.getByRole('button', { name: 'Назначить' }).click()
  await expect(page.getByText('Участник назначен в команду.')).toBeVisible()
  await expect(page.getByLabel('Распределено: 1')).toBeVisible()

  const tigersRow = page.locator('li.team-row', { hasText: 'Тигры' })
  await tigersRow.getByRole('button', { name: 'Открыть состав' }).click()
  await expect(page.getByRole('heading', { name: 'Тигры' })).toBeVisible()
  await expect(page.getByText('E2E Елена Команда')).toBeVisible()

  await page
    .getByLabel('Переместить E2E Елена Команда')
    .selectOption({ label: 'Львы' })
  await page.getByRole('button', { name: 'Переместить' }).click()
  await expect(page.getByText('Участник переведён в другую команду.')).toBeVisible()
  await expect(page.getByText('В команде пока нет участников.')).toBeVisible()

  await page.getByRole('link', { name: '← К списку команд' }).click()
  const lionsRow = page.locator('li.team-row', { hasText: 'Львы' })
  await lionsRow.getByRole('button', { name: 'Открыть состав' }).click()
  await expect(page.getByText('E2E Елена Команда')).toBeVisible()
  await page.getByRole('button', { name: 'Исключить' }).click()
  await expect(page.getByText('Участник исключён из команды.')).toBeVisible()
  await expect(page.getByText('В команде пока нет участников.')).toBeVisible()

  await page.getByRole('link', { name: '← К списку команд' }).click()
  await page
    .locator('li.team-row', { hasText: 'Тигры' })
    .getByRole('button', { name: 'Удалить' })
    .click()
  await expect(page.getByRole('link', { name: 'Тигры' })).toHaveCount(0)
  await page
    .locator('li.team-row', { hasText: 'Львы' })
    .getByRole('button', { name: 'Удалить' })
    .click()

  await expect(page.getByText('Пока нет ни одной команды.')).toBeVisible()
  await expect(page.getByLabel('Команд: 0')).toBeVisible()
  await expect(page.getByLabel('Распределено: 0')).toBeVisible()

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
})
