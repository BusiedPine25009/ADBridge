import { ArrowLeft, ArrowUpRight, MessageCircle } from 'lucide-react'
import { Link, NavLink, Navigate, useParams } from 'react-router-dom'
import { sharedPhotoUrl } from './api'
import { DealChat } from './DealChat'
import { DataState, useApiData } from './WorkspaceRecords'
import { WorkspaceAvatar } from './WorkLayout'
import './chats.css'

type Chat = {
  id: string
  dealIds: string[]
  recentDealId: string
  placementTitle: string
  unread: number
  partner: { id: string; name: string; avatarId: string | null } | null
  lastText: string | null
  updatedAt: string
}

function Avatar({ chat }: { chat: Chat }) {
  return chat.partner?.avatarId
    ? <img className="chat-avatar" alt="" src={sharedPhotoUrl(chat.partner.avatarId)} />
    : <WorkspaceAvatar name={chat.partner?.name ?? 'Участник сделки'} />
}

export default function ChatsPage() {
  const { id } = useParams()
  const query = useApiData<Chat[]>('/api/chats', 4000)
  return <main className={'work-page chats-page' + (id ? ' chats-open' : '')}>
    <div className="work-page-heading chats-title"><h1>Чаты</h1></div>
    <DataState query={query}>{chats => {
      const active = chats.find(chat => chat.id === id || chat.dealIds.includes(id ?? ''))
      if (active && active.id !== id) return <Navigate to={'/chats/' + active.id} replace />
      return <div className="chats-layout">
        <nav className="work-panel chats-sidebar" aria-label="Диалоги">
          {chats.length === 0 && <p>Чаты появятся после принятия предложения.</p>}
          {chats.map(chat => <NavLink className="chat-row" to={'/chats/' + chat.id} key={chat.id}>
            <Avatar chat={chat} />
            <span className="chat-summary">
              <strong>{chat.partner?.name ?? 'Участник сделки'}</strong>
              <span>{chat.placementTitle}</span>
              <span>{chat.lastText ?? 'Пока без сообщений'}</span>
            </span>
            {chat.unread > 0 && <span className="work-unread" aria-label={chat.unread + ' непрочитанных'}>{chat.unread}</span>}
          </NavLink>)}
        </nav>
        <div className="work-panel chat-conversation">
          {active ? <>
            <header className="chat-header">
              <Link className="chat-back" to="/chats" aria-label="Назад к чатам"><ArrowLeft size={21} /></Link>
              <Avatar chat={active} />
              <div className="chat-summary">
                <h2>{active.partner?.name ?? 'Участник сделки'}</h2>
                <Link className="work-text-link" to={'/deals/' + active.recentDealId}>{active.placementTitle} <ArrowUpRight size={15} aria-hidden="true" /></Link>
              </div>
            </header>
            <DealChat endpoint={'/api/deals/' + active.id} key={active.id} />
          </> : <div className="work-empty">
            <MessageCircle size={24} aria-hidden="true" />
            <p>{id ? 'Переписка недоступна.' : 'Выберите диалог'}</p>
            {id && <Link className="button button-outline" to="/chats">К чатам</Link>}
          </div>}
        </div>
      </div>
    }}</DataState>
  </main>
}
