/**
 * E2E кураторов: организатор создаёт команды и куратора, назначает его,
 * проверяет конфликт 409 и снимает назначение; куратор входит с главной,
 * видит только свою команду, чужую получает 404, organizer API — 401.
 */
import { expect, test } from '@playwright/test'

test('организатор управляет куратором, куратор видит только свою команду', async ({
  page,
  context,
}) => {
  page.on('dialog', (dialog) => dialog.accept())

  await page.goto('/organizer/login')
  await page.getByLabel('Логин').fill('e2e_organizer')
  await page.getByLabel('Пароль').fill('e2e-organizer-password')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()

  const csrf = (await context.cookies()).find((cookie) => cookie.name === 'organizer_csrf')?.value
  expect(csrf).toBeTruthy()
  const headers = { 'X-CSRF-Token': csrf! }

  const teamAResponse = await page.request.post('/api/organizer/teams', {
    data: { name: 'Куратор-А' },
    headers,
  })
  expect(teamAResponse.status()).toBe(201)
  const teamA = (await teamAResponse.json()) as { id: number }
  const teamBResponse = await page.request.post('/api/organizer/teams', {
    data: { name: 'Куратор-Б' },
    headers,
  })
  expect(teamBResponse.status()).toBe(201)
  const teamB = (await teamBResponse.json()) as { id: number }

  const unassigned = await page.request.get(
    '/api/organizer/teams/unassigned?search=%D0%98%D0%B3%D0%BE%D1%80%D1%8C',
  )
  const unassignedBody = (await unassigned.json()) as {
    items: Array<{ id: number; full_name: string }>
  }
  const igor = unassignedBody.items.find((item) => item.full_name === 'E2E Игорь Куратор')
  expect(igor).toBeTruthy()
  const assignIgor = await page.request.patch(
    `/api/organizer/applications/${igor!.id}/team`,
    { data: { team_id: teamB.id }, headers },
  )
  expect(assignIgor.status()).toBe(200)

  await page.goto('/organizer/curators')
  await expect(page.getByRole('heading', { name: 'Кураторы', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Добавить куратора' }).click()
  await page.getByLabel('Отображаемое имя').fill('E2E Куратор')
  await page.getByLabel('Логин').fill('e2e_curator')
  await page.getByLabel('Пароль', { exact: true }).fill('e2e-curator-password')
  await page.getByLabel('Повторите пароль', { exact: true }).fill('e2e-curator-password')
  await page.getByRole('button', { name: 'Создать куратора' }).click()
  await expect(page.getByText('E2E Куратор', { exact: true })).toBeVisible()

  const teamARow = page.locator('li.team-row', { hasText: 'Куратор-А' })
  await teamARow
    .getByLabel('Куратор для Куратор-А')
    .selectOption({ label: 'E2E Куратор (e2e_curator)' })
  await teamARow.getByRole('button', { name: 'Назначить' }).click()
  await expect(page.getByText('Куратор назначен на команду.')).toBeVisible()

  const curatorList = await page.request.get('/api/organizer/curators')
  const curatorBody = (await curatorList.json()) as {
    items: Array<{ id: number; login: string }>
  }
  const curator = curatorBody.items.find((item) => item.login === 'e2e_curator')
  expect(curator).toBeTruthy()

  const reassign = await page.request.patch(
    `/api/organizer/teams/${teamA.id}/curator`,
    { data: { curator_id: curator!.id }, headers },
  )
  expect(reassign.status()).toBe(200)

  const trySecond = await page.request.patch(
    `/api/organizer/teams/${teamB.id}/curator`,
    { data: { curator_id: curator!.id }, headers },
  )
  expect(trySecond.status()).toBe(409)

  const unassign = await page.request.patch(
    `/api/organizer/teams/${teamA.id}/curator`,
    { data: { curator_id: null }, headers },
  )
  expect(unassign.status()).toBe(200)
  const assignTeamB = await page.request.patch(
    `/api/organizer/teams/${teamB.id}/curator`,
    { data: { curator_id: curator!.id }, headers },
  )
  expect(assignTeamB.status()).toBe(200)

  await page.goto('/organizer')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Открыть меню' }).click()
  const mobileMenu = page.getByRole('navigation', { name: 'Мобильное меню' })
  await expect(mobileMenu.getByRole('link', { name: 'Кабинет организатора' })).toBeVisible()
  await expect(mobileMenu.getByRole('link', { name: 'Кабинет куратора' })).toBeVisible()
  await mobileMenu.getByRole('link', { name: 'Кабинет куратора' }).click()

  await expect(page.getByRole('heading', { name: 'Вход куратора' })).toBeVisible()
  await page.getByLabel('Логин').fill('e2e_curator')
  await page.getByLabel('Пароль', { exact: true }).fill('e2e-curator-password')
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page.getByRole('heading', { name: 'Кабинет куратора' })).toBeVisible()
  await expect(page.getByText('Куратор-Б')).toBeVisible()
  await page.getByRole('button', { name: 'Открыть состав' }).click()
  await expect(page.getByText('E2E Игорь Куратор')).toBeVisible()
  await expect(page.getByText('Синтетические факты для куратора')).toBeVisible()
  const telegram = page.getByRole('link', { name: 'Написать в Telegram' })
  await expect(telegram).toHaveAttribute('href', 'https://t.me/e2e_seed_igor')
  await expect(telegram).toHaveAttribute('target', '_blank')
  await expect(telegram).toHaveAttribute('rel', 'noopener noreferrer')
  const vk = page.getByRole('link', { name: 'Открыть ВКонтакте' })
  await expect(vk).toHaveAttribute('href', 'https://vk.com/e2e_igor')
  await expect(vk).toHaveAttribute('target', '_blank')
  await expect(vk).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.getByText('Синтетическая мотивация для куратора')).toHaveCount(0)

  await page.goto(`/curator/teams/${teamA.id}`)
  await expect(page.getByText('Команда не найдена.')).toBeVisible()

  const organizerApi = await page.request.get('/api/organizer/teams')
  expect(organizerApi.status()).toBe(401)

  await page.goto('/curator')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('heading', { name: 'Вход куратора' })).toBeVisible()
  await page.goto('/curator')
  await expect(page.getByRole('heading', { name: 'Вход куратора' })).toBeVisible()
})
