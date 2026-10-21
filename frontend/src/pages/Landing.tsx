/**
 * Главная страница «НЕвыезд» — публичный лендинг выездного мероприятия.
 *
 * Перенесено из макета Figma Make (выгрузка лежала в design/). Макет был свёрстан
 * на Tailwind, у нас обычный CSS: разметка повторяет макет, а утилитарные классы
 * заменены на классы из index.css. Декоративные слои (свечения, ленты, искры)
 * перенесены из макета обычным CSS.
 *
 * AI: шрифт Proxima Nova платный, его файлы в репозиторий не кладём — подключён
 * бесплатный аналог Montserrat (main.tsx). Google Fonts из макета не используем:
 * тесты и e2e не должны ходить в интернет.
 *
 * AI: форма заявки пока ничего не отправляет — по нажатию просто показывает блок
 * «Начало положено». Когда появится API заявок, submit заменить на запрос.
 */
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

function ArrowUpRight({ className = 'icon' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      <path
        d="M7 17 17 7M8 7h9v9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  )
}

function Icon({ children, className = 'icon' }: { children: ReactNode; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      {children}
    </svg>
  )
}

function Logo() {
  return (
    <a className="logo" href="#top" aria-label="НЕвыезд — на главную">
      <img alt="НЕвыезд" height="210" src="/nevyezd-logo.png" width="947" />
    </a>
  )
}

const STEPS = [
  { number: '01', title: 'Подай заявку', text: 'Заполни короткую анкету и расскажи немного о себе.' },
  { number: '02', title: 'Дождись решения', text: 'Статус заявки появится в личном кабинете.' },
  { number: '03', title: 'Найди свою команду', text: 'После распределения увидишь участников и куратора.' },
  { number: '04', title: 'Поехали', text: 'Получай оргинформацию и готовься к главному уикенду.' },
]

const STATS = [
  { value: '2', label: 'дня вне привычного' },
  { value: '8', label: 'команд с кураторами' },
  { value: '∞', label: 'историй после', large: true },
]

const PARTICIPANTS = ['АМ', 'ИК', 'СВ']

const MOBILE_LINKS = [
  ['О выезде', '#about'],
  ['Как всё устроено', '#journey'],
  ['Подать заявку', '#application'],
]

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const submitApplication = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
  }

  return (
    <div className="page" id="top">
      <header className="site-header">
        <div className="header-inner">
          <Logo />

          <nav className="site-nav" aria-label="Разделы страницы">
            <a className="nav-link" href="#about">О выезде</a>
            <a className="nav-link" href="#journey">Как всё устроено</a>
            <a className="nav-link" href="#application">Подать заявку</a>
          </nav>

          <div className="header-actions">
            <a className="btn-cta" href="#application">
              Подать заявку
              <ArrowUpRight className="icon icon-sm" />
            </a>
          </div>

          <button
            aria-expanded={menuOpen}
            aria-label="Открыть меню"
            className="menu-toggle"
            onClick={() => setMenuOpen((value) => !value)}
            type="button"
          >
            <span className={'menu-lines' + (menuOpen ? ' is-open' : '')} aria-hidden="true">
              <span />
              <span />
            </span>
          </button>
        </div>

        {menuOpen && (
          <nav className="mobile-nav" aria-label="Мобильное меню">
            {MOBILE_LINKS.map(([label, href]) => (
              <a href={href} key={href} onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
          </nav>
        )}
      </header>

      <main>
        <section className="hero">
          <div className="hero-glow" aria-hidden="true" />
          <div className="mystic-flame" aria-hidden="true" />
          <div className="energy-ribbons" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="hero-void" aria-hidden="true">
            <div className="mythic-fire">
              <span />
              <span />
              <span />
            </div>
            <div className="ember-field" />
          </div>

          <div className="hero-grid">
            <div className="hero-main">
              <div className="hero-kicker">
                <span className="hero-kicker-line" />
                <span>Студенческий выезд</span>
              </div>

              <h1 className="hero-title" aria-label="НЕвыезд">
                <span className="hero-title-ne">НЕ</span>
                <span className="hero-title-rest">выезд</span>
              </h1>

              <div className="hero-bottom">
                <p className="hero-lead">Ночь, которую ты точно запомнишь.</p>
              </div>
            </div>

            <div className="hero-side">
              <div className="hero-card">
                <div className="hero-card-top">
                  <span className="chip">Набор открыт</span>
                  <span className="chip-dot" aria-hidden="true" />
                </div>
                <div className="hero-facts">
                  <div className="hero-fact">
                    <Icon className="icon hero-fact-icon">
                      <path
                        d="M7 3v3m10-3v3M4.5 9h15M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="1.7"
                      />
                    </Icon>
                    <p className="hero-fact-label">Когда</p>
                    <p className="hero-fact-value">24–25 окт</p>
                  </div>
                  <div className="hero-fact">
                    <Icon className="icon hero-fact-icon">
                      <path
                        d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"
                        stroke="currentColor"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                      <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.7" />
                    </Icon>
                    <p className="hero-fact-label">Где</p>
                    <p className="hero-fact-value">ДООЛ «Чайка»</p>
                  </div>
                </div>
                <div className="hero-seats">
                  <div>
                    <p className="seats-label">Количество участников</p>
                    <p className="seats-value">Ограничено</p>
                  </div>
                  <div className="avatars">
                    {PARTICIPANTS.map((initials) => (
                      <span className="avatar" key={initials}>{initials}</span>
                    ))}
                    <span className="avatar avatar-plus">+</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="scroll-row">
            <span>Листай дальше</span>
            <span className="scroll-line" aria-hidden="true" />
            <span>2026</span>
          </div>
        </section>

        <section className="section about" id="about">
          <div className="signal-lines" aria-hidden="true" />
          <div className="section-wisp" aria-hidden="true" />
          <div className="section-sparks" aria-hidden="true" />
          <div className="orbital-accent" aria-hidden="true" />

          <div className="section-inner">
            <div className="about-grid">
              <p className="section-kicker">Это больше, чем поездка</p>
              <div>
                <h2 className="about-title">
                  Один уикенд.
                  <br />
                  <span className="about-title-dim">Десятки новых связей.</span>
                </h2>
                <p className="about-text">
                  НЕвыезд — пространство эмоций и свободы. Два дня драйва, адреналина, ночной свободы и нежного утра.
                </p>
              </div>
            </div>

            <div className="stats">
              {STATS.map((stat) => (
                <div className="stat" key={stat.label}>
                  <p className={'stat-value' + (stat.large ? ' stat-value-lg' : '')}>{stat.value}</p>
                  <p className="stat-label">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section journey" id="journey">
          <div className="ambient-glow" aria-hidden="true" />
          <div className="flame-blur" aria-hidden="true" />
          <div className="section-sparks section-sparks-flip" aria-hidden="true" />
          <div className="orbital-accent" aria-hidden="true" />

          <div className="section-inner">
            <div className="journey-head">
              <div>
                <p className="section-kicker">Твой путь</p>
                <h2 className="journey-title">От заявки до выезда</h2>
              </div>
              <p className="journey-lead">
                Весь процесс — в одном месте. Никаких потерянных писем и бесконечных таблиц.
              </p>
            </div>

            <div className="journey-grid">
              {STEPS.map((step) => (
                <article className="journey-item" key={step.number}>
                  <div className="journey-top">
                    <span className="journey-number">/ {step.number}</span>
                    <span className="journey-dot" aria-hidden="true" />
                  </div>
                  <h3 className="journey-item-title">{step.title}</h3>
                  <p className="journey-item-text">{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="cta" id="application">
          <div className="cta-watermark" aria-hidden="true">НЕ</div>
          <div className="dark-fire" aria-hidden="true" />
          <div className="dark-ribbons" aria-hidden="true" />
          <div className="dark-sparks" aria-hidden="true" />
          <div className="orbital-accent orbital-accent-dark" aria-hidden="true" />

          <div className="section-inner cta-grid">
            <div>
              <p className="cta-kicker">Приём заявок до 10 октября</p>
              <h2 className="cta-title">
                Не оставайся
                <br />
                дома.
              </h2>
              <p className="cta-text">
                Выезд только для совершеннолетних участников.
              </p>
            </div>

            {submitted ? (
              <div className="cta-success">
                <span className="success-icon">
                  <Icon className="icon">
                    <path
                      d="m5 12 4 4L19 6"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                    />
                  </Icon>
                </span>
                <div>
                  <h3>Начало положено</h3>
                  <p>Мы получили твои данные — скоро свяжемся с тобой.</p>
                </div>
              </div>
            ) : (
              <form className="cta-form" onSubmit={submitApplication}>
                <div className="form-grid">
                  <label className="form-field">
                    <span>Как тебя зовут</span>
                    <input name="name" placeholder="Имя и фамилия" required type="text" />
                  </label>
                  <label className="form-field">
                    <span>Электронная почта</span>
                    <input name="email" placeholder="name@example.com" required type="email" />
                  </label>
                </div>
                <label className="form-field form-field-wide">
                  <span>Образовательная программа</span>
                  <input name="program" placeholder="Например, Дизайн" required type="text" />
                </label>
                <div className="form-bottom">
                  <p className="form-legal">
                    Нажимая кнопку, ты соглашаешься с обработкой персональных данных.
                  </p>
                  <button className="btn-cta" type="submit">
                    Начать анкету
                    <ArrowUpRight className="icon icon-sm" />
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div>
            <Logo />
            <p className="footer-note">Сделано студентами для студентов.</p>
          </div>
          <div className="footer-contacts">
            <a
              className="footer-tg"
              href="https://t.me/neviezd"
              rel="noreferrer"
              target="_blank"
            >
              Продолжим знакомство в Telegram
              <ArrowUpRight className="icon icon-sm" />
            </a>
            <span className="footer-copy">© 2026 НЕвыезд</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
