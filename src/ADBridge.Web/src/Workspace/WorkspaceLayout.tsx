// Постоянная оболочка рабочего пространства и админки: меню, шапка и навигация.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ArrowLeft, Flag, History, Bell, HelpCircle, ChevronDown, ClipboardList, Handshake, LayoutGrid, LogOut, Menu, MessageCircle, Palette, Settings, PanelsTopLeft, Send, ShieldCheck, Megaphone, UsersRound, Trash2, UserRound, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ThemeToggle } from '../Appearance/AppearanceSettings'
import { LanguageToggle, t, useLocale, localizeError } from '../Localization/LanguageSettings'
import Brand from '../Components/Brand'
import Avatar from '../Components/Avatar'
import { useApiData } from '../Api/ApiData'
import TrashNotice from '../Trash/TrashNotice'
import { restoredRecordUrl } from '../Trash/TrashActions'
import type { OutletTrashContext, TrashRecord } from '../Trash/TrashActions'

export type WorkspaceUser = { name: string; email: string; isAdmin: boolean; avatarId: string | null }

const sections = [
  { path: '/app', get label() { return t("Обзор") }, icon: LayoutGrid },
  { path: '/catalog', get label() { return t("Каталог площадок") }, icon: PanelsTopLeft },
  { path: '/requests', get label() { return t("Мои заявки") }, icon: ClipboardList },
  { path: '/open-requests', get label() { return t("Все заявки") }, icon: Megaphone },
  { path: '/subscriptions', get label() { return t("Подписки") }, icon: UsersRound },
  { path: '/offers', get label() { return t("Предложения") }, icon: Send },
  { path: '/chats', get label() { return t("Чаты") }, icon: MessageCircle },
  { path: '/deals', get label() { return t("Сделки") }, icon: Handshake },
  { path: '/reports', get label() { return t("Мои жалобы") }, icon: Flag },
  { path: '/trash', get label() { return t("Корзина") }, icon: Trash2 },
  { path: '/account', get label() { return t("Личный кабинет") }, icon: UserRound },
  { path: '/support/my', get label() { return t("Помощь и поддержка") }, icon: HelpCircle },
]
const adminSection = { path: '/admin', get label() { return t("Админка") }, icon: ShieldCheck }
const adminSections = [
  { path: '/admin', get label() { return t("Обзор") }, icon: LayoutGrid },
  { path: '/admin/users', get label() { return t("Пользователи") }, icon: UsersRound },
  { path: '/admin/reports', get label() { return t("Жалобы") }, icon: Flag },
  { path: '/admin/placements', get label() { return t("Площадки") }, icon: PanelsTopLeft },
  { path: '/admin/requests', get label() { return t("Заявки") }, icon: ClipboardList },
  { path: '/admin/deals', get label() { return t("Сделки") }, icon: Handshake },
  { path: '/admin/audit', get label() { return t("Журнал действий") }, icon: History },
  { path: '/admin/support', get label() { return t("Техподдержка") }, icon: HelpCircle },
]

function pageTitle(pathname: string) {
  const [, section, id, action] = pathname.split('/')
  if (section === 'admin') return adminSections.find(item => item.path === (id ? '/admin/' + id : '/admin'))?.label ?? t("Админка")
  if (section === 'catalog' && id) {
    return id === 'new' ? t("Добавить площадку") : action === 'edit' ? t("Редактировать площадку") : t("Карточка площадки")
  }
  if (section === 'requests' && id) {
    if (action === 'matches') return t("Подбор площадок")
    return id === 'new' ? t("Создать заявку") : action === 'edit' ? t("Редактировать заявку") : t("Карточка заявки")
  }
  if (section === 'support') return t("Помощь и поддержка")
  if (section === 'notifications') return t("Уведомления")
  if (section === 'account' && id === 'appearance') return t("Внешний вид")
  if (section === 'account' && id === 'settings') return t("Настройки аккаунта")
  if (section === 'deals' && id) return t("Карточка сделки")
  if (section === 'profiles') return t("Профиль")
  if (section === 'offers' && id === 'new') return t("Новое предложение")
  return [...sections, adminSection].find(item => item.path === '/' + section)?.label ?? t("Рабочее пространство")
}

function WorkspaceNav({ isAdmin, offerCount, onNavigate, moderation }: { isAdmin: boolean; offerCount: number; onNavigate?: () => void; moderation: boolean }) {
  useLocale()
  const { pathname } = useLocation()
  function link({ path, label, icon: Icon }: typeof sections[number]) {
    return <NavLink key={path} to={path} end={path === '/app' || path === '/admin'} className={path === '/support/my' && pathname.startsWith('/support/') ? 'active' : undefined} onClick={onNavigate}>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
      {path === '/offers' && offerCount > 0 && <span className="work-unread" aria-label={offerCount + t(" ожидают ответа")}>{offerCount}</span>}
    </NavLink>
  }

  if (moderation) return <nav className="work-nav admin-nav" aria-label={t("Административная навигация")}>
    <div className="work-nav-group"><p>{t("Администрирование")}</p>{adminSections.map(link)}</div>
    <div className="work-nav-group"><Link to="/app" onClick={onNavigate}><ArrowLeft size={19} aria-hidden="true" /><span>{t("Рабочее пространство")}</span></Link></div>
  </nav>
  return <nav className="work-nav" aria-label={t("Рабочая навигация")}>
    <div className="work-nav-group">
      <p>{t("Рабочее пространство")}</p>
      {sections.map(link)}
    </div>
    {isAdmin && <div className="work-nav-group">
      <p>{t("Управление")}</p>
      {link(adminSection)}
    </div>}
  </nav>
}

function AccountMenu({ user, logout }: { user: WorkspaceUser; logout: () => Promise<void> }) {
  useLocale()
  const menu = useRef<HTMLDetailsElement>(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (menu.current) menu.current.open = false
  }, [pathname])

  useEffect(() => {
    function clickAway(event: PointerEvent) {
      const element = menu.current
      if (element?.open && event.target instanceof Node && !element.contains(event.target)) element.open = false
    }
    document.addEventListener('pointerdown', clickAway)
    return () => document.removeEventListener('pointerdown', clickAway)
  }, [])

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await logout()
      navigate('/', { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось выйти. Повторите попытку."))
      setBusy(false)
    }
  }

  return <details className="work-account" ref={menu}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
    }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }}>
    <summary aria-label={t("Меню аккаунта")}>
      <Avatar name={user.name} avatarId={user.avatarId} />
      <span className="work-account-name">{user.name}</span>
      <ChevronDown size={15} aria-hidden="true" />
    </summary>
    <div className="work-account-panel">
      <div className="work-account-identity"><strong>{user.name}</strong><span>{user.email}</span></div>
      <Link to="/account" onClick={() => { if (menu.current) menu.current.open = false }}>
        <UserRound size={17} aria-hidden="true" />{t("Личный кабинет")}</Link>
      <Link to="/account/settings"><Settings size={17} aria-hidden="true" />{t("Настройки аккаунта")}</Link>
      <Link to="/account/appearance"><Palette size={17} aria-hidden="true" />{t("Внешний вид")}</Link>
      <Link to="/" className="work-account-public"><ArrowUpRight size={17} aria-hidden="true" />{t("О платформе")}</Link>
      <button type="button" disabled={busy} onClick={() => void signOut()}>
        <LogOut size={17} aria-hidden="true" />{busy ? t("Выходим…") : t("Выйти")}
      </button>
      {error && <p role="alert">{localizeError(error)}</p>}
    </div>
  </details>
}

export default function WorkLayout({ user, logout, moderation = false }: { user: WorkspaceUser; logout: () => Promise<void>; moderation?: boolean }) {
  useLocale()
  const { pathname } = useLocation()
  const pendingOffers = useApiData<{ count: number }>('/api/offers/pending-count', 5000)
  const notifications = useApiData<{ count: number }>('/api/notifications/unread-count', 5000)
  const unread = notifications.state.status === 'ready' ? notifications.state.data.count : 0
  const offerCount = pendingOffers.state.status === 'ready' ? pendingOffers.state.data.count : 0
  const navigate = useNavigate()
  const [notice, setNotice] = useState<{ record: TrashRecord; motion: boolean }>()
  const clearNotice = useCallback(() => setNotice(undefined), [])
  const clearTrashNotice = (record: TrashRecord) => setNotice(current =>
    current?.record.id === record.id && current.record.kind === record.kind ? undefined : current)
  const trashContext: OutletTrashContext = { notifyTrash: (record, motion) => setNotice({ record, motion }), clearTrashNotice }
  const drawer = useRef<HTMLDialogElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const closeDrawer = () => drawer.current?.close()

  useEffect(() => { drawer.current?.close() }, [pathname])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 901px)')
    const onResize = () => { if (desktop.matches) drawer.current?.close() }
    desktop.addEventListener('change', onResize)
    return () => desktop.removeEventListener('change', onResize)
  }, [])

  return <div className={moderation ? "work-layout admin-layout" : "work-layout"}>
    <a className="work-skip" href="#work-main">{t("К содержанию")}</a>
    <aside className="work-sidebar">
      <Brand className="work-brand" to={moderation ? "/admin" : "/app"} aria-label={t("ADBridge — обзор")} />
      <WorkspaceNav isAdmin={user.isAdmin} offerCount={offerCount} moderation={moderation} />
    </aside>
    <div className="work-body">
      <header className="work-topbar">
        <div className="work-topbar-title">
          <button type="button" className="work-menu-button" aria-label={t("Открыть рабочее меню")}
            aria-expanded={menuOpen} aria-controls="work-drawer" onClick={() => {
              drawer.current?.showModal()
              setMenuOpen(true)
            }}><Menu size={21} aria-hidden="true" /></button>
          <Brand className="work-mobile-brand" to={moderation ? "/admin" : "/app"} aria-label={t("ADBridge — обзор")} />
          <span>{pageTitle(pathname)}</span>
        </div>
        <div className="work-topbar-actions">
          <Link to="/" className="work-public-link" aria-label={t("О платформе")}><span>{t("О платформе")}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link to="/notifications" className="work-notification-button" aria-label={unread ? t("Уведомления · ") + unread + t(" непрочитанных") : t("Уведомления")}>
            <Bell size={19} aria-hidden="true" />{unread > 0 && <span className="work-unread">{unread}</span>}
          </Link>
          <div className="appearance-switches"><LanguageToggle /><ThemeToggle /></div>
          <AccountMenu user={user} logout={logout} />
        </div>
      </header>
      <div className="work-content" id="work-main" tabIndex={-1}><Outlet context={trashContext} /></div>
    </div>
    {notice && <TrashNotice
      key={notice.record.kind + notice.record.id} record={notice.record} motion={notice.motion} onDismiss={clearNotice}
      onRestored={record => {
        clearTrashNotice(record)
        navigate(restoredRecordUrl(record))
        requestAnimationFrame(() => document.getElementById('work-main')?.focus())
      }} />}
    <dialog ref={drawer} id="work-drawer" className="work-drawer" aria-label={t("Рабочее меню")}
      onClose={() => setMenuOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) closeDrawer() }}>
      <div className="work-drawer-panel">
        <div className="work-drawer-heading">
          <Brand className="work-brand" to={moderation ? "/admin" : "/app"} aria-label={t("ADBridge — обзор")} onClick={closeDrawer} />
          <button type="button" className="work-menu-button" onClick={closeDrawer} aria-label={t("Закрыть рабочее меню")}>
            <X size={21} aria-hidden="true" />
          </button>
        </div>
        <WorkspaceNav isAdmin={user.isAdmin} offerCount={offerCount} moderation={moderation} onNavigate={closeDrawer} />
      </div>
    </dialog>
  </div>
}
