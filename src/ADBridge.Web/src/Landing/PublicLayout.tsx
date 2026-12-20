// Публичная шапка, навигация, переключатели языка и темы, подвал.
import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Menu, X } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { t, useLocale, LanguageToggle } from '../Localization/LanguageSettings'
import { ThemeToggle } from '../Appearance/AppearanceSettings'
import { useAuth } from '../Authentication/AuthContext'
import Brand from '../Components/Brand'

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

export function PublicLayout() {
  useLocale()
  return <><Header /><Outlet /><Footer /></>
}
