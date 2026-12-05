/**
 * Страница полной анкеты участника.
 *
 * Открывается по `#apply` с главной: из шапки, нижнего блока заявки и мобильного
 * меню. Фон повторяет первый экран лендинга (пламя, звёзды, ленты), но закреплён
 * за вьюпортом — анкета прокручивается поверх него.
 */
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Icon } from '../components/Icons.tsx'
import Logo from '../components/Logo.tsx'

type ApplicationPageProps = {
  onHome: () => void
  onApplied: (participantLogin: string) => void
}

export default function ApplicationPage({ onHome, onApplied }: ApplicationPageProps) {
  const [health, setHealth] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // AI: ref срабатывает раньше перерисовки. Двойной клик или Enter до disabled
  // не должны отправить вторую заявку — состояние isSubmitting для этого медленное.
  const submittingRef = useRef(false)

  const submitApplication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current) {
      return
    }
    submittingRef.current = true
    setError(null)
    setIsSubmitting(true)

    const form = event.currentTarget
    const formData = new FormData(form)
    const participantPassword = String(formData.get('participantPassword') ?? '')
    const confirmation = String(formData.get('participantPasswordConfirm') ?? '')
    if (participantPassword.length < 8) {
      setError('Пароль для личного кабинета должен быть не короче 8 символов.')
      submittingRef.current = false
      setIsSubmitting(false)
      return
    }
    if (participantPassword !== confirmation) {
      setError('Пароли для личного кабинета не совпадают.')
      submittingRef.current = false
      setIsSubmitting(false)
      return
    }

    const payload = {
      fullName: formData.get('fullName'),
      birthDate: formData.get('birthDate'),
      age: Number(formData.get('age')),
      course: formData.get('course'),
      telegram: formData.get('telegram'),
      vk: formData.get('vk') || null,
      organizations: formData.get('organizations') || null,
      source: formData.get('source') || null,
      motivation: formData.get('motivation'),
      facts: formData.get('facts'),
      meme: formData.get('meme') || null,
      visited: formData.get('visited'),
      fee: formData.get('fee'),
      health: formData.get('health'),
      healthDetails: formData.get('healthDetails') || null,
      participantPassword,
      consentSchool: formData.get('consentSchool') === 'on',
      consentResponsibility: formData.get('consentResponsibility') === 'on',
      consentRefund: formData.get('consentRefund') === 'on',
    }

    try {
      const response = await fetch('/api/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        // AI: 422 — ошибки валидации полей, показываем общую подсказку. Остальные
        // коды — общая фраза, чтобы внутренние детали сервера не попали на экран.
        if (response.status === 422) {
          throw new Error('Проверьте заполнение полей анкеты и попробуйте снова.')
        }
        throw new Error('Не удалось отправить заявку. Попробуйте ещё раз.')
      }

      const body = (await response.json()) as { participant_login?: unknown }
      setSubmitted(true)
      onApplied(
        typeof body.participant_login === 'string' ? body.participant_login : '',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Произошла ошибка при отправке')
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <div className="apply-page" id="apply-top">
      <div aria-hidden="true" className="apply-bg">
        <div className="hero-glow apply-glow" />
        <div className="mystic-flame apply-mystic" />
        <div className="energy-ribbons apply-ribbons">
          <span />
          <span />
          <span />
        </div>
        <div className="hero-void apply-void">
          <div className="mythic-fire">
            <span />
            <span />
            <span />
          </div>
          <div className="ember-field" />
        </div>
      </div>

      <div className="apply-shell">
        <header className="apply-header">
          <Logo />
          <a
            className="apply-home-link"
            href="#top"
            onClick={(event) => {
              event.preventDefault()
              onHome()
            }}
          >
            На главную
          </a>
        </header>

        <main className="apply-main">
          <div className="apply-intro">
            <p className="section-kicker">Заявка участника</p>
            <h1 className="apply-title">
              Расскажи
              <br />
              <span>о себе.</span>
            </h1>
            <p className="apply-lead">
              Это займёт несколько минут. Организаторы прочитают ответы и свяжутся
              с тобой.
            </p>
            <p className="apply-note">Поля со звёздочкой обязательны.</p>
          </div>

          {error && (
            <div className="apply-error" role="alert" style={{ color: '#ff6b6b', marginBottom: '1.5rem', fontWeight: 500 }}>
              {error}
            </div>
          )}

          {submitted ? (
            <div className="apply-success" role="status">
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
                <h2>Анкета заполнена</h2>
                <p>Спасибо! Мы получили твою анкету и свяжемся с тобой.</p>
              </div>
              <button className="btn-cta" onClick={onHome} type="button">
                На главную
                <ArrowUpRight className="icon icon-sm" />
              </button>
            </div>
          ) : (
            <form aria-label="Анкета участника" className="apply-form" onSubmit={submitApplication}>
              <section className="apply-section" aria-labelledby="apply-personal">
                <div className="apply-section-head">
                  <span className="apply-section-number">01</span>
                  <div>
                    <h2 id="apply-personal">Личные данные</h2>
                    <p>Как тебя найти и на какой курс ты переходишь.</p>
                  </div>
                </div>

                <div className="apply-grid">
                  <label className="apply-field apply-field-wide">
                    <span>ФИО <em>*</em></span>
                    <input
                      name="fullName"
                      placeholder="Иванов Иван Иванович"
                      required
                      type="text"
                    />
                  </label>

                  <label className="apply-field">
                    <span>Дата рождения <em>*</em></span>
                    <input name="birthDate" required type="date" />
                  </label>

                  <label className="apply-field">
                    <span>Количество полных лет на момент выезда <em>*</em></span>
                    <input
                      max="99"
                      min="18"
                      name="age"
                      placeholder="18"
                      required
                      type="number"
                    />
                  </label>

                  <label className="apply-field">
                    <span>Курс и направление <em>*</em></span>
                    <input
                      name="course"
                      placeholder="Например, 22Ю1"
                      required
                      type="text"
                    />
                  </label>

                  <label className="apply-field">
                    <span>Ссылка на аккаунт в ТГ <em>*</em></span>
                    <input
                      name="telegram"
                      placeholder="https://t.me/..."
                      required
                      type="url"
                    />
                  </label>

                  <label className="apply-field">
                    <span>Ссылка на страницу в ВК</span>
                    <input name="vk" placeholder="https://vk.com/..." type="url" />
                  </label>

                  <label className="apply-field apply-field-wide">
                    <span>В каких студенческих организациях (клубах) ты состоишь?</span>
                    <input
                      name="organizations"
                      placeholder="Названия клубов или «нет»"
                      type="text"
                    />
                  </label>
                </div>
              </section>

              <section className="apply-section" aria-labelledby="apply-about">
                <div className="apply-section-head">
                  <span className="apply-section-number">02</span>
                  <div>
                    <h2 id="apply-about">О тебе</h2>
                    <p>Чем живешь, что любишь и зачем тебе этот выезд.</p>
                  </div>
                </div>

                <div className="apply-grid">
                  <label className="apply-field apply-field-wide">
                    <span>Откуда ты узнал про НЕвыезд?</span>
                    <input
                      name="source"
                      placeholder="Telegram, друзья, ВК, другое"
                      type="text"
                    />
                  </label>

                  <label className="apply-field apply-field-wide">
                    <span>Почему ты хочешь поехать на НЕвыезд? Что ожидаешь от него? <em>*</em></span>
                    <textarea
                      name="motivation"
                      placeholder="Расскажи своими словами"
                      required
                      rows={5}
                    />
                  </label>

                  <label className="apply-field apply-field-wide">
                    <span>Три необычных факта о тебе, которые не написаны в паспорте и дипломе <em>*</em></span>
                    <textarea
                      name="facts"
                      placeholder="Можно списком"
                      required
                      rows={5}
                    />
                  </label>

                  <label className="apply-field">
                    <span>Какой твой любимый мем?</span>
                    <input name="meme" placeholder="Ссылка или описание" type="text" />
                  </label>
                </div>
              </section>

              <section className="apply-section" aria-labelledby="apply-experience">
                <div className="apply-section-head">
                  <span className="apply-section-number">03</span>
                  <div>
                    <h2 id="apply-experience">Опыт и участие</h2>
                    <p>Пара вопросов, чтобы понимать твой настрой.</p>
                  </div>
                </div>

                <fieldset className="apply-fieldset">
                  <legend>Был(а) ли ты уже на НЕвыезде? <em>*</em></legend>
                  <div className="apply-choices">
                    <label className="apply-choice">
                      <input name="visited" required type="radio" value="yes" />
                      <span>Да</span>
                    </label>
                    <label className="apply-choice">
                      <input name="visited" required type="radio" value="no" />
                      <span>Нет</span>
                    </label>
                  </div>
                </fieldset>

                <fieldset className="apply-fieldset">
                  <legend>Готов(а) ли ты внести организационный взнос? <em>*</em></legend>
                  <div className="apply-choices">
                    <label className="apply-choice">
                      <input name="fee" required type="radio" value="yes" />
                      <span>Да</span>
                    </label>
                    <label className="apply-choice">
                      <input name="fee" required type="radio" value="no" />
                      <span>Нет</span>
                    </label>
                  </div>
                </fieldset>
              </section>

              <section className="apply-section" aria-labelledby="apply-health">
                <div className="apply-section-head">
                  <span className="apply-section-number">04</span>
                  <div>
                    <h2 id="apply-health">Здоровье</h2>
                    <p>То, что важно знать организаторам заранее.</p>
                  </div>
                </div>

                <fieldset className="apply-fieldset">
                  <legend>
                    Есть ли у тебя хронические заболевания, аллергии или особенности
                    здоровья, о которых важно знать организаторам? <em>*</em>
                  </legend>
                  <p className="apply-help">
                    Если да, напиши о них в пункте «Другое».
                  </p>
                  <div className="apply-choices">
                    <label className="apply-choice">
                      <input
                        checked={health === 'no'}
                        name="health"
                        onChange={() => setHealth('no')}
                        required
                        type="radio"
                        value="no"
                      />
                      <span>Нет</span>
                    </label>
                    <label className="apply-choice">
                      <input
                        checked={health === 'yes'}
                        name="health"
                        onChange={() => setHealth('yes')}
                        required
                        type="radio"
                        value="yes"
                      />
                      <span>Да</span>
                    </label>
                  </div>

                  {health === 'yes' && (
                    <label className="apply-field apply-other-field">
                      <span>Другое <em>*</em></span>
                      <textarea
                        name="healthDetails"
                        placeholder="Аллергии, хронические заболевания, ограничения"
                        required
                        rows={4}
                      />
                    </label>
                  )}
                </fieldset>
              </section>

              <section className="apply-section" aria-labelledby="apply-password">
                <div className="apply-section-head">
                  <span className="apply-section-number">05</span>
                  <div>
                    <h2 id="apply-password">Доступ к личному кабинету</h2>
                    <p>
                      После отправки анкеты для тебя автоматически создастся личный кабинет.
                      Сохрани пароль, чтобы в дальнейшем входить в него и отслеживать статус своей заявки.
                    </p>
                  </div>
                </div>
                <div className="apply-grid">
                  <label className="apply-field">
                    <span>Пароль <em>*</em></span>
                    <input
                      autoComplete="new-password"
                      maxLength={1024}
                      minLength={8}
                      name="participantPassword"
                      required
                      type={showPasswords ? 'text' : 'password'}
                    />
                  </label>
                  <label className="apply-field">
                    <span>Повтори пароль <em>*</em></span>
                    <input
                      autoComplete="new-password"
                      maxLength={1024}
                      minLength={8}
                      name="participantPasswordConfirm"
                      required
                      type={showPasswords ? 'text' : 'password'}
                    />
                  </label>
                </div>
                <button
                  className="dashboard-page-button"
                  onClick={() => setShowPasswords((value) => !value)}
                  type="button"
                >
                  {showPasswords ? 'Скрыть пароли' : 'Показать пароли'}
                </button>
              </section>

              <section className="apply-section" aria-labelledby="apply-consents">
                <div className="apply-section-head">
                  <span className="apply-section-number">06</span>
                  <div>
                    <h2 id="apply-consents">Согласия</h2>
                    <p>Без них мы не сможем взять тебя на выезд.</p>
                  </div>
                </div>

                <div className="apply-consents">
                  <label className="apply-check">
                    <input name="consentSchool" required type="checkbox" />
                    <span>
                      Я понимаю, что НЕвыезд официально не имеет отношения к НИУ ВШЭ —
                      Нижний Новгород, что означает, что любое упоминание в соцсетях
                      или символика Вышки во время проведения мероприятия на территории
                      базы запрещены.
                    </span>
                  </label>

                  <label className="apply-check">
                    <input name="consentResponsibility" required type="checkbox" />
                    <span>
                      Я согласен(а) полностью нести ответственность за себя и свои
                      действия во время проведения мероприятия на территории базы.
                      Ответственность за свою жизнь и здоровье полностью беру на себя.
                      Подтверждаю свое совершеннолетие и полную дееспособность.
                    </span>
                  </label>

                  <label className="apply-check">
                    <input name="consentRefund" required type="checkbox" />
                    <span>
                      Если ты сообщаешь о пропуске выезда после оговоренной даты,
                      денежные средства за поездку возврату не подлежат.
                    </span>
                  </label>
                </div>
              </section>

              <div className="apply-submit">
                <p className="apply-legal">
                  Нажимая кнопку, ты подтверждаешь, что ответы заполнены верно.
                </p>
                <button className="btn-cta apply-submit-button" disabled={isSubmitting} type="submit">
                  {isSubmitting ? 'Отправка...' : 'Отправить заявку'}
                  <ArrowUpRight className="icon icon-sm" />
                </button>
              </div>
            </form>
          )}
        </main>

        <footer className="site-footer apply-footer">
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
    </div>
  )
}
