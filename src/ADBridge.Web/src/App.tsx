import { AdminOverview, AdminUsers, AdminUserDetail, AdminReports, AdminPublications, AdminDeals, AdminAudit } from './AdminPages'
import { MyReportsPage } from './Reports'
import { ProfilePage } from './ProfilePage'
import { NotificationsPage, OpenRequestPage, OpenRequestsPage, SubscriptionsPage } from './Marketplace'
import ChatsPage from './ChatsPage'
import { DealPage } from './DealPage'
import TrashPage from './TrashPage'
import { DealsPage, OfferEditor, OffersPage } from './TradingPages'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, Check, CircleHelp, LockKeyhole, Menu, Radio, ShieldCheck, Sparkles, X } from 'lucide-react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

import { AppearancePage, ThemeToggle } from './Appearance'
import { LanguageToggle, t, useLocale, localizeError } from './i18n'
import { AdminSupport, MySupport, NewSupport, PublicSupport, SupportDetail } from './SupportPages'
import Brand from './Brand'
import PlacementExamples from './PlacementExamples'
import LandingFaq from './LandingFaq'
import { CatalogPage, RecordDetail, RecordEditor, RequestsPage } from './WorkspaceRecords'
import WorkLayout from './WorkLayout'
import type { WorkspaceUser } from './WorkLayout'
import WorkspaceOverview from './WorkspaceOverview'
import PlacementMatches from './PlacementMatches'
import { LinkedPhone, PhoneCodeForm } from './PhoneForms'
import { apiRequest } from './api'

type User = WorkspaceUser
type CurrentUser = { authenticated: boolean; user: User | null }
type AuthContextValue = {
  user: User | null
  loading: boolean
  restrictedMessage: string
  login: (identifier: string, password: string, byPhone?: boolean) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  updateProfile: (profile: Pick<User, 'name' | 'avatarId'>) => void
  refreshUser: () => Promise<void>
}
const AuthContext = createContext<AuthContextValue | null>(null)

function AuthProvider({ children }: { children: ReactNode }) {
  useLocale()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [restrictedMessage, setRestrictedMessage] = useState('')
  useEffect(() => {
    function restricted(event: Event) {
      setRestrictedMessage((event as CustomEvent<string>).detail)
      setUser(null)
    }
    window.addEventListener('adbridge:restricted', restricted)
    return () => window.removeEventListener('adbridge:restricted', restricted)
  }, [])
  useEffect(() => {
    let active = true
    void apiRequest<CurrentUser>('/api/auth/me')
      .then(current => { if (active) setUser(current.user) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const value: AuthContextValue = {
    user,
    loading,
    restrictedMessage,
    async login(identifier, password, byPhone) {
      const endpoint = byPhone ? '/api/auth/phone/login' : '/api/auth/login'
      const body = byPhone ? { number: identifier, password } : { email: identifier, password }
      const current = await apiRequest<CurrentUser>(endpoint, { method: 'POST', body: JSON.stringify(body) })
      setUser(current.user)
      setRestrictedMessage('')
    },
    async register(name, email, password) {
      const current = await apiRequest<CurrentUser>('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) })
      setUser(current.user)
    },
    async refreshUser() {
      const current = await apiRequest<CurrentUser>('/api/auth/me')
      setUser(current.user)
    },
    updateProfile(profile) { setUser(current => current ? { ...current, ...profile } : current) },
    async logout() {
      await apiRequest('/api/auth/logout', { method: 'POST' })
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
  useLocale()
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0)
      return
    }
    const timer = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 80)
    return () => window.clearTimeout(timer)
  }, [pathname, hash])
  return null
}

const publicLinks = [
  { to: '/#about', get label() { return t("О платформе") } },
  { to: '/#examples', get label() { return t("Примеры") } },
  { to: '/#how', get label() { return t("Как это работает") } },
]
function Footer() {
  useLocale()
  const { user, loading } = useAuth()
  return <footer className="site-footer">
    <div className="container">
      <div className="site-footer-grid">
        <div className="site-footer-brand">
          <Brand to="/" aria-label={t("ADBridge — главная")} />
          <p>{t("Платформа для тех, кто размещает рекламу или предоставляет рекламные площадки.")}</p>
        </div>
        <nav aria-label={t("Платформа")}>
          <h2>{t("Платформа")}</h2>
          {[...publicLinks, { to: '/#faq', label: 'FAQ' }, { to: '/support', label: t("Техническая поддержка") }].map(link => <Link key={link.to} to={link.to}>{link.label}</Link>)}
        </nav>
        {!loading && <nav aria-label={t("Аккаунт")}>
          <h2>{t("Аккаунт")}</h2>
          {user ? <>
            <Link to="/app">{t("Рабочее пространство")}</Link>
          </> : <>
            <Link to="/login">{t("Войти")}</Link>
            <Link to="/register">{t("Регистрация")}</Link>
          </>}
        </nav>}
      </div>
      <p className="site-footer-copyright">© ADBridge, {new Date().getFullYear()}</p>
    </div>
  </footer>
}

function Header() {
  useLocale()
  const { user, loading } = useAuth()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const nav = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeMenu = () => setMenuOpen(false)

  useEffect(() => {
    if (menuOpen) nav.current?.querySelector('a')?.focus()
  }, [menuOpen])

  return <header className="header" onKeyDown={event => {
    if (event.key !== 'Escape' || !menuOpen) return
    closeMenu()
    menuButton.current?.focus()
  }}><div className={'container header-inner' + (user ? ' header-signed-in' : '')}>
    <Brand to="/" aria-label={t("ADBridge — главная")} onClick={closeMenu} />
    <nav ref={nav} id="public-nav" aria-label={t("Основная навигация")} className={menuOpen ? 'nav nav-open' : 'nav'}>
      {publicLinks.map(link => <Link key={link.to} to={link.to} onClick={closeMenu}>{link.label}</Link>)}
      <Link to="/support" onClick={closeMenu}>{t("Помощь и поддержка")}</Link>
      {!loading && !user && <Link className="nav-auth-link" to="/login" onClick={closeMenu}>{t("Войти")}</Link>}
      {!loading && !user && <Link className="nav-auth-link" to="/register" onClick={closeMenu}>{t("Регистрация")}</Link>}
      {!loading && !user && pathname === '/' && <Link className="button button-red nav-cta" to="/#examples" onClick={closeMenu}>{t("Посмотреть примеры ")}<ArrowUpRight size={15} /></Link>}
    </nav>
    <div className="header-actions">
      {user && <Link className="button button-red nav-cta" to="/app" onClick={closeMenu}>{t("Рабочее пространство ")}<ArrowUpRight size={15} aria-hidden="true" />
      </Link>}
      <div className="appearance-switches"><LanguageToggle /><ThemeToggle /></div>
    </div>
    <button ref={menuButton} type="button" className="menu-toggle" aria-controls="public-nav" aria-expanded={menuOpen}
        aria-label={menuOpen ? t("Закрыть меню") : t("Открыть меню")} onClick={() => setMenuOpen(!menuOpen)}>
        {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
    </button>
  </div></header>
}

function Home() {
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

function PublicLayout() {
  useLocale()
  return <><Header /><Outlet /><Footer /></>
}

function ProtectedRoute() {
  useLocale()
  const { user, loading, logout } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <WorkLayout user={user} logout={logout} />
}

function AdminRoute() {
  useLocale()
  const { user, loading, logout } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (user.isAdmin) return <WorkLayout user={user} logout={logout} moderation />
  return <main className="work-page">
    <div className="work-page-heading"><div><h1>{t("Доступ закрыт")}</h1><p>{t("Этот раздел доступен администраторам ADBridge.")}</p></div></div>
    <section className="work-panel work-empty">
      <span className="work-empty-icon"><LockKeyhole size={21} aria-hidden="true" /></span>
      <h2>{t("Недостаточно прав")}</h2>
      <Link className="button button-red" to="/app">{t("Вернуться к обзору ")}<ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  </main>
}

function LoadingPage() {
  useLocale()
  return <main className="simple-page container"><div className="loading-mark" /><p role="status">{t("Загружаем рабочее пространство…")}</p></main>
}

function AuthLayout({ children, eyebrow, title, text }: { children: ReactNode; eyebrow: string; title: string; text: string }) {
  useLocale()
  return <main className="auth-page container"><div className="auth-aside"><div className="eyebrow"><span className="eyebrow-dot"/>{eyebrow}</div><h1>{title}</h1><p>{text}</p><div className="auth-aside-note"><LockKeyhole size={16}/>{t(" Защищённая сессия с сохранением входа")}</div></div><div className="auth-panel">{children}<div className="auth-support"><Link className="work-text-link" to="/support">{t("Помощь и поддержка")}</Link></div></div></main>
}
function LoginPage() {
  useLocale()
  const { login, restrictedMessage } = useAuth()
  const [byPhone, setByPhone] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setBusy(true)
    const data = new FormData(event.currentTarget)
    try {
      await login(String(data.get('identifier')), String(data.get('password')), byPhone)
      const from = (location.state as { from?: { pathname: string; search: string; hash: string } } | null)?.from
      navigate(from ?? '/app', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("Не удалось войти.")) }
    finally { setBusy(false) }
  }
  return <AuthLayout eyebrow={t("С ВОЗВРАЩЕНИЕМ")} title={t("Войти в аккаунт.")} text={t("Рабочее пространство ADBridge для рекламодателей и владельцев площадок.")}><form className="auth-form" onSubmit={onSubmit}><h2>{t("Вход")}</h2>{restrictedMessage && !error && <p className="form-error" role="alert">{localizeError(restrictedMessage)}</p>}
    <button type="button" className="work-text-link" onClick={() => { setByPhone(value => !value); setError('') }}>
      {byPhone ? t("Войти по email") : t("Войти по телефону")}
    </button>
    <label key={String(byPhone)}>{byPhone ? t("Телефон") : 'Email'}
      <input name="identifier" type={byPhone ? 'tel' : 'email'} autoComplete={byPhone ? 'tel' : 'email'}
        maxLength={byPhone ? 40 : 254} required placeholder={byPhone ? '+7 700 000 00 00' : 'you@example.com'} />
    </label><label>{t("Пароль")}<input name="password" type="password" autoComplete="current-password" required placeholder={t("Ваш пароль")}/></label>{error && <div className="form-error" role="alert">{localizeError(error)}</div>}<button className="button button-red form-submit" disabled={busy}>{busy ? t("Входим…") : t("Войти")} <ArrowRight size={16}/></button><p className="form-foot">{t("Нет аккаунта? ")}<Link to="/register">{t("Зарегистрироваться")}</Link></p></form></AuthLayout>
}
function RegisterPage() {
  useLocale()
  const { register, refreshUser } = useAuth()
  const [byPhone, setByPhone] = useState(false)
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setBusy(true)
    const data = new FormData(event.currentTarget)
    try {
      await register(String(data.get('name')), String(data.get('email')), String(data.get('password')))
      navigate('/app', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("Не удалось создать аккаунт.")) }
    finally { setBusy(false) }
  }
  return <AuthLayout eyebrow={t("ОДИН АККАУНТ ДЛЯ ВСЕХ")} title={t("Создайте аккаунт.")} text={t("Для компаний, частных лиц и подрядчиков. Зарегистрируйтесь, чтобы открыть рабочее пространство.")}><button type="button" className="work-text-link auth-method" onClick={() => { setByPhone(value => !value); setError('') }}>
    {byPhone ? t("Регистрация по email") : t("Регистрация по телефону")}
  </button>
  {byPhone ? <PhoneCodeForm registration onVerified={async () => { await refreshUser(); navigate('/app', { replace: true }) }} />
  : <form className="auth-form" onSubmit={onSubmit}><h2>{t("Регистрация")}</h2><label>{t("Имя")}<input name="name" type="text" autoComplete="name" minLength={2} maxLength={80} required placeholder={t("Как к вам обращаться")}/></label><label>Email<input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></label><label>{t("Пароль")}<input name="password" type="password" autoComplete="new-password" minLength={8} required placeholder={t("Не менее 8 символов, с цифрой")}/></label>{error && <div className="form-error" role="alert">{localizeError(error)}</div>}<button className="button button-red form-submit" disabled={busy}>{busy ? t("Создаём аккаунт…") : t("Зарегистрироваться")} <ArrowRight size={16}/></button><p className="form-foot">{t("Уже есть аккаунт? ")}<Link to="/login">{t("Войти")}</Link></p></form>}</AuthLayout>
}

function WorkspacePage() {
  useLocale()
  const { user } = useAuth()
  return user && <WorkspaceOverview user={user} />
}

function AccountPage() {
  useLocale()
  const { user, updateProfile } = useAuth()
  return user && <ProfilePage user={user} onProfileChange={updateProfile} />
}

function AccountSettings() {
  useLocale()
  const { user } = useAuth()
  return user && <main className="work-page">
    <div className="work-page-heading"><h1>{t("Настройки аккаунта")}</h1></div>
    <section className="work-panel deal-panel"><h2>{t("Личные данные")}</h2>
      <dl className="record-values"><div><dt>Email</dt><dd>{user.email || t("Не указан")}</dd></div>
        <div><dt>{t("Роль")}</dt><dd>{user.isAdmin ? t("Администратор") : t("Пользователь")}</dd></div></dl>
      <LinkedPhone />
    </section>
  </main>
}

function SupportLanding() {
  useLocale()
  const { user } = useAuth()
  return <PublicSupport signedIn={!!user} />
}

function NotFound() {
  useLocale()
  return <main className="simple-page container"><div className="eyebrow">{t("404 / СТРАНИЦА НЕ НАЙДЕНА")}</div><h1>{t("Кажется,")}<br/><span>{t("мы свернули.")}</span></h1><Link className="button button-red" to="/">{t("На главную ")}<ArrowRight size={16}/></Link></main> }

export default function App() {
  useLocale()
  return <AuthProvider><ScrollToHash /><Routes>
    <Route element={<PublicLayout />}>
      <Route path="/" element={<Home />} />
      <Route path="/bloggers" element={<Navigate to="/#examples" replace />} />
      <Route path="/transport" element={<Navigate to="/#examples" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/support" element={<SupportLanding />} />
      <Route path="*" element={<NotFound />} />
    </Route>
    <Route element={<ProtectedRoute />}>
      <Route path="/app" element={<WorkspacePage />} />
      <Route path="/account" element={<AccountPage />} />
      <Route path="/account/settings" element={<AccountSettings />} />
      <Route path="/account/appearance" element={<AppearancePage />} />
      <Route path="/open-requests" element={<OpenRequestsPage />} />
      <Route path="/open-requests/:id" element={<OpenRequestPage />} />
      <Route path="/subscriptions" element={<SubscriptionsPage />} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/chats" element={<ChatsPage />} />
      <Route path="/chats/:id" element={<ChatsPage />} />
      <Route path="/catalog" element={<CatalogPage />} />
      <Route path="/catalog/new" element={<RecordEditor kind="placement" />} />
      <Route path="/catalog/:id" element={<RecordDetail kind="placement" key="placement" />} />
      <Route path="/catalog/:id/edit" element={<RecordEditor kind="placement" editing />} />
      <Route path="/requests" element={<RequestsPage />} />
      <Route path="/requests/new" element={<RecordEditor kind="request" />} />
      <Route path="/requests/:id" element={<RecordDetail kind="request" key="request" />} />
      <Route path="/requests/:id/matches" element={<PlacementMatches />} />
      <Route path="/offers" element={<OffersPage />} />
      <Route path="/offers/new" element={<OfferEditor />} />
      <Route path="/deals" element={<DealsPage />} />
      <Route path="/deals/:id" element={<DealPage />} />
      <Route path="/profiles/:id" element={<ProfilePage />} />
      <Route path="/trash" element={<TrashPage />} />
      <Route path="/requests/:id/edit" element={<RecordEditor kind="request" editing />} />
      <Route path="/reports" element={<MyReportsPage />} />
      <Route path="/support/my" element={<MySupport />} />
      <Route path="/support/new" element={<NewSupport />} />
      <Route path="/support/tickets/:id" element={<SupportDetail />} />
    </Route>
    <Route path="/admin" element={<AdminRoute />}>
      <Route index element={<AdminOverview />} />
      <Route path="users" element={<AdminUsers />} />
      <Route path="users/:id" element={<AdminUserDetail />} />
      <Route path="reports" element={<AdminReports />} />
      <Route path="placements" element={<AdminPublications kind="placement" key="placement" />} />
      <Route path="requests" element={<AdminPublications kind="request" key="request" />} />
      <Route path="deals" element={<AdminDeals />} />
      <Route path="audit" element={<AdminAudit />} />
      <Route path="support" element={<AdminSupport />} />
      <Route path="support/:id" element={<SupportDetail admin />} />
    </Route>
  </Routes></AuthProvider>
}
