import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ArrowLeft, Flag, History, Bell, ChevronDown, ClipboardList, Handshake, LayoutGrid, LogOut, Menu, MessageCircle, Palette, Settings, PanelsTopLeft, Send, ShieldCheck, Megaphone, UsersRound, Trash2, UserRound, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ThemeToggle } from './Appearance'
import Brand from './Brand'
import Avatar from './Avatar'
import { useApiData } from './WorkspaceRecords'
import TrashNotice from './TrashNotice'
import { restoredRecordUrl } from './trash'
import type { OutletTrashContext, TrashRecord } from './trash'
import './work-layout.css'

export type WorkspaceUser = { name: string; email: string; isAdmin: boolean; avatarId: string | null }

const sections = [
  { path: '/app', label: 'Обзор', icon: LayoutGrid },
  { path: '/catalog', label: 'Каталог площадок', icon: PanelsTopLeft },
  { path: '/requests', label: 'Мои заявки', icon: ClipboardList },
  { path: '/open-requests', label: 'Все заявки', icon: Megaphone },
  { path: '/subscriptions', label: 'Подписки', icon: UsersRound },
  { path: '/offers', label: 'Предложения', icon: Send },
  { path: '/chats', label: 'Чаты', icon: MessageCircle },
  { path: '/deals', label: 'Сделки', icon: Handshake },
  { path: '/reports', label: 'Мои жалобы', icon: Flag },
  { path: '/trash', label: 'Корзина', icon: Trash2 },
  { path: '/account', label: 'Личный кабинет', icon: UserRound },
]
const adminSection = { path: '/admin', label: 'Админка', icon: ShieldCheck }
const adminSections = [
  { path: '/admin', label: 'Обзор', icon: LayoutGrid },
  { path: '/admin/users', label: 'Пользователи', icon: UsersRound },
  { path: '/admin/reports', label: 'Жалобы', icon: Flag },
  { path: '/admin/placements', label: 'Площадки', icon: PanelsTopLeft },
  { path: '/admin/requests', label: 'Заявки', icon: ClipboardList },
  { path: '/admin/deals', label: 'Сделки', icon: Handshake },
  { path: '/admin/audit', label: 'Журнал действий', icon: History },
]

function pageTitle(pathname: string) {
  const [, section, id, action] = pathname.split('/')
  if (section === 'admin') return adminSections.find(item => item.path === (id ? '/admin/' + id : '/admin'))?.label ?? 'Админка'
  if (section === 'catalog' && id) {
    return id === 'new' ? 'Добавить площадку' : action === 'edit' ? 'Редактировать площадку' : 'Карточка площадки'
  }
  if (section === 'requests' && id) {
    if (action === 'matches') return 'Подбор площадок'
    return id === 'new' ? 'Создать заявку' : action === 'edit' ? 'Редактировать заявку' : 'Карточка заявки'
  }
  if (section === 'notifications') return 'Уведомления'
  if (section === 'account' && id === 'appearance') return 'Внешний вид'
  if (section === 'account' && id === 'settings') return 'Настройки аккаунта'
  if (section === 'deals' && id) return 'Карточка сделки'
  if (section === 'profiles') return 'Профиль'
  if (section === 'offers' && id === 'new') return 'Новое предложение'
  return [...sections, adminSection].find(item => item.path === '/' + section)?.label ?? 'Рабочее пространство'
}

function WorkspaceNav({ isAdmin, offerCount, onNavigate, moderation }: { isAdmin: boolean; offerCount: number; onNavigate?: () => void; moderation: boolean }) {
  function link({ path, label, icon: Icon }: typeof sections[number]) {
    return <NavLink key={path} to={path} end={path === '/app' || path === '/admin'} onClick={onNavigate}>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
      {path === '/offers' && offerCount > 0 && <span className="work-unread" aria-label={offerCount + ' ожидают ответа'}>{offerCount}</span>}
    </NavLink>
  }

  if (moderation) return <nav className="work-nav admin-nav" aria-label="Административная навигация">
    <div className="work-nav-group"><p>Администрирование</p>{adminSections.map(link)}</div>
    <div className="work-nav-group"><Link to="/app" onClick={onNavigate}><ArrowLeft size={19} aria-hidden="true" /><span>Рабочее пространство</span></Link></div>
  </nav>
  return <nav className="work-nav" aria-label="Рабочая навигация">
    <div className="work-nav-group">
      <p>Рабочее пространство</p>
      {sections.map(link)}
    </div>
    {isAdmin && <div className="work-nav-group">
      <p>Управление</p>
      {link(adminSection)}
    </div>}
  </nav>
}

function AccountMenu({ user, logout }: { user: WorkspaceUser; logout: () => Promise<void> }) {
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
      setError(reason instanceof Error ? reason.message : 'Не удалось выйти. Повторите попытку.')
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
    <summary aria-label="Меню аккаунта">
      <Avatar name={user.name} avatarId={user.avatarId} />
      <span className="work-account-name">{user.name}</span>
      <ChevronDown size={15} aria-hidden="true" />
    </summary>
    <div className="work-account-panel">
      <div className="work-account-identity"><strong>{user.name}</strong><span>{user.email}</span></div>
      <Link to="/account" onClick={() => { if (menu.current) menu.current.open = false }}>
        <UserRound size={17} aria-hidden="true" />Личный кабинет
      </Link>
      <Link to="/account/settings"><Settings size={17} aria-hidden="true" />Настройки аккаунта</Link>
      <Link to="/account/appearance"><Palette size={17} aria-hidden="true" />Внешний вид</Link>
      <Link to="/" className="work-account-public"><ArrowUpRight size={17} aria-hidden="true" />О платформе</Link>
      <button type="button" disabled={busy} onClick={() => void signOut()}>
        <LogOut size={17} aria-hidden="true" />{busy ? 'Выходим…' : 'Выйти'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  </details>
}

export default function WorkLayout({ user, logout, moderation = false }: { user: WorkspaceUser; logout: () => Promise<void>; moderation?: boolean }) {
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
    <a className="work-skip" href="#work-main">К содержанию</a>
    <aside className="work-sidebar">
      <Brand className="work-brand" to={moderation ? "/admin" : "/app"} aria-label="ADBridge — обзор" />
      <WorkspaceNav isAdmin={user.isAdmin} offerCount={offerCount} moderation={moderation} />
    </aside>
    <div className="work-body">
      <header className="work-topbar">
        <div className="work-topbar-title">
          <button type="button" className="work-menu-button" aria-label="Открыть рабочее меню"
            aria-expanded={menuOpen} aria-controls="work-drawer" onClick={() => {
              drawer.current?.showModal()
              setMenuOpen(true)
            }}><Menu size={21} aria-hidden="true" /></button>
          <Brand className="work-mobile-brand" to={moderation ? "/admin" : "/app"} aria-label="ADBridge — обзор" />
          <span>{pageTitle(pathname)}</span>
        </div>
        <div className="work-topbar-actions">
          <Link to="/" className="work-public-link" aria-label="О платформе"><span>О платформе</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link to="/notifications" className="work-notification-button" aria-label={unread ? 'Уведомления · ' + unread + ' непрочитанных' : 'Уведомления'}>
            <Bell size={19} aria-hidden="true" />{unread > 0 && <span className="work-unread">{unread}</span>}
          </Link>
          <ThemeToggle />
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
    <dialog ref={drawer} id="work-drawer" className="work-drawer" aria-label="Рабочее меню"
      onClose={() => setMenuOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) closeDrawer() }}>
      <div className="work-drawer-panel">
        <div className="work-drawer-heading">
          <Brand className="work-brand" to={moderation ? "/admin" : "/app"} aria-label="ADBridge — обзор" onClick={closeDrawer} />
          <button type="button" className="work-menu-button" onClick={closeDrawer} aria-label="Закрыть рабочее меню">
            <X size={21} aria-hidden="true" />
          </button>
        </div>
        <WorkspaceNav isAdmin={user.isAdmin} offerCount={offerCount} moderation={moderation} onNavigate={closeDrawer} />
      </div>
    </dialog>
  </div>
}
