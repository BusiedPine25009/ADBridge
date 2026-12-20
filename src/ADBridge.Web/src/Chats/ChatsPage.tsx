// Список диалогов и выбор переписки с партнёром.
import { t, useLocale, systemMessage } from '../Localization/LanguageSettings'
import { ArrowLeft, ArrowUpRight, MessageCircle } from 'lucide-react'
import { Link, NavLink, Navigate, useParams } from 'react-router-dom'
import { DealChat } from './DealChat'
import { DataState, useApiData } from '../Api/ApiData'
import Avatar from '../Components/Avatar'

type Chat = {
  id: string
  dealIds: string[]
  recentDealId: string
  placementTitle: string
  unread: number
  partner: { id: string; name: string; avatarId: string | null } | null
  lastText: string | null
  lastSystemCode?: string
  lastSystemReason?: string
  updatedAt: string
}

export default function ChatsPage() {
  useLocale()
  const { id } = useParams()
  const query = useApiData<Chat[]>('/api/chats', 4000)
  return <main className={'work-page chats-page' + (id ? ' chats-open' : '')}>
    <div className="work-page-heading chats-title"><h1>{t("Чаты")}</h1></div>
    <DataState query={query}>{chats => {
      const active = chats.find(chat => chat.id === id || chat.dealIds.includes(id ?? ''))
      if (active && active.id !== id) return <Navigate to={'/chats/' + active.id} replace />
      return <div className="chats-layout">
        <nav className="work-panel chats-sidebar" aria-label={t("Диалоги")}>
          {chats.length === 0 && <p>{t("Чаты появятся после принятия предложения.")}</p>}
          {chats.map(chat => <NavLink className="chat-row" to={'/chats/' + chat.id} key={chat.id}>
            <Avatar name={chat.partner?.name ?? t("Участник сделки")} avatarId={chat.partner?.avatarId} />
            <span className="chat-summary">
              <strong>{chat.partner?.name ?? t("Участник сделки")}</strong>
              <span>{chat.placementTitle}</span>
              <span>{chat.lastText === null ? t("Пока без сообщений") : systemMessage(chat.lastSystemCode, chat.lastSystemReason, chat.lastText)}</span>
            </span>
            {chat.unread > 0 && <span className="work-unread" aria-label={chat.unread + t(" непрочитанных")}>{chat.unread}</span>}
          </NavLink>)}
        </nav>
        <div className="work-panel chat-conversation">
          {active ? <>
            <header className="chat-header">
              <Link className="chat-back" to="/chats" aria-label={t("Назад к чатам")}><ArrowLeft size={21} /></Link>
              <Avatar name={active.partner?.name ?? t("Участник сделки")} avatarId={active.partner?.avatarId} />
              <div className="chat-summary">
                <h2>{active.partner?.name ?? t("Участник сделки")}</h2>
                <Link className="work-text-link" to={'/deals/' + active.recentDealId}>{active.placementTitle} <ArrowUpRight size={15} aria-hidden="true" /></Link>
              </div>
            </header>
            <DealChat chatId={active.id} key={active.id} />
          </> : <div className="work-empty">
            <MessageCircle size={24} aria-hidden="true" />
            <p>{id ? t("Переписка недоступна.") : t("Выберите диалог")}</p>
            {id && <Link className="button button-outline" to="/chats">{t("К чатам")}</Link>}
          </div>}
        </div>
      </div>
    }}</DataState>
  </main>
}
