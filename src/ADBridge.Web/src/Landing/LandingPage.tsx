// Главная страница платформы с описанием, примерами рекламы и призывами к действию.
import { useEffect, useRef } from 'react'
import { ArrowRight, ArrowUpRight, Check, CircleHelp, Radio, ShieldCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { t, useLocale } from '../Localization/LanguageSettings'
import PlacementExamples from './PlacementExamples'
import LandingFaq from './LandingFaq'

export function LandingPage() {
  useLocale()
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    const sections = main.current?.querySelectorAll('[data-reveal]')
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-revealed')
        observer.unobserve(entry.target)
      }
    }, { threshold: 0.12 })

    sections?.forEach(section => observer.observe(section))
    return () => observer.disconnect()
  }, [])

  return <main className="landing" ref={main}>
    <section className="hero container" id="about">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" />{t("МАРКЕТПЛЕЙС РЕКЛАМНЫХ РАЗМЕЩЕНИЙ")}</div>
        <h1>{t("Реклама,")}<br />{t("которая находит")}<br /><span>{t("своё место.")}</span></h1>
        <p className="hero-text">{t("Найдите площадку для рекламы, опубликуйте своё предложение или заведите заявку с бюджетом и сроками.")}</p>
        <div className="hero-actions"><Link className="button button-red" to="/#examples">{t("Посмотреть примеры ")}<ArrowUpRight size={17} /></Link><Link className="button button-outline" to="/register">{t("Создать аккаунт")}</Link></div>
        <div className="hero-note">{t("Для компаний, частных лиц и подрядчиков")}</div>
      </div>
      <div className="hero-demo" aria-label={t("Демонстрация карточки рекламного размещения")}>
        <div className="demo-head"><strong>{t("Размещение рядом")}</strong><span className="demo-pill"><i />{t("ДЕМО")}</span></div>
        <div className="map-demo"><svg viewBox="0 0 560 300" role="img" aria-label={t("Условная карта с маршрутом рекламы")}><path className="map-road" d="M-10 48 180 108l105-75 95 65 195-55M-20 246 105 175l120 98 97-87 126 45 135-77M74-12l-33 327m133-320L99 310m159-317-63 313m167-315-49 323m168-325-41 325m127-310-69 295"/><path className="map-route" d="M70 214c70-12 73-98 149-92 62 5 71 72 127 58 62-16 92-90 160-96"/><circle className="map-node" cx="70" cy="214" r="9"/><circle className="map-node" cx="219" cy="122" r="9"/><circle className="map-node" cx="346" cy="180" r="9"/><path className="map-pin" d="M442 99c0-20 16-36 36-36s36 16 36 36c0 28-36 68-36 68s-36-40-36-68z"/><circle cx="478" cy="98" r="11" fill="white"/></svg><span className="map-label map-label-one">{t("район")}</span><span className="map-label map-label-two">{t("показ подтверждён")}</span></div>
        <div className="demo-foot"><div><span>{t("Формат")}</span><strong>{t("Городской автобус")}</strong></div><div className="verified"><Check size={16} /><strong>{t("Показ подтверждён")}</strong></div></div>
        <span className="demo-caption">{t("Иллюстрация интерфейса · демо")}</span>
      </div>
      <div className="hero-index"><span>01</span><span className="index-line"/><span>02</span></div>
    </section>
    <div className="value-ribbon container"><span>{t("Выбирают обе стороны")}</span><span>{t("Понятные условия")}</span><span>{t("Подтверждение размещения")}</span></div>
    <section data-reveal className="why section container"><div className="section-heading"><div><div className="eyebrow">{t("ПРОСТО И ПРОЗРАЧНО")}</div><h2>{t("Почему выбирают ")}<span>{t("нас")}</span></h2></div><p>{t("В одном аккаунте можно представить свою площадку и подготовить заявку на рекламу.")}</p></div><div className="benefit-grid">
      <article className="benefit"><div className="benefit-icon"><Sparkles /></div><span>01</span><h3>{t("Две стороны — одна площадка")}</h3><p>{t("Рекламодатель ищет место, а автор или владелец площадки может представить своё.")}</p></article>
      <article className="benefit"><div className="benefit-icon"><ShieldCheck /></div><span>02</span><h3>{t("Вы сами управляете публикацией")}</h3><p>{t("Обновляйте описание и цену или снимайте площадку с публикации.")}</p></article>
      <article className="benefit"><div className="benefit-icon"><Radio /></div><span>03</span><h3>{t("Понятный старт")}</h3><p>{t("Создайте аккаунт и подготовьте рабочее пространство для своей стороны.")}</p></article>
      <article className="benefit"><div className="benefit-icon"><CircleHelp /></div><span>04</span><h3>{t("Подходит разным командам")}</h3><p>{t("Компании, частные лица и подрядчики используют один тип обычного аккаунта.")}</p></article>
    </div></section>
    <PlacementExamples />
    <section data-reveal className="how section container" id="how"><div className="section-heading"><div><div className="eyebrow">{t("ПОНЯТНЫЙ ПРОЦЕСС")}</div><h2>{t("Как это ")}<span>{t("работает")}</span></h2></div><p>{t("После входа доступны каталог площадок и личный список рекламных заявок.")}</p></div><div className="steps-grid"><article><span>01</span><h3>{t("Создайте аккаунт")}</h3><p>{t("Зарегистрируйтесь по имени, email и паролю.")}</p></article><article><span>02</span><h3>{t("Откройте каталог")}</h3><p>{t("Найдите площадку по названию, городу и формату или опубликуйте свою.")}</p></article><article><span>03</span><h3>{t("Создайте заявку")}</h3><p>{t("Запишите задачу, бюджет и даты размещения.")}</p></article></div><Link className="button button-red how-cta" to="/register">{t("Перейти к регистрации ")}<ArrowRight size={16}/></Link></section>
    <LandingFaq />
    <section data-reveal className="cta-section container"><div className="cta-box"><div className="cta-spark"><Sparkles /></div><div className="eyebrow">{t("ВАШ СЛЕДУЮЩИЙ ШАГ")}</div><h2>{t("Начните с рабочего")}<br/>{t("пространства.")}</h2><Link className="button button-light" to="/register">{t("Создать аккаунт ")}<ArrowUpRight size={17}/></Link></div></section>
  </main>
}
