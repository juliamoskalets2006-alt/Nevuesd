/**
 * E2E объявлений: организатор публикует общие, командные и черновик; участник
 * видит только опубликованные объявления своей аудитории.
 */
import { expect, test } from '@playwright/test'

test('объявления фильтруются по аудитории и статусу', async ({ page, context }) => {
  const participantPassword = 'announcement-e2e-password'
  const application = await page.request.post('/api/applications', {
    data: {
      fullName: 'E2E Объявления Участник',
      birthDate: '2004-05-12',
      age: 20,
      course: '22ПИ-1',
      telegram: 'https://t.me/e2e_announcements',
      motivation: 'Мотивация',
      facts: 'Факты',
      visited: 'no',
      fee: 'yes',
      health: 'no',
      participantPassword,
      consentSchool: true,
      consentResponsibility: true,
      consentRefund: true,
    },
  })
  expect(application.status()).toBe(201)
  const applicationBody = (await application.json()) as { id: number; participant_login: string }

  await page.goto('/organizer/login')
  await page.getByLabel('Логин').fill('e2e_organizer')
  await page.getByLabel('Пароль').fill('e2e-organizer-password')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('heading', { name: 'Кабинет организатора' })).toBeVisible()

  const csrf = (await context.cookies()).find((cookie) => cookie.name === 'organizer_csrf')?.value
  expect(csrf).toBeTruthy()
  const headers = { 'X-CSRF-Token': csrf! }
  const ownTeamResponse = await page.request.post('/api/organizer/teams', {
    data: { name: 'E2E Объявления Своя' },
    headers,
  })
  const ownTeam = (await ownTeamResponse.json()) as { id: number }
  const otherTeamResponse = await page.request.post('/api/organizer/teams', {
    data: { name: 'E2E Объявления Чужая' },
    headers,
  })
  const otherTeam = (await otherTeamResponse.json()) as { id: number }
  await page.request.patch(
    `/api/organizer/applications/${applicationBody.id}/status`,
    { data: { status: 'under_review' }, headers },
  )
  const underReviewAnnouncement = await page.request.post('/api/organizer/announcements', {
    data: {
      title: 'Для under_review E2E',
      body: 'Зафиксировано при публикации',
      audience: 'status',
      target_status: 'under_review',
    },
    headers,
  })
  expect(underReviewAnnouncement.status()).toBe(201)
  const underReviewBody = (await underReviewAnnouncement.json()) as { id: number }
  expect(
    (await page.request.post(
      `/api/organizer/announcements/${underReviewBody.id}/publish`,
      { headers },
    )).status(),
  ).toBe(200)

  await page.request.patch(
    `/api/organizer/applications/${applicationBody.id}/status`,
    { data: { status: 'approved' }, headers },
  )
  await page.request.patch(
    `/api/organizer/applications/${applicationBody.id}/team`,
    { data: { team_id: ownTeam.id }, headers },
  )

  for (const payload of [
    { title: 'Общее E2E', body: 'Всем участникам', audience: 'all', team_id: null },
    { title: 'Своей команде E2E', body: 'Только своей команде', audience: 'team', team_id: ownTeam.id },
    { title: 'Чужой команде E2E', body: 'Только чужой команде', audience: 'team', team_id: otherTeam.id },
    { title: 'Черновик E2E', body: 'Не показывать', audience: 'all', team_id: null },
    {
      title: 'Для approved E2E',
      body: 'Новое статусное',
      audience: 'status',
      target_status: 'approved',
      team_id: null,
    },
    {
      title: 'Для rejected E2E',
      body: 'Другой статус',
      audience: 'status',
      target_status: 'rejected',
      team_id: null,
    },
  ]) {
    const created = await page.request.post('/api/organizer/announcements', {
      data: payload,
      headers,
    })
    expect(created.status()).toBe(201)
    if (payload.title !== 'Черновик E2E') {
      const body = (await created.json()) as { id: number }
      expect(
        (await page.request.post(`/api/organizer/announcements/${body.id}/publish`, { headers })).status(),
      ).toBe(200)
    }
  }

  await page.goto('/organizer/announcements')
  await expect(page.getByText('Черновик E2E')).toBeVisible()
  await expect(page.getByText('Общее E2E')).toBeVisible()

  await page.goto('/organizer')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await context.clearCookies()
  await page.goto('/participant/login')
  await page.getByLabel('Логин').fill(applicationBody.participant_login)
  await page.getByLabel('Пароль').fill(participantPassword)
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible()

  await page.goto('/participant/announcements')
  await expect(page.getByText('Общее E2E')).toBeVisible()
  await expect(page.getByText('Своей команде E2E')).toBeVisible()
  await expect(page.getByText('Для under_review E2E')).toBeVisible()
  await expect(page.getByText('Для approved E2E')).toBeVisible()
  await expect(page.getByText('Чужой команде E2E')).toHaveCount(0)
  await expect(page.getByText('Для rejected E2E')).toHaveCount(0)
  await expect(page.getByText('Черновик E2E')).toHaveCount(0)
})
