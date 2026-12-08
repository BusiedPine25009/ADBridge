import { useEffect, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, Check, Menu, Sparkles, X } from 'lucide-react'
import { Link, NavLink, Route, Routes } from 'react-router-dom'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/$/, '')

type Health = { status: string; service: string; timestamp: string }

function useApiHealth() {
  const [state, setState] = useState<'checking' | 'online' | 'offline'>('checking')
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiBaseUrl}/api/health`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('API error')
        const health = await response.json() as Health
        setState(health.status === 'ok' ? 'online' : 'offline')
      })
      .catch(error => { if (error.name !== 'AbortError') setState('offline') })
    return () => controller.abort()
  }, [])
  return state
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  return <header className="header"><div className="container header-inner">
    <Link className="brand" to="/" aria-label="ADBridge — главная"><span className="brand-mark">A<span>.</span></span><span>ADBRIDGE</span></Link>
    <button className="menu-toggle" aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
    <nav className={menuOpen ? 'nav nav-open' : 'nav'}>
      <NavLink to="/bloggers" onClick={() => setMenuOpen(false)}>У блогеров</NavLink>
      <NavLink to="/transport" onClick={() => setMenuOpen(false)}>На транспорте</NavLink>
      <a href="#how" onClick={() => setMenuOpen(false)}>Как это работает</a>
      <a className="button button-dark nav-cta" href="mailto:hello@adbridge.ru">Обсудить проект <ArrowUpRight size={15} /></a>
    </nav>
  </div></header>
}

function ApiBadge() {
  const state = useApiHealth()
  const text = state === 'online' ? 'Сервис работает' : state === 'checking' ? 'Связываемся с API' : 'API пока недоступен'
  return <span className={`api-badge api-${state}`}><span className="api-dot" />{text}</span>
}

function Home() {
  return <>
    <main>
      <section className="hero container">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" />ПЛАТФОРМА ДЛЯ РЕКЛАМЫ В РЕАЛЬНОМ МИРЕ</div>
          <h1>Реклама, которая<br />встречает <span>людей.</span></h1>
          <p className="hero-text">Объединяем бренды и рекламные площадки — у блогеров и на городском транспорте. Найдите подходящий формат и запустите кампанию проще.</p>
          <div className="hero-actions"><a className="button button-red" href="mailto:hello@adbridge.ru">Обсудить размещение <ArrowUpRight size={17} /></a><a className="text-link" href="#formats">Выбрать формат <ArrowDown size={15} /></a></div>
          <div className="hero-status"><ApiBadge /><span className="status-divider" />Первый шаг — знакомство с платформой</div>
        </div>
        <div className="hero-art" aria-label="Иллюстрация двух рекламных форматов">
          <div className="art-stamp"><span>MEDIA</span><span>MEETS</span><span>PEOPLE</span><i>↘</i></div>
          <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
          <div className="phone"><div className="phone-speaker" /><div className="phone-top"><span>● ● ●</span><span>12:08</span></div><div className="creator-image"><div className="sun"/><div className="person-head"/><div className="person-body"/><span className="creator-label">@anna.makes</span></div><div className="phone-copy"><span className="tiny-red">ПАРТНЁРСКИЙ ПОСТ</span><strong>Истории, которым<br />доверяют.</strong><span className="phone-reaction">♡ 2 486　↗ 318</span></div></div>
          <div className="bus-card"><div className="bus-label">ГОРОД — ТВОЯ СЦЕНА</div><div className="bus-window"><span/><span/><span/></div><div className="bus-body"><span className="bus-logo">move<br />your<br />world.</span><span className="bus-wheel wheel-a"/><span className="bus-wheel wheel-b"/><i>↗</i></div><div className="bus-route">МАРШРУТ № 7　·　АЛМАТЫ</div></div>
          <span className="art-note note-top">ЦИФРОВОЙ ОХВАТ</span><span className="art-note note-bottom">ГОРОДСКИЕ МАРШРУТЫ</span><span className="plus plus-a">+</span><span className="plus plus-b">+</span>
        </div>
        <div className="hero-index"><span>01</span><span className="index-line"/><span>02</span></div>
      </section>
      <section className="ticker" aria-label="Форматы рекламы"><div className="ticker-track">ВНИМАНИЕ В ДВИЖЕНИИ <span>✳</span> СИЛА РЕКОМЕНДАЦИИ <span>✳</span> ГОРОДСКОЙ ОХВАТ <span>✳</span> ВНИМАНИЕ В ДВИЖЕНИИ <span>✳</span> СИЛА РЕКОМЕНДАЦИИ <span>✳</span> ГОРОДСКОЙ ОХВАТ <span>✳</span></div></section>
      <section className="formats section container" id="formats">
        <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" />ДВА ПУТИ К АУДИТОРИИ</div><h2>Выберите, где<br />встретиться.</h2></div><p>Разные форматы — одна задача: сделать контакт с брендом естественным и запоминающимся.</p></div>
        <div className="format-grid">
          <Link className="format-card creator-card" to="/bloggers"><div className="card-top"><span>01 / КОНТЕНТ И СООБЩЕСТВА</span><span className="round-arrow"><ArrowUpRight /></span></div><div className="creator-avatar"><span>А</span><i>✳</i></div><div className="card-bottom"><div><span className="card-kicker">БЛОГЕРЫ</span><h3>Рекомендации,<br />которым верят.</h3></div><span className="card-desc">Нативная реклама у авторов, которых уже слушают.</span></div></Link>
          <Link className="format-card transit-card" to="/transport"><div className="card-top"><span>02 / ГОРОД И ДВИЖЕНИЕ</span><span className="round-arrow"><ArrowUpRight /></span></div><div className="transit-lines"><span className="line line-a"/><span className="line line-b"/><span className="line line-c"/><span className="line-caption">МАРШРУТ 04</span></div><div className="card-bottom"><div><span className="card-kicker">ТРАНСПОРТ</span><h3>Ваш бренд.<br />Весь город.</h3></div><span className="card-desc">Реклама на городском транспорте — в потоке жизни.</span></div></Link>
        </div>
      </section>
      <section className="how section" id="how"><div className="container how-inner"><div><div className="eyebrow"><span className="eyebrow-line" />ПОНЯТНЫЙ СТАРТ</div><h2>От идеи до<br /><span>размещения.</span></h2></div><div className="steps"><div className="step"><span>01</span><div><h3>Расскажите о задаче</h3><p>Опишите бренд, аудиторию и цель кампании.</p></div><Check /></div><div className="step"><span>02</span><div><h3>Выберите формат</h3><p>Блогеры или транспорт — начните с подходящего канала.</p></div><Check /></div><div className="step"><span>03</span><div><h3>Обсудите детали</h3><p>Свяжитесь с нами, чтобы подготовить первый запуск.</p></div><Check /></div></div></div></section>
      <section className="cta-section container"><div className="cta-box"><div className="cta-spark"><Sparkles /></div><div className="eyebrow">ВАШ СЛЕДУЮЩИЙ ШАГ</div><h2>Давайте запустим<br />что-то заметное.</h2><a className="button button-light" href="mailto:hello@adbridge.ru">Связаться с нами <ArrowUpRight size={17} /></a><span className="cta-decoration">A.</span></div></section>
    </main>
  </>
}

const details = {
  bloggers: { label: 'ФОРМАТ 01', title: 'У блогеров', accent: 'Рекомендации, которым доверяют.', body: 'Нативные интеграции помогают рассказать о продукте голосом автора, которому доверяет его сообщество.', bullets: ['Подберите автора по теме и аудитории', 'Обсудите формат и содержание интеграции', 'Запустите кампанию с понятной целью'] },
  transport: { label: 'ФОРМАТ 02', title: 'На транспорте', accent: 'Ваш бренд — в движении.', body: 'Размещайте рекламу на городском транспорте и встречайте аудиторию на привычных маршрутах.', bullets: ['Выберите тип транспорта и город', 'Определите маршрут и период размещения', 'Расскажите о бренде всему городу'] },
}
function FormatPage({ kind }: { kind: keyof typeof details }) {
  const item = details[kind]
  return <main className="detail-page container"><div className="eyebrow"><span className="eyebrow-line" />{item.label}</div><h1>{item.title}<br /><span>{item.accent}</span></h1><p>{item.body}</p><div className="detail-list">{item.bullets.map((bullet, i) => <div key={bullet}><span>0{i + 1}</span><strong>{bullet}</strong><Check /></div>)}</div><a className="button button-red" href="mailto:hello@adbridge.ru">Обсудить размещение <ArrowRight size={17} /></a><Link className="back-link" to="/">← На главную</Link></main>
}
function NotFound() { return <main className="detail-page container"><div className="eyebrow">404 / СТРАНИЦА НЕ НАЙДЕНА</div><h1>Кажется,<br /><span>мы свернули.</span></h1><Link className="button button-red" to="/">Вернуться на главную <ArrowRight size={17} /></Link></main> }

export default function App() {
  return <><Header /><Routes><Route path="/" element={<Home />} /><Route path="/bloggers" element={<FormatPage kind="bloggers" />} /><Route path="/transport" element={<FormatPage kind="transport" />} /><Route path="*" element={<NotFound />} /></Routes><footer className="footer"><div className="container footer-inner"><Link className="brand" to="/"><span className="brand-mark">A<span>.</span></span><span>ADBRIDGE</span></Link><span>Реклама, которая встречает людей.</span><span>© ADBridge, 2026</span></div></footer></>
}
