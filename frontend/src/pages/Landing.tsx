/**
 * Главная страница «НЕвыезд» — публичный лендинг выездного мероприятия.
 *
 * Вёрстка повторяет фигма-макет: тёмная тема, оранжевый акцент, крупная типографика.
 * Данные о выезде зашиты в константе EVENT — позже их заменит ответ API.
 *
 * AI: шрифт Proxima Nova платный, его файлы в репозиторий не кладём. Он указан первым
 * в стеке шрифтов (index.css): если установлен у пользователя — применится сам. Иначе
 * используется бесплатный близкий аналог Montserrat, он подключён в main.tsx.
 *
 * AI: кнопки «Подать заявку», «Войти» и анкета пока ничего не отправляют: входа и API
 * заявок в проекте ещё нет. submit отменяется, чтобы страница не перезагружалась.
 * Когда появятся вход и API — переключить эти места на переходы и запросы.
 */

type Step = {
  number: string
  title: string
  text: string
}

const HERO_TITLE = { first: 'НЕ', rest: 'выезд' }

const EVENT = {
  name: 'НЕвыезд',
  lead: 'Ночь, которую ты точно запомнишь',
  when: '24–25 окт',
  where: 'ДООЛ «Чайка»',
  seats: 'Ограничено',
  applyUntil: 'Приём заявок до 10 октября',
  introTitleStrong: 'Один уикенд.',
  introTitleDim: 'Десятки новых связей.',
  introText:
    'НЕвыезд — пространство эмоций и свободы. Полтора дня драйва, адреналина, ночной свободы и нежного утра.',
  email: 'nevyedz@example.com',
  year: '2026',
}

const INTRO_STATS = [
  { value: '2', label: 'дня вне привычного' },
  { value: '8', label: 'команд с кураторами' },
  { value: '∞', label: 'историй после' },
]

const STEPS: Step[] = [
  { number: '01', title: 'Подай заявку', text: 'Заполни короткую анкету и расскажи немного о себе.' },
  { number: '02', title: 'Дождись решения', text: 'Статус заявки появится в личном кабинете.' },
  { number: '03', title: 'Найди свою команду', text: 'После распределения увидишь участников и куратора.' },
  { number: '04', title: 'Поехали', text: 'Получай оргинформацию и готовься к главному уикенду.' },
]

const PARTICIPANTS = ['АМ', 'ИК', 'СВ']

function ArrowUpRight() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 3v4M16 3v4" />
    </svg>
  )
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

/* Логотип из брендбука: оранжевая плашка, обрубленная справа, и белый вордмарк вплотную
 * к ней — вместе читается как НЕВЫЕЗД единым словом. Один и тот же логотип в шапке
 * и в подвале, отличается только размер (small). Вордмарк белый, рассчитан на тёмный фон. */
function Brand({ small }: { small?: boolean }) {
  return (
    <span className={'brand' + (small ? ' brand-small' : '')}>
      <span className="brand-badge">НЕ</span>
      <span className="brand-word">ВЫЕЗД</span>
    </span>
  )
}

export default function Landing() {
  return (
    <div className="page">
      <header className="site-header">
        <div className="container header-inner">
          <a className="brand-link" href="#top" aria-label="НЕвыезд — в начало страницы">
            <Brand />
          </a>
          <nav className="site-nav" aria-label="Разделы страницы">
            <a href="#about">О выезде</a>
            <a href="#how">Как всё устроено</a>
          </nav>
          <div className="header-actions">
            <button type="button" className="btn btn-text">Войти</button>
            <button type="button" className="btn btn-accent">
              Подать заявку <ArrowUpRight />
            </button>
          </div>
        </div>
      </header>

      <main>
        <section className="hero" id="top">
          <div className="container hero-grid">
            <div className="hero-main">
              <h1 className="hero-title" aria-label={HERO_TITLE.first + HERO_TITLE.rest}>
                <span className="hero-title-ne">{HERO_TITLE.first}</span>
                <span className="hero-title-rest">{HERO_TITLE.rest}</span>
              </h1>
              <hr className="hero-rule" />
              <p className="hero-lead">{EVENT.lead}</p>
            </div>

            <aside className="hero-card">
              <div className="hero-card-top">
                <span className="chip">Набор открыт</span>
                <span className="hero-dot" aria-hidden="true" />
              </div>
              <div className="hero-facts">
                <div className="hero-fact">
                  <span className="hero-fact-ic"><CalendarIcon /></span>
                  <span className="hero-fact-label">Когда</span>
                  <span className="hero-fact-value">{EVENT.when}</span>
                </div>
                <div className="hero-fact">
                  <span className="hero-fact-ic"><PinIcon /></span>
                  <span className="hero-fact-label">Где</span>
                  <span className="hero-fact-value">{EVENT.where}</span>
                </div>
              </div>
              <div className="hero-seats">
                <div className="hero-seats-main">
                  <span className="hero-seats-label">Количество участников</span>
                  <span className="hero-seats-value">{EVENT.seats}</span>
                </div>
                <div className="hero-avatars">
                  {PARTICIPANTS.map((person) => (
                    <span className="avatar" key={person}>{person}</span>
                  ))}
                  <span className="avatar avatar-plus">+</span>
                </div>
              </div>
            </aside>
          </div>

          <div className="container scroll-row">
            <span>Листай дальше</span>
            <span className="scroll-line" aria-hidden="true" />
            <span>{EVENT.year}</span>
          </div>
        </section>

        <section className="section intro" id="about">
          <div className="container intro-grid">
            <p className="kicker intro-kicker">Это больше, чем поездка</p>
            <div className="intro-body">
              <h2 className="intro-title">
                <span className="intro-title-strong">{EVENT.introTitleStrong}</span>{' '}
                <span className="intro-title-dim">{EVENT.introTitleDim}</span>
              </h2>
              <p className="intro-text">{EVENT.introText}</p>
            </div>
          </div>

          <div className="container stats">
            {INTRO_STATS.map((stat) => (
              <div className="stat" key={stat.label}>
                <div className="stat-value">{stat.value}</div>
                <div className="stat-label">{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="section path" id="how">
          <div className="container">
            <p className="kicker">Твой путь</p>
            <div className="path-head">
              <h2 className="path-title">От заявки до выезда</h2>
              <p className="path-lead">Весь процесс — в одном месте. Никаких потерянных писем и бесконечных таблиц.</p>
            </div>
            <ol className="path-grid">
              {STEPS.map((step) => (
                <li className="path-item" key={step.number}>
                  <div className="path-top">
                    <span className="path-number">/ {step.number}</span>
                    <span className="path-dot" aria-hidden="true" />
                  </div>
                  <h3 className="path-item-title">{step.title}</h3>
                  <p className="path-item-text">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="cta" id="apply">
          <div className="container cta-grid">
            <div className="cta-main">
              <p className="kicker kicker-dark">{EVENT.applyUntil}</p>
              <h2 className="cta-title">Не оставайся дома.</h2>
              <p className="cta-text">Оставь контакты — сохраним черновик заявки и пришлём ссылку для продолжения.</p>
            </div>

            <form className="cta-form" onSubmit={(event) => event.preventDefault()}>
              <div className="cta-fields">
                <label className="cta-field">
                  <span className="cta-label">Как тебя зовут</span>
                  <input name="name" placeholder="Имя и фамилия" autoComplete="name" />
                </label>
                <label className="cta-field">
                  <span className="cta-label">Корпоративная почта</span>
                  <input name="email" type="email" placeholder="name@example.com" autoComplete="email" />
                </label>
                <label className="cta-field cta-field-wide">
                  <span className="cta-label">Образовательная программа</span>
                  <input name="program" placeholder="Например, Дизайн" />
                </label>
              </div>
              <div className="cta-bottom">
                <p className="cta-legal">Нажимая кнопку, ты соглашаешься с обработкой персональных данных.</p>
                <button type="submit" className="btn btn-accent">
                  Начать анкету <ArrowUpRight />
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <Brand small />
            <p className="footer-note">Сделано студентами для студентов.</p>
          </div>
          <p className="footer-contacts">
            <a href={'mailto:' + EVENT.email}>{EVENT.email}</a>
            <span>Вконтакте</span>
            <span>© {EVENT.year} {EVENT.name}</span>
          </p>
        </div>
      </footer>
    </div>
  )
}
