/**
 * Секция «Фотоархив» на главной странице: видео и кадры с прошлых выездов.
 *
 * Живёт перед формой заявки, открывается по якорю `#gallery`. Лайтбокс
 * закрывается по Escape, кнопке или клику мимо фотографии.
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight } from '../components/Icons.tsx'

const PHOTOS = [
  {
    src: '/gallery/01-game.webp',
    alt: 'Участники собрались вокруг стола во время командной игры',
    caption: 'Первые испытания',
    number: '01',
  },
  {
    src: '/gallery/02-friends.webp',
    alt: 'Две участницы фотографируются на фоне символики НЕвыезда',
    caption: 'Свои люди',
    number: '02',
  },
  {
    src: '/gallery/03-room.webp',
    alt: 'Компания участников отдыхает вместе в комнате',
    caption: 'Между событиями',
    number: '03',
  },
  {
    src: '/gallery/04-toast.webp',
    alt: 'Участники поднимают стаканы во время вечерней встречи',
    caption: 'За эту ночь',
    number: '04',
  },
  {
    src: '/gallery/05-quest.webp',
    alt: 'Команда решает задание за столом',
    caption: 'Внутри игры',
    number: '05',
  },
  {
    src: '/gallery/06-together.webp',
    alt: 'Большая компания участников фотографируется вместе',
    caption: 'Вместе',
    number: '06',
  },
  {
    src: '/gallery/07-everyone.webp',
    alt: 'Участники НЕвыезда собрались вместе во дворе',
    caption: 'Точка сбора',
    number: '07',
  },
]

export default function GallerySection() {
  const [selectedPhoto, setSelectedPhoto] = useState<number | null>(null)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedPhoto(null)
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  useEffect(() => {
    if (selectedPhoto === null) return

    const html = document.documentElement
    const body = document.body
    const previousHtmlOverflow = html.style.overflow
    const previousBodyOverflow = body.style.overflow
    const previousPaddingRight = body.style.paddingRight
    const scrollbarWidth = window.innerWidth - html.clientWidth

    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    if (html.clientWidth > 0 && scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`
    }

    return () => {
      html.style.overflow = previousHtmlOverflow
      body.style.overflow = previousBodyOverflow
      body.style.paddingRight = previousPaddingRight
    }
  }, [selectedPhoto])

  return (
    <section className="section gallery-section" id="gallery">
      <div aria-hidden="true" className="gallery-ambient" />
      <div aria-hidden="true" className="mystic-flame gallery-flame" />
      <div aria-hidden="true" className="hero-glow gallery-hero-glow" />
      <div aria-hidden="true" className="orbital-accent gallery-hero-orbit" />
      <div aria-hidden="true" className="section-sparks gallery-hero-sparks" />
      <div aria-hidden="true" className="ember-field gallery-ember" />
      <div aria-hidden="true" className="signal-lines gallery-lines" />
      <div aria-hidden="true" className="section-wisp gallery-wisp" />
      <div aria-hidden="true" className="orbital-accent gallery-orbit" />

      <div className="section-inner">
        <div className="gallery-intro">
          <div className="gallery-intro-copy">
            <p className="section-kicker">Фотоархив</p>
            <h2 className="gallery-title">
              Моменты,
              <br />
              <span className="gallery-title-accent">которые</span>
              <br />
              остаются.
            </h2>
            <p className="gallery-lead">
              Здесь не позируют для идеального кадра. Здесь знакомятся, смеются,
              проходят испытания и проживают ту самую ночь.
            </p>
          </div>

          <div className="gallery-video">
            <video
              aria-label="Видео с НЕвыезда"
              autoPlay
              loop
              muted
              playsInline
              poster="/gallery/moments-video-poster.webp"
              preload="auto"
            >
              <source src="/gallery/moments-video.mp4" type="video/mp4" />
              Ваш браузер не поддерживает воспроизведение видео.
            </video>
          </div>
        </div>

        <div className="gallery-grid">
          {PHOTOS.map((photo, index) => (
            <button
              aria-label={`Открыть фотографию: ${photo.caption}`}
              className="gallery-card"
              key={photo.src}
              onClick={() => setSelectedPhoto(index)}
              type="button"
            >
              <img alt={photo.alt} className="gallery-card-img" loading="lazy" src={photo.src} />
              <span aria-hidden="true" className="gallery-card-shade" />
              <span className="gallery-card-caption">
                <span>
                  <span className="gallery-card-number">/ {photo.number}</span>
                  <span className="gallery-card-title">{photo.caption}</span>
                </span>
                <ArrowUpRight className="icon gallery-card-arrow" />
              </span>
            </button>
          ))}
        </div>
      </div>

      {selectedPhoto !== null &&
        createPortal(
          <div
            aria-label="Просмотр фотографии"
            aria-modal="true"
            className="gallery-lightbox"
            onClick={() => setSelectedPhoto(null)}
            role="dialog"
          >
            <button
              aria-label="Закрыть фотографию"
              className="gallery-lightbox-close"
              onClick={() => setSelectedPhoto(null)}
              type="button"
            >
              ×
            </button>
            <figure onClick={(event) => event.stopPropagation()}>
              <img alt={PHOTOS[selectedPhoto].alt} src={PHOTOS[selectedPhoto].src} />
              <figcaption>
                <span className="gallery-lightbox-caption">{PHOTOS[selectedPhoto].caption}</span>
                <span className="gallery-lightbox-number">/ {PHOTOS[selectedPhoto].number}</span>
              </figcaption>
            </figure>
          </div>,
          document.body,
        )}
    </section>
  )
}
