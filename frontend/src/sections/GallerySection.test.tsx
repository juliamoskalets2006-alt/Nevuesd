/**
 * Секция «Фотоархив»: лента кадров и лайтбокс.
 *
 * Тесты держат сценарий пользователя: секция показывает все кадры, кадр
 * открывается по клику и закрывается кнопкой или Escape.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import GallerySection from './GallerySection.tsx'

describe('Секция фотоархива', () => {
  it('показывает заголовок и все кадры', () => {
    render(<GallerySection />)

    const title = screen.getByRole('heading', { level: 2 })
    expect(title).toHaveTextContent('Моменты')
    expect(title).toHaveTextContent('остаются')
    expect(screen.getAllByRole('button', { name: /^Открыть фотографию:/ })).toHaveLength(7)
  })

  it('открывает кадр и закрывает его по Escape', async () => {
    const user = userEvent.setup()
    render(<GallerySection />)

    await user.click(screen.getByRole('button', { name: 'Открыть фотографию: Первые испытания' }))

    const dialog = screen.getByRole('dialog', { name: 'Просмотр фотографии' })
    expect(dialog.parentElement).toBe(document.body)
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(
      within(dialog).getByRole('img', {
        name: 'Участники собрались вокруг стола во время командной игры',
      }),
    ).toBeInTheDocument()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('закрывает кадр кнопкой', async () => {
    const user = userEvent.setup()
    render(<GallerySection />)

    await user.click(screen.getByRole('button', { name: 'Открыть фотографию: Свои люди' }))
    await user.click(screen.getByRole('button', { name: 'Закрыть фотографию' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })
})
