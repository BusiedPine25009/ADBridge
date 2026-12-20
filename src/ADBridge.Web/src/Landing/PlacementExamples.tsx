// Контролы и карточки автоматической карусели рекламных примеров.
import { t, useLocale } from '../Localization/LanguageSettings'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react'

const examples = [
  {
    image: 'example-banner.jpg',
    get alt() { return t("Красный рекламный баннер с чашкой кофе на городской улице") },
    get title() { return t("Рекламный баннер") },
    get description() { return t("Печатный баннер Qala Coffee на оживлённом перекрёстке.") },
  },
  {
    image: 'example-bus.jpg',
    get alt() { return t("Городской автобус в Алматы с жёлто-красной рекламой бургеров Bun Dash") },
    get title() { return t("Городской автобус") },
    get description() { return t("Бургерная Bun Dash разместила рекламу на борту автобуса в Алматы.") },
  },
  {
    image: 'example-screen.jpg',
    get alt() { return t("Смартфон Nova X1 на фиолетовом цифровом экране над входом") },
    get title() { return t("Цифровой экран") },
    get description() { return t("На экране у городской площади показывают рекламу смартфона Nova X1.") },
  },
  {
    image: 'example-facade.jpg',
    get alt() { return t("Две модели в верхней одежде на фасадном баннере Forma 26") },
    get title() { return t("Фасад здания") },
    get description() { return t("Forma 26 представила коллекцию одежды на фасаде вдоль пешеходной улицы.") },
  },
  {
    image: 'example-stop.jpg',
    get alt() { return t("Афиша приключенческого фильма Last Tide в остановочном павильоне") },
    get title() { return t("Остановка") },
    get description() { return t("В остановочном павильоне разместили световую афишу фильма Last Tide.") },
  },
  {
    image: 'example-car.jpg',
    get alt() { return t("Белый фургон с бирюзовой рекламой службы доставки Jet Parcel") },
    get title() { return t("Брендированный автомобиль") },
    get description() { return t("Служба доставки Jet Parcel разместила свою рекламу на городском фургоне.") },
  },
]

function middlePosition(position: number, loop: number) {
  return loop + ((position % loop) + loop) % loop
}

export default function PlacementExamples() {
  useLocale()
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLUListElement>(null)
  const loopWidth = useRef(0)
  const resumeAfter = useRef(0)
  const [paused, setPaused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useLayoutEffect(() => {
    const scroller = viewport.current!
    const cards = track.current!
    if (reducedMotion) {
      loopWidth.current = 0
      return
    }

    const measure = () => {
      const first = cards.children[0].getBoundingClientRect()
      const nextSet = cards.children[examples.length].getBoundingClientRect()
      const width = nextSet.left - first.left
      if (width <= 0 || width === loopWidth.current) return
      const previous = loopWidth.current
      const progress = previous > 0 ? (scroller.scrollLeft % previous) / previous : 0
      loopWidth.current = width
      scroller.scrollLeft = width * (1 + progress)
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [reducedMotion])

  useEffect(() => {
    if (paused || reducedMotion) return
    const scroller = viewport.current!
    const strip = scroller.parentElement!
    let frame = 0
    let last: number | undefined
    let remainder = 0
    let inView = false
    let hovering = window.matchMedia('(hover: hover)').matches && strip.matches(':hover')
    let touching = false

    const advance = (time: number) => {
      const elapsed = Math.min(time - (last ?? time), 34)
      last = time
      const loop = loopWidth.current
      if (loop && !hovering && !touching && !strip.querySelector(':focus-visible') && time >= resumeAfter.current) {
        const distance = remainder + elapsed * 0.032
        const pixels = Math.floor(distance)
        remainder = distance - pixels
        if (pixels > 0) {
          const next = scroller.scrollLeft + pixels
          // The surrounding copies give us an identical position on either side of the seam.
          scroller.scrollLeft = next < loop || next >= 2 * loop ? middlePosition(next, loop) : next
        }
      }
      frame = requestAnimationFrame(advance)
    }

    const schedule = () => {
      cancelAnimationFrame(frame)
      last = undefined
      if (inView && !document.hidden) frame = requestAnimationFrame(advance)
    }

    const enter = (event: PointerEvent) => { if (event.pointerType === 'mouse') hovering = true }
    const leave = () => { hovering = false }
    const touchStart = () => { touching = true }
    const touchEnd = (event: TouchEvent) => {
      if (event.touches.length) return
      touching = false
      resumeAfter.current = performance.now() + 1500
    }
    const wheel = (event: WheelEvent) => {
      if (event.deltaX || event.shiftKey) resumeAfter.current = performance.now() + 1000
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      schedule()
    })
    observer.observe(scroller)
    document.addEventListener('visibilitychange', schedule)
    strip.addEventListener('pointerenter', enter)
    strip.addEventListener('pointerleave', leave)
    scroller.addEventListener('touchstart', touchStart, { passive: true })
    scroller.addEventListener('touchend', touchEnd, { passive: true })
    scroller.addEventListener('touchcancel', touchEnd, { passive: true })
    scroller.addEventListener('wheel', wheel, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('visibilitychange', schedule)
      strip.removeEventListener('pointerenter', enter)
      strip.removeEventListener('pointerleave', leave)
      scroller.removeEventListener('touchstart', touchStart)
      scroller.removeEventListener('touchend', touchEnd)
      scroller.removeEventListener('touchcancel', touchEnd)
      scroller.removeEventListener('wheel', wheel)
    }
  }, [paused, reducedMotion])

  const move = (direction: -1 | 1) => {
    const scroller = viewport.current!
    const cards = track.current!
    const stride = cards.children[1].getBoundingClientRect().left - cards.children[0].getBoundingClientRect().left
    const loop = loopWidth.current
    const start = loop ? middlePosition(scroller.scrollLeft, loop) : scroller.scrollLeft
    const position = start / stride
    const index = direction > 0 ? Math.floor(position + 0.03) + 1 : Math.ceil(position - 0.03) - 1
    resumeAfter.current = performance.now() + 1200
    if (loop && start !== scroller.scrollLeft) scroller.scrollLeft = start
    scroller.scrollTo({ left: index * stride, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  const sets = reducedMotion ? [0] : [-1, 0, 1]
  return (
    <section className="examples-section" id="examples" aria-labelledby="examples-title">
      <div className="container">
        <div className="section-heading placement-heading">
          <div>
            <div className="eyebrow">{t("ГДЕ МОЖЕТ ПОЯВИТЬСЯ РЕКЛАМА")}</div>
            <h2 id="examples-title">{t("Примеры ")}<span>{t("размещения")}</span></h2>
          </div>
        </div>
        <div className="placement-strip">
          <div className="placement-controls">
            {!reducedMotion && (
              <button type="button" onClick={() => setPaused(!paused)}>
                {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
                {paused ? t("Продолжить") : t("Пауза")}
              </button>
            )}
            <button type="button" onClick={() => move(-1)} aria-label={t("Предыдущий пример")}>
              <ArrowLeft size={19} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => move(1)} aria-label={t("Следующий пример")}>
              <ArrowRight size={19} aria-hidden="true" />
            </button>
          </div>
          <div
            className="placement-viewport"
            role="region"
            aria-label={t("Лента примеров размещения")}
            tabIndex={0}
            ref={viewport}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              move(event.key === 'ArrowLeft' ? -1 : 1)
            }}
          >
            <ul className="placement-track" role="list" ref={track}>
              {sets.flatMap(set => examples.map(example => (
                <li className="placement-card" key={set + example.image} aria-hidden={set !== 0 || undefined}>
                  <img src={'/images/' + example.image} alt={set === 0 ? example.alt : ''} decoding="async" />
                  <div className="placement-card-copy">
                    <span>{t("ДЕМО")}</span>
                    <h3>{example.title}</h3>
                    <p>{example.description}</p>
                  </div>
                </li>
              )))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
