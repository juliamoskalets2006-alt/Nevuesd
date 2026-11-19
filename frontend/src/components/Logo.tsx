/**
 * Логотип «НЕвыезд» — ссылка на верх страницы.
 *
 * Используется в шапке и подвале обеих страниц: главной и фотоархива.
 */
export default function Logo() {
  return (
    <a className="logo" href="#top" aria-label="НЕвыезд — на главную">
      <img alt="НЕвыезд" height="210" src="/nevyezd-logo.png" width="947" />
    </a>
  )
}
