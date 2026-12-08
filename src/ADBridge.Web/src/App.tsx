import { createContext, useContext, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, Check, CircleHelp, LockKeyhole, Menu, Radio, ShieldCheck, Sparkles, X } from 'lucide-react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/$/, '')

type User = { name: string; email: string; isAdmin: boolean }
type CurrentUser = { authenticated: boolean; user: User | null }
type AuthContextValue = {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}
const AuthContext = createContext<AuthContextValue | null>(null)

let csrfToken: string | null = null
async function loadCsrfToken() {
  const response = await fetch(`${apiBaseUrl}/api/auth/csrf`, { credentials: 'include' })
  if (!response.ok) throw new Error('Не удалось подготовить защиту запроса. Обновите страницу.')
  const body = await response.json() as { token?: string }
  if (!body.token) throw new Error('Сервер не вернул CSRF-токен.')
  csrfToken = body.token
}
async function authRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    if (!csrfToken) await loadCsrfToken()
    headers.set('X-CSRF-TOKEN', csrfToken!)
  }
  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, method, headers, credentials: 'include' })
  if (response.status === 204) {
    if (path === '/api/auth/logout') { try { await loadCsrfToken() } catch { csrfToken = null } }
    return undefined as T
  }
  const body = await response.json().catch(() => null) as { message?: string; errors?: Record<string, string[]> } | null
  if (!response.ok) {
    const details = body?.errors ? Object.values(body.errors).flat().join(' ') : ''
    throw new Error(body?.message || details || 'Не удалось выполнить запрос.')
  }
  if (path === '/api/auth/login' || path === '/api/auth/register') { try { await loadCsrfToken() } catch { csrfToken = null } }
  return body as T
}

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    void Promise.all([loadCsrfToken(), authRequest<CurrentUser>('/api/auth/me')])
      .then(([, current]) => { if (active) setUser(current.user) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const value: AuthContextValue = {
    user,
    loading,
    async login(email, password) {
      const current = await authRequest<CurrentUser>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
      setUser(current.user)
    },
    async register(name, email, password) {
      const current = await authRequest<CurrentUser>('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) })
      setUser(current.user)
    },
    async logout() {
      await authRequest('/api/auth/logout', { method: 'POST' })
      setUser(null)
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}

function ScrollToHash() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0)
      return
    }
    const timer = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 80)
    return () => window.clearTimeout(timer)
  }, [pathname, hash])
  return null
}

function Header() {
  const { user, loading, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  const closeMenu = () => setMenuOpen(false)
  const signOut = async () => { await logout(); closeMenu(); navigate('/') }
  return <header className="header"><div className="container header-inner">
    <Link className="brand" to="/" aria-label="ADBridge — главная" onClick={closeMenu}><span className="brand-mark">A<span>.</span></span><span>ADBRIDGE</span></Link>
    <button className="menu-toggle" aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
    <nav className={menuOpen ? 'nav nav-open' : 'nav'}>
      <Link to="/#about" onClick={closeMenu}>О платформе</Link>
      <Link to="/#examples" onClick={closeMenu}>Примеры</Link>
      <Link to="/#how" onClick={closeMenu}>Как это работает</Link>
      {!loading && user && <Link to="/app" onClick={closeMenu}>Рабочая главная</Link>}
      {!loading && user && <Link to="/account" onClick={closeMenu}>Личный кабинет</Link>}
      {!loading && user?.isAdmin && <Link to="/admin" onClick={closeMenu}>Админка</Link>}
      {!loading && !user && <Link className="nav-auth-link" to="/login" onClick={closeMenu}>Войти</Link>}
      {!loading && !user && <Link className="nav-auth-link" to="/register" onClick={closeMenu}>Регистрация</Link>}
      {!loading && !user && <Link className="button button-red nav-cta" to="/#examples" onClick={closeMenu}>Посмотреть примеры <ArrowUpRight size={15} /></Link>}
      {!loading && user && <button className="nav-logout" onClick={() => void signOut()}>Выйти</button>}
    </nav>
  </div></header>
}

function Home() {
  return <main>
    <section className="hero container" id="about">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" />МАРКЕТПЛЕЙС РЕКЛАМНЫХ РАЗМЕЩЕНИЙ</div>
        <h1>Реклама,<br />которая находит<br /><span>своё место.</span></h1>
        <p className="hero-text">Соединяем компании с авторами и владельцами рекламных площадок. Выбирайте размещение, договаривайтесь и подтверждайте результат в одном месте.</p>
        <div className="hero-actions"><Link className="button button-red" to="/#examples">Посмотреть примеры <ArrowUpRight size={17} /></Link><Link className="button button-outline" to="/register">Создать аккаунт</Link></div>
        <div className="hero-note">Для компаний, частных лиц и подрядчиков</div>
      </div>
      <div className="hero-demo" aria-label="Демонстрация карточки рекламного размещения">
        <div className="demo-head"><strong>Размещение рядом</strong><span className="demo-pill"><i />ДЕМО</span></div>
        <div className="map-demo"><svg viewBox="0 0 560 300" role="img" aria-label="Условная карта с маршрутом рекламы"><path className="map-road" d="M-10 48 180 108l105-75 95 65 195-55M-20 246 105 175l120 98 97-87 126 45 135-77M74-12l-33 327m133-320L99 310m159-317-63 313m167-315-49 323m168-325-41 325m127-310-69 295"/><path className="map-route" d="M70 214c70-12 73-98 149-92 62 5 71 72 127 58 62-16 92-90 160-96"/><circle className="map-node" cx="70" cy="214" r="9"/><circle className="map-node" cx="219" cy="122" r="9"/><circle className="map-node" cx="346" cy="180" r="9"/><path className="map-pin" d="M442 99c0-20 16-36 36-36s36 16 36 36c0 28-36 68-36 68s-36-40-36-68z"/><circle cx="478" cy="98" r="11" fill="white"/></svg><span className="map-label map-label-one">район</span><span className="map-label map-label-two">показ подтверждён</span></div>
        <div className="demo-foot"><div><span>Формат</span><strong>Городской автобус</strong></div><div className="verified"><Check size={16} /><strong>Показ подтверждён</strong></div></div>
        <span className="demo-caption">Иллюстрация интерфейса · демо</span>
      </div>
      <div className="hero-index"><span>01</span><span className="index-line"/><span>02</span></div>
    </section>
    <div className="value-ribbon container"><span>Выбирают обе стороны</span><span>Понятные условия</span><span>Подтверждение размещения</span></div>
    <section className="why section container"><div className="section-heading"><div><div className="eyebrow">ПРОСТО И ПРОЗРАЧНО</div><h2>Почему выбирают <span>нас</span></h2></div><p>ADBridge помогает договориться о размещении, а затем зафиксировать результат.</p></div><div className="benefit-grid">
      <article className="benefit"><div className="benefit-icon"><Sparkles /></div><span>01</span><h3>Две стороны — одна площадка</h3><p>Рекламодатель ищет место, а автор или владелец площадки может представить своё.</p></article>
      <article className="benefit"><div className="benefit-icon"><ShieldCheck /></div><span>02</span><h3>Результат подтверждается</h3><p>Способ подтверждения зависит от формата: маршрут, материалы или статистика.</p></article>
      <article className="benefit"><div className="benefit-icon"><Radio /></div><span>03</span><h3>Понятный старт</h3><p>Создайте аккаунт и подготовьте рабочее пространство для своей стороны.</p></article>
      <article className="benefit"><div className="benefit-icon"><CircleHelp /></div><span>04</span><h3>Подходит разным командам</h3><p>Компании, частные лица и подрядчики используют один тип обычного аккаунта.</p></article>
    </div></section>
    <section className="examples-section" id="examples"><div className="container examples-inner"><div className="section-heading"><div><div className="eyebrow">ГДЕ МОЖЕТ ПОЯВИТЬСЯ РЕКЛАМА</div><h2>Примеры <span>размещения</span></h2></div><p>Демонстрационные карточки показывают, как может выглядеть размещение. Данные и статистика вымышлены.</p></div><div className="example-grid">
      <article className="example-card"><div className="example-visual"><img src="/images/example-creator.svg" alt="Демонстрационная интеграция блогера в посте"/><span className="example-number">01</span><span className="example-demo">ДЕМО</span></div><div className="example-content"><div className="example-meta"><span>БЛОГЕР · LIFESTYLE</span><span>АЛМАТЫ</span></div><h3>Истории о городе от @anna.makes</h3><p>«Нашла любимый кофе рядом с домом — забегайте в Qala Coffee на Абая».</p><div className="example-stats"><div><span>Формат</span><strong>Пост + сторис</strong></div><div><span>Охват, демо</span><strong>18 400</strong></div><div><span>Результат</span><strong><Check size={14}/> Публикация</strong></div></div></div></article>
      <article className="example-card"><div className="example-visual"><img src="/images/example-bus.svg" alt="Демонстрационное размещение рекламы на городском автобусе"/><span className="example-number">02</span><span className="example-demo">ДЕМО</span></div><div className="example-content"><div className="example-meta"><span>ГОРОДСКОЙ ТРАНСПОРТ</span><span>АЛМАТЫ</span></div><h3>Город в движении с Qala Coffee</h3><p>Брендированная сторона автобуса на маршруте через центр города.</p><div className="example-stats"><div><span>Маршрут, демо</span><strong>№ 12 · Абая — Медеу</strong></div><div><span>Период</span><strong>14 дней</strong></div><div><span>Результат</span><strong><Check size={14}/> Маршрут</strong></div></div></div></article>
    </div></div></section>
    <section className="how section container" id="how"><div className="section-heading"><div><div className="eyebrow">ПОНЯТНЫЙ ПРОЦЕСС</div><h2>Как это <span>работает</span></h2></div><p>Сейчас доступна основа аккаунтов и рабочих страниц. Инструменты размещения будут добавляться постепенно.</p></div><div className="steps-grid"><article><span>01</span><h3>Создайте аккаунт</h3><p>Зарегистрируйтесь по имени, email и паролю.</p></article><article><span>02</span><h3>Подготовьте задачу</h3><p>Определите нужный формат и аудиторию.</p></article><article><span>03</span><h3>Подтвердите результат</h3><p>На следующих этапах появятся заявки и сделки.</p></article></div><Link className="button button-red how-cta" to="/register">Перейти к регистрации <ArrowRight size={16}/></Link></section>
    <section className="faq-section" id="faq"><div className="container faq-inner"><div><div className="eyebrow">КОРОТКО О ГЛАВНОМ</div><h2>Часто задаваемые <span>вопросы</span></h2><p>ADBridge развивается поэтапно. Сейчас можно посмотреть примеры и создать аккаунт.</p></div><div className="faq-list"><details><summary>Кому подходит обычный аккаунт?</summary><p>Компаниям, частным лицам и подрядчикам — для всех используется один тип аккаунта.</p></details><details><summary>Можно ли уже публиковать площадки?</summary><p>Каталог и создание заявок запланированы на следующие этапы проекта.</p></details><details><summary>Примеры размещений настоящие?</summary><p>Нет. Все названия, охваты, маршруты и суммы на этой странице — демонстрационные.</p></details></div></div></section>
    <section className="cta-section container"><div className="cta-box"><div className="cta-spark"><Sparkles /></div><div className="eyebrow">ВАШ СЛЕДУЮЩИЙ ШАГ</div><h2>Начните с рабочего<br/>пространства.</h2><Link className="button button-light" to="/register">Создать аккаунт <ArrowUpRight size={17}/></Link><span className="cta-decoration">A.</span></div></section>
  </main>
}

function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}
function AdminRoute() {
  const { user, loading } = useAuth()
  if (loading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={{ from: { pathname: '/admin' } }} />
  if (!user.isAdmin) return <AccessDenied />
  return <AdminPage />
}
function LoadingPage() { return <main className="simple-page container"><div className="loading-mark"><span/></div><p>Загружаем рабочее пространство…</p></main> }
function AccessDenied() { return <main className="simple-page container"><span className="eyebrow">403 / НЕДОСТАТОЧНО ПРАВ</span><h1>Доступ закрыт.</h1><p>Административная панель доступна только аккаунтам с ролью Admin.</p><Link className="button button-red" to="/app">Перейти в рабочую главную <ArrowRight size={16}/></Link></main> }

function AuthLayout({ children, eyebrow, title, text }: { children: ReactNode; eyebrow: string; title: string; text: string }) {
  return <main className="auth-page container"><div className="auth-aside"><div className="eyebrow"><span className="eyebrow-dot"/>{eyebrow}</div><h1>{title}</h1><p>{text}</p><div className="auth-aside-note"><LockKeyhole size={16}/> Защищённая сессия с сохранением входа</div></div><div className="auth-panel">{children}</div></main>
}
function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setBusy(true)
    const data = new FormData(event.currentTarget)
    try {
      await login(String(data.get('email')), String(data.get('password')))
      const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
      navigate(from || '/app', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось войти.') }
    finally { setBusy(false) }
  }
  return <AuthLayout eyebrow="С ВОЗВРАЩЕНИЕМ" title="Войти в аккаунт." text="Рабочее пространство ADBridge для рекламодателей и владельцев площадок."><form className="auth-form" onSubmit={onSubmit}><h2>Вход</h2><label>Email<input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></label><label>Пароль<input name="password" type="password" autoComplete="current-password" required placeholder="Ваш пароль"/></label>{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-red form-submit" disabled={busy}>{busy ? 'Входим…' : 'Войти'} <ArrowRight size={16}/></button><p className="form-foot">Нет аккаунта? <Link to="/register">Зарегистрироваться</Link></p></form></AuthLayout>
}
function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setBusy(true)
    const data = new FormData(event.currentTarget)
    try {
      await register(String(data.get('name')), String(data.get('email')), String(data.get('password')))
      navigate('/app', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось создать аккаунт.') }
    finally { setBusy(false) }
  }
  return <AuthLayout eyebrow="ОДИН АККАУНТ ДЛЯ ВСЕХ" title="Создайте аккаунт." text="Для компаний, частных лиц и подрядчиков. Зарегистрируйтесь, чтобы открыть рабочее пространство."><form className="auth-form" onSubmit={onSubmit}><h2>Регистрация</h2><label>Имя<input name="name" type="text" autoComplete="name" minLength={2} maxLength={80} required placeholder="Как к вам обращаться"/></label><label>Email<input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></label><label>Пароль<input name="password" type="password" autoComplete="new-password" minLength={8} required placeholder="Не менее 8 символов, с цифрой"/></label>{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-red form-submit" disabled={busy}>{busy ? 'Создаём аккаунт…' : 'Зарегистрироваться'} <ArrowRight size={16}/></button><p className="form-foot">Уже есть аккаунт? <Link to="/login">Войти</Link></p></form></AuthLayout>
}

function WorkspacePage() {
  const { user } = useAuth()
  return <main className="workspace container"><div className="workspace-intro"><div className="eyebrow"><span className="eyebrow-dot"/>РАБОЧЕЕ ПРОСТРАНСТВО</div><h1>Добро пожаловать,<br/><span>{user?.name}.</span></h1><p>Здесь появятся ваши размещения и заявки по мере развития платформы.</p></div><div className="workspace-cards"><Link to="/account"><span>ПРОФИЛЬ</span><h2>Личный кабинет</h2><p>Имя, email и данные вашего аккаунта.</p><ArrowUpRight/></Link><Link to="/#examples"><span>ФОРМАТЫ</span><h2>Примеры размещения</h2><p>Посмотрите демонстрации рекламы у блогеров и на транспорте.</p><ArrowUpRight/></Link></div><div className="workspace-status"><Check size={18}/><div><strong>Аккаунт активен</strong><span>Обычный аккаунт ADBridge</span></div></div></main>
}
function AccountPage() {
  const { user } = useAuth()
  return <main className="account-page container"><div className="eyebrow"><span className="eyebrow-dot"/>ЛИЧНЫЙ КАБИНЕТ</div><h1>Данные <span>аккаунта.</span></h1><section className="account-card"><div className="account-avatar">{user?.name.slice(0, 1).toLocaleUpperCase()}</div><div><span>Имя</span><strong>{user?.name}</strong></div><div><span>Email</span><strong>{user?.email}</strong></div><div><span>Тип аккаунта</span><strong>Обычный аккаунт</strong></div></section><Link className="back-link" to="/app">← В рабочую главную</Link></main>
}
function AdminPage() {
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  useEffect(() => { void authRequest('/api/admin/health').then(() => setStatus('ok')).catch(() => setStatus('error')) }, [])
  return <main className="workspace container"><div className="eyebrow"><span className="eyebrow-dot"/>ADMIN / СЛУЖЕБНАЯ СТРАНИЦА</div><h1>Панель <span>администратора.</span></h1><p>Каркас раздела готов. Управление каталогом и пользователями добавится позже.</p><div className={`admin-status admin-${status}`}><ShieldCheck/><div><strong>{status === 'ok' ? 'Доступ подтверждён' : status === 'error' ? 'Сервер не подтвердил доступ' : 'Проверяем роль Admin…'}</strong><span>Проверка выполняется API по роли Admin.</span></div></div></main>
}
function NotFound() { return <main className="simple-page container"><div className="eyebrow">404 / СТРАНИЦА НЕ НАЙДЕНА</div><h1>Кажется,<br/><span>мы свернули.</span></h1><Link className="button button-red" to="/">На главную <ArrowRight size={16}/></Link></main> }

export default function App() {
  return <AuthProvider><ScrollToHash/><Header/><Routes>
    <Route path="/" element={<Home/>}/>
    <Route path="/bloggers" element={<Navigate to="/#examples" replace/>}/>
    <Route path="/transport" element={<Navigate to="/#examples" replace/>}/>
    <Route path="/login" element={<LoginPage/>}/>
    <Route path="/register" element={<RegisterPage/>}/>
    <Route element={<ProtectedRoute/>}><Route path="/app" element={<WorkspacePage/>}/><Route path="/account" element={<AccountPage/>}/></Route>
    <Route path="/admin" element={<AdminRoute/>}/>
    <Route path="*" element={<NotFound/>}/>
  </Routes><footer className="footer"><div className="container footer-inner"><Link className="brand" to="/"><span className="brand-mark">A<span>.</span></span><span>ADBRIDGE</span></Link><span>Площадка для идей и размещений.</span><span>© ADBridge, 2026</span></div></footer></AuthProvider>
}
