// Создание гостевых и личных обращений, история, ответы и административная очередь.
import { t, useLocale, formatNumber, localizeError } from '../Localization/LanguageSettings'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Clock3, HelpCircle, Plus, Send } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiBlob, apiRequest } from '../Api/ApiClient'
import { DataState, useApiData, useSearchData } from '../Api/ApiData'
import { SearchField, useUrlFilters } from '../Components/SearchFilters'
import { PhotoEditor } from '../Components/RecordPhotos'
import type { EditablePhoto } from '../Components/RecordPhotos'
import { useWriteAction } from '../Api/useWriteAction'
import { formatTimestamp } from '../Chats/DealChat'

export const supportCategories: Record<string, string> = {
  get login() { return t("Проблемы со входом") }, get access() { return t("Восстановление доступа") }, get appeal() { return t("Обжалование блокировки аккаунта") },
  get technical() { return t("Техническая ошибка") }, get deal() { return t("Проблемы со сделкой") }, get platform() { return t("Вопрос о работе платформы") }, get other() { return t("Другое") },
}
export const supportStatuses: Record<string, string> = {
  get new() { return t("Новое") }, get review() { return t("На рассмотрении") }, get waiting() { return t("Ожидает ответа пользователя") }, get resolved() { return t("Решено") }, get closed() { return t("Закрыто") },
}
export const supportPriorities: Record<string, string> = { get low() { return t("Низкий") }, get normal() { return t("Обычный") }, get high() { return t("Высокий") }, get critical() { return t("Критический") } }
type Ticket = {
  id: string; number: number; subject: string; category: string; status: string; guest: boolean
  priorityOverride: string | null; recommendedPriority: string | null; effectivePriority: string | null; overdue: boolean
  createdAt: string; updatedAt: string; waitingSince: string; firstResponseAt: string | null; resolvedAt: string | null
  ownerId: string | null; ownerName: string | null; contactEmail: string | null
}
type Message = { id: string; senderKind: 'user' | 'support'; text: string; createdAt: string; photos: string[] }
type TicketEvent = { id: string; kind: string; value: string; createdAt: string }
type Detail = { ticket: Ticket; messages: Message[]; events: TicketEvent[] }
type Stats = { categoryCounts: Record<string, number>; statusCounts: Record<string, number>; overdueCount: number; averageResponseMinutes: number | null; averageResolutionMinutes: number | null }
type TicketPage = { items: Ticket[]; total: number; page: number; pageSize: number; stats: Stats; source: 'cpp' | 'fallback' }
type Created = { id: string; number: number; accessCode: string | null }
type GuestAccess = { number: number; code: string }

function Status({ status }: { status: string }) {
  useLocale()
  return <span className={'work-status-pill' + (status === 'resolved' ? ' work-status-active' : '')}>{supportStatuses[status] ?? status}</span>
}
function Priority({ ticket }: { ticket: Ticket }) {
  useLocale()
  return <span className={'work-status-pill support-priority-' + ticket.effectivePriority}>{supportPriorities[ticket.effectivePriority ?? 'normal']}</span>
}
// Форма нового обращения передаёт сообщения и фото через multipart/form-data.
function TicketForm({ guest, created }: { guest: boolean; created: (result: Created) => void }) {
  useLocale()
  const action = useWriteAction()
  const [photos, setPhotos] = useState<EditablePhoto[]>([])
  const [photoError, setPhotoError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photoError) return
    const body = new FormData(event.currentTarget)
    photos.forEach(item => { if (item.file) body.append('photo', item.file) })
    void action.run(async () => {
      const result = await apiRequest<Created>(guest ? '/api/support/guest/tickets' : '/api/support/tickets', { method: 'POST', body })
      created(result)
    })
  }
  return <form className="work-panel support-form record-fields" onSubmit={submit}>
    <label>{t("Категория")}<select name="category" required defaultValue="" disabled={action.busy}>
      <option value="" disabled>{t("Выберите категорию")}</option>
      {Object.entries(supportCategories).map(([code, name]) => <option value={code} key={code}>{name}</option>)}
    </select></label>
    <label>{t("Тема обращения")}<input name="subject" required minLength={3} maxLength={160} disabled={action.busy} /></label>
    <label>{t("Описание проблемы")}<textarea name="text" required rows={5} maxLength={5000} disabled={action.busy} /></label>
    {guest && <label>{t("Контактная почта")}<input type="email" name="email" autoComplete="email" required maxLength={254} disabled={action.busy} /></label>}
    <PhotoEditor title={t("Скриншоты")} photos={photos} onChange={items => { setPhotos(items); setPhotoError('') }} disabled={action.busy} error={photoError} onError={setPhotoError} />
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    <button className="button button-red" disabled={action.busy}>{action.busy ? t("Отправляем…") : t("Отправить обращение")}<Send size={16} aria-hidden="true" /></button>
  </form>
}

// Гость получает код доступа и использует его для чтения ответов.
export function PublicSupport({ signedIn }: { signedIn: boolean }) {
  useLocale()
  const [mode, setMode] = useState<'new' | 'lookup'>('new')
  const [access, setAccess] = useState<GuestAccess>()
  const [issued, setIssued] = useState<GuestAccess>()
  const [copied, setCopied] = useState(false)
  return <main className="container support-public">
    <div className="work-page-heading"><div><h1>{t("Помощь и поддержка")}</h1><p>{t("Расскажите о проблеме. Мы ответим в истории вашего обращения.")}</p></div></div>
    {signedIn && <div className="work-panel support-account-link"><HelpCircle size={22} aria-hidden="true" /><p>{t("Вы вошли в аккаунт. Создайте обращение в рабочем пространстве.")}</p><Link className="button button-red" to="/support/my">{t("Мои обращения")}</Link></div>}
    <div className="record-tabs support-tabs" role="group" aria-label={t("Гостевые обращения")}>
      <button type="button" aria-pressed={mode === 'new'} onClick={() => { setMode('new'); setAccess(undefined); setIssued(undefined) }}>{t("Новое обращение")}</button>
      <button type="button" aria-pressed={mode === 'lookup'} onClick={() => { setMode('lookup'); setAccess(undefined) }}>{t("Проверить обращение")}</button>
    </div>
    {mode === 'new' ? <><p className="record-meta">{t("Аккаунт не требуется. После отправки вы получите номер обращения и секретный код.")}</p>
      <TicketForm guest created={result => {
        if (!result.accessCode) return
        const guestAccess = { number: result.number, code: result.accessCode }
        setIssued(guestAccess); setAccess(guestAccess); setMode('lookup'); setCopied(false)
      }} /></> : <>
      {issued && <section className="work-panel support-code" role="status">
        <h2>{t("Обращение принято · #")}{issued.number}</h2>
        <p>{t("Сохраните секретный код. Он понадобится, чтобы открыть ответы. Код показывается только сейчас.")}</p>
        <code>{issued.code}</code>
        <button type="button" className="button button-outline" onClick={() => void navigator.clipboard?.writeText(issued.code).then(() => setCopied(true)).catch(() => setCopied(false))}>{copied ? t("Скопировано") : t("Скопировать код")}</button>
      </section>}
      {!access ? <form className="work-panel support-form record-fields" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        setAccess({ number: Number(data.get('number')), code: String(data.get('code')).trim() })
      }}>
        <label>{t("Номер обращения")}<input type="number" name="number" min={1} step={1} required inputMode="numeric" /></label>
        <label>{t("Код доступа")}<input type="password" name="code" autoComplete="off" required minLength={43} maxLength={43} /></label>
        <button className="button button-red">{t("Открыть обращение")}</button>
      </form> : <><button type="button" className="button button-outline" onClick={() => { setAccess(undefined); setIssued(undefined) }}>{t("Другое обращение")}</button>
        <TicketThread key={access.number + ':' + access.code} path={'/api/support/guest/tickets/' + access.number} accessCode={access.code} /></>}
    </>}
  </main>
}

export function MySupport() {
  useLocale()
  const query = useApiData<Ticket[]>('/api/support/tickets', 5000)
  return <main className="work-page support-page">
    <div className="work-page-heading"><div><h1>{t("Мои обращения")}</h1><p>{t("Переписка с технической поддержкой.")}</p></div><Link className="button button-red" to="/support/new"><Plus size={16} aria-hidden="true" />{t("Создать обращение")}</Link></div>
    <DataState query={query}>{tickets => tickets.length ? <div className="admin-list">{tickets.map(ticket => <TicketRow ticket={ticket} key={ticket.id} />)}</div>
      : <p className="record-message">{t("У вас пока нет обращений.")}</p>}</DataState>
  </main>
}
export function NewSupport() {
  useLocale()
  const navigate = useNavigate()
  return <main className="work-page support-page"><Link className="records-back" to="/support/my"><ArrowLeft size={16} aria-hidden="true" />{t("Мои обращения")}</Link><h1>{t("Создать обращение")}</h1>
    <TicketForm guest={false} created={result => navigate('/support/tickets/' + result.id)} />
  </main>
}
export function SupportDetail({ admin = false }: { admin?: boolean }) {
  useLocale()
  const { id } = useParams()
  return <main className="work-page support-page"><Link className="records-back" to={admin ? '/admin/support' : '/support/my'}><ArrowLeft size={16} aria-hidden="true" />{admin ? t("Техподдержка") : t("Мои обращения")}</Link>
    <TicketThread path={(admin ? '/api/admin/support/' : '/api/support/tickets/') + id} admin={admin} key={id} />
  </main>
}

function SupportPhoto({ path, accessCode }: { path: string; accessCode?: string }) {
  useLocale()
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let source: string | undefined
    setFailed(false)
    void apiBlob(path, accessCode ? { 'X-Support-Code': accessCode } : undefined, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      source = URL.createObjectURL(blob); setUrl(source)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => { controller.abort(); if (source) URL.revokeObjectURL(source) }
  }, [path, accessCode])
  return failed ? <p className="record-meta">{t("Фото недоступно.")}</p> : url ? <a className="deal-evidence" href={url} target="_blank" rel="noreferrer"><img src={url} alt={t("Скриншот")} /></a> : <p className="record-meta">{t("Загружаем фото…")}</p>
}
function ReplyForm({ path, accessCode, refresh }: { path: string; accessCode?: string; refresh: () => void }) {
  useLocale()
  const action = useWriteAction()
  const [photos, setPhotos] = useState<EditablePhoto[]>([])
  const [photoError, setPhotoError] = useState('')
  const clientId = useRef<string | undefined>(undefined)
  return <form className="work-panel support-form record-fields" onSubmit={event => {
    event.preventDefault(); if (photoError) return
    const form = event.currentTarget; const body = new FormData(form)
    clientId.current ??= crypto.randomUUID(); body.set('clientId', clientId.current)
    photos.forEach(item => { if (item.file) body.append('photo', item.file) })
    void action.run(async () => {
      await apiRequest(path + '/messages', { method: 'POST', body, headers: accessCode ? { 'X-Support-Code': accessCode } : undefined })
      clientId.current = undefined; form.reset(); setPhotos([]); refresh()
    })
  }}>
    <h2>{t("Ответить")}</h2><label>{t("Сообщение")}<textarea name="text" rows={3} maxLength={5000} disabled={action.busy} /></label>
    <PhotoEditor title={t("Скриншоты")} photos={photos} onChange={items => { setPhotos(items); setPhotoError('') }} disabled={action.busy} error={photoError} onError={setPhotoError} />
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    <button className="button button-red" disabled={action.busy}>{action.busy ? t("Отправляем…") : t("Отправить ответ")}</button>
  </form>
}
function ModeratorControls({ ticket, path, refresh }: { ticket: Ticket; path: string; refresh: () => void }) {
  useLocale()
  const action = useWriteAction()
  return <section className="work-panel support-moderator record-fields">
    <form className="record-fields" onSubmit={event => {
      event.preventDefault(); const status = new FormData(event.currentTarget).get('status')
      void action.run(async () => { await apiRequest(path + '/status', { method: 'PUT', body: JSON.stringify({ status }) }); refresh() })
    }}>
      <label>{t("Статус")}<select name="status" defaultValue={ticket.status} key={ticket.status} disabled={ticket.status === 'closed' || action.busy}>
        {Object.entries(supportStatuses).filter(([status]) => status !== 'closed' || ['resolved','closed'].includes(ticket.status)).map(([status, label]) => <option value={status} key={status}>{label}</option>)}
      </select></label><button className="button button-outline" disabled={ticket.status === 'closed' || action.busy}>{t("Сохранить статус")}</button>
    </form>
    <form className="record-fields" onSubmit={event => {
      event.preventDefault(); const priority = String(new FormData(event.currentTarget).get('priority') ?? '') || null
      void action.run(async () => { await apiRequest(path + '/priority', { method: 'PUT', body: JSON.stringify({ priority }) }); refresh() })
    }}>
      <label>{t("Приоритет")}<select name="priority" defaultValue={ticket.priorityOverride ?? ''} key={ticket.priorityOverride ?? 'auto'} disabled={ticket.status === 'closed' || action.busy}>
        <option value="">{t("Автоматически")}</option>{Object.entries(supportPriorities).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select></label><button className="button button-outline" disabled={ticket.status === 'closed' || action.busy}>{t("Сохранить приоритет")}</button>
      <p className="record-meta">{t("Рекомендуемый приоритет: ")}{supportPriorities[ticket.recommendedPriority ?? 'normal']}</p>
    </form>
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
  </section>
}
function TicketThread({ path, admin = false, accessCode }: { path: string; admin?: boolean; accessCode?: string }) {
  useLocale()
  const query = useApiData<Detail>(path, 4000, '', accessCode)
  return <DataState query={query}>{({ ticket, messages, events }) => <div className="support-thread">
    <div className="work-page-heading"><div><p className="record-meta">{t("Обращение #")}{ticket.number} · {supportCategories[ticket.category]}</p><h1>{ticket.subject}</h1></div><Status status={ticket.status} /></div>
    {admin && <><section className="work-panel support-ticket-meta"><p>{ticket.guest ? t("Гость") : ticket.ownerName ?? t("Пользователь")} · {ticket.contactEmail}</p><Priority ticket={ticket} />{ticket.overdue && <span className="support-overdue"><Clock3 size={15} />{t("Просрочено")}</span>}</section><ModeratorControls ticket={ticket} path={path} refresh={query.reload} /></>}
    <section className="work-panel support-messages" aria-label={t("Переписка с поддержкой")}>
      <h2>{t("История обращения")}</h2>
      <ol>{messages.map(message => <li className={'support-message' + (message.senderKind === 'support' ? ' support-message-agent' : '')} key={message.id}>
        <div><strong>{message.senderKind === 'support' ? t("Техническая поддержка") : t("Пользователь")}</strong><time dateTime={message.createdAt}>{formatTimestamp(message.createdAt)}</time></div>
        {message.text && <p className="record-description">{message.text}</p>}
        {message.photos.length > 0 && <div className="deal-evidence-grid">{message.photos.map(photo => <SupportPhoto key={photo} path={path + '/attachments/' + photo} accessCode={accessCode} />)}</div>}
      </li>)}</ol>
    </section>
    {ticket.status === 'closed' ? <p className="record-message">{t("Обращение закрыто.")}</p> : <ReplyForm path={path} accessCode={accessCode} refresh={query.reload} />}
    {events.length > 0 && <section className="work-panel support-events"><h2>{t("Изменения обращения")}</h2><ol>{events.map(event => <li key={event.id}><time dateTime={event.createdAt}>{formatTimestamp(event.createdAt)}</time><span>{event.kind === 'status' ? t("Статус") + " · " + supportStatuses[event.value] : t("Приоритет") + " · " + (supportPriorities[event.value] ?? t("Автоматически"))}</span></li>)}</ol></section>}
  </div>}</DataState>
}
function TicketRow({ ticket, admin = false }: { ticket: Ticket; admin?: boolean }) {
  useLocale()
  return <article className="work-panel support-ticket-row">
    <div><p className="record-meta">#{ticket.number} · {supportCategories[ticket.category]}</p><h2><Link className="work-text-link" to={(admin ? '/admin/support/' : '/support/tickets/') + ticket.id}>{ticket.subject} <ArrowUpRight size={15} aria-hidden="true" /></Link></h2>{admin && <p className="record-meta">{ticket.guest ? t("Гость") : ticket.ownerName ?? t("Пользователь")} · {ticket.contactEmail}</p>}</div>
    <div className="record-actions"><Status status={ticket.status} />{admin && <><Priority ticket={ticket} />{ticket.overdue && <span className="support-overdue">{t("Просрочено")}</span>}</>}</div>
    <time dateTime={ticket.updatedAt}>{formatTimestamp(ticket.updatedAt)}</time>
  </article>
}
function QueueStatistics({ stats, source }: { stats: Stats; source: string }) {
  useLocale()
  function duration(value: number | null) { return value === null ? t("Нет данных") : formatNumber(value, { maximumFractionDigits: 1 }) + t(" мин.") }
  return <section className="work-panel support-stats"><div className="support-stats-heading"><h2>{t("Статистика поддержки")}</h2><span className="record-meta">{source === 'cpp' ? t("Расчёт C++") : t("Резервный расчёт")}</span></div>
    <div className="support-stat-grid"><div><span>{t("Просроченные обращения")}</span><strong>{formatNumber(stats.overdueCount)}</strong></div><div><span>{t("Среднее время ответа")}</span><strong>{duration(stats.averageResponseMinutes)}</strong></div><div><span>{t("Среднее время решения")}</span><strong>{duration(stats.averageResolutionMinutes)}</strong></div></div>
    <details><summary>{t("Категории и статусы")}</summary><div className="support-counts"><dl>{Object.entries(supportCategories).map(([code,label]) => <div key={code}><dt>{label}</dt><dd>{formatNumber(stats.categoryCounts[code] ?? 0)}</dd></div>)}</dl><dl>{Object.entries(supportStatuses).map(([code,label]) => <div key={code}><dt>{label}</dt><dd>{formatNumber(stats.statusCounts[code] ?? 0)}</dd></div>)}</dl></div></details>
  </section>
}
// Очередь и статистика загружаются с административного API; отдельные фильтры меняют URL.
export function AdminSupport() {
  useLocale()
  const { params, setFilter, reset } = useUrlFilters()
  const query = useSearchData<TicketPage>('/api/admin/support', params)
  function pageHref(page: number) { const next = new URLSearchParams(params); next.set('page', String(page)); return '?' + next }
  return <main className="work-page admin-page support-page"><div className="work-page-heading"><div><h1>{t("Техподдержка")}</h1><p>{t("Очередь обращений и контроль сроков.")}</p></div></div>
    <div className="work-panel support-filters record-fields">
      <SearchField label={t("Поиск")} name="q" value={params.get('q') ?? ''} onChange={value => setFilter('q',value)} placeholder={t("Номер, тема или email")} />
      <label>{t("Статус")}<select value={params.get('status') ?? ''} onChange={event => setFilter('status',event.target.value)}><option value="">{t("Все статусы")}</option><option value="open">{t("Открытые обращения")}</option>{Object.entries(supportStatuses).map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      <label>{t("Категория")}<select value={params.get('category') ?? ''} onChange={event => setFilter('category',event.target.value)}><option value="">{t("Все категории")}</option>{Object.entries(supportCategories).map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      <label>{t("Приоритет")}<select value={params.get('priority') ?? ''} onChange={event => setFilter('priority',event.target.value)}><option value="">{t("Все приоритеты")}</option>{Object.entries(supportPriorities).map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      <button className="button button-outline" type="button" disabled={!params.size} onClick={() => reset()}>{t("Сбросить")}</button>
    </div>
    <DataState query={query}>{data => <><QueueStatistics stats={data.stats} source={data.source} /><p className="record-meta" role="status">{t("Найдено: ")}{data.total}</p>
      {data.items.length ? <div className="admin-list">{data.items.map(ticket => <TicketRow ticket={ticket} admin key={ticket.id} />)}</div> : <p className="record-message">{t("Обращений по этим условиям пока нет.")}</p>}
      {data.total > data.pageSize && <nav className="record-actions">{data.page > 1 && <Link className="button button-outline" to={pageHref(data.page - 1)}>{t("Предыдущая")}</Link>}<span>{data.page} / {Math.ceil(data.total / data.pageSize)}</span>{data.page * data.pageSize < data.total && <Link className="button button-outline" to={pageHref(data.page + 1)}>{t("Следующая")}</Link>}</nav>}
    </>}</DataState>
  </main>
}
