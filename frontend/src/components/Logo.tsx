/**
 * Логотип «НЕвыезд» — ссылка на верх страницы или на главную.
 *
 * Используется в шапке и подвале страниц. Для кабинета передаётся href="/",
 * чтобы логотип вёл на публичную главную.
 */
type LogoProps = {
  href?: string
}

export default function Logo({ href = '#top' }: LogoProps) {
  return (
    <a className="logo" href={href} aria-label="НЕвыезд — на главную">
      <img alt="НЕвыезд" height="210" src="/nevyezd-logo.png" width="947" />
    </a>
  )
}
