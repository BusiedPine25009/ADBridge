// История и отправка сообщений, файлы, состояния сделок и сдача работы из чата.
import { t, useLocale, locale, localizeError, systemMessage } from '../Localization/LanguageSettings'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { FileText, Paperclip, Send, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest, chatFileUrl } from '../Api/ApiClient'
import { formatPeriod } from '../Localization/DisplayFormatting'
import { useApiData } from '../Api/ApiData'
import { DecisionButtons, ResultContents, SubmitResult } from '../Deals/DealResultActions'
import type { DealChoice, Submission } from '../Deals/DealResultActions'

type Attachment = { id: string; name: string; contentType: string }
type Message = { id: number; dealId: string; dealTitle: string | null; isSystem: boolean; systemCode?: string; systemReason?: string; text: string; name: string; mine: boolean; sentAt: string; attachments: Attachment[] }
type MessagePage = { items: Message[]; hasMore: boolean }
type ChatWork = DealChoice & { incoming: boolean; completed: boolean; cancelled: boolean; canSubmit: boolean; canDecide: boolean; submissions: Submission[] }
type TimelineEntry = { kind: 'message'; item: Message; time: string } | { kind: 'work'; deal: ChatWork; item: Submission; time: string }
const emptyWork: ChatWork[] = []
const timestamp = () => new Intl.DateTimeFormat(locale(), { dateStyle: 'short', timeStyle: 'short' })
export const formatTimestamp = (date: string) => timestamp().format(new Date(date))
const dayFormat = () => new Intl.DateTimeFormat(locale(), { dateStyle: 'long' })
const timeFormat = () => new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: 'numeric' })
const messageError = (error: unknown) => error instanceof Error ? error.message : t("Не удалось обновить чат.")

function nearEnd(list: HTMLDivElement) {
  return list.scrollHeight - list.scrollTop - list.clientHeight < 36
}

// Получает историю и новые сообщения через API и сохраняет позицию прокрутки.
export function DealChat({ chatId }: { chatId: string }) {
  useLocale()
  const endpoint = '/api/deals/' + chatId
  const work = useApiData<ChatWork[]>('/api/chats/' + chatId + '/work', 2500)
  const workDeals = work.state.status === 'ready' ? work.state.data : emptyWork
  const eligible = workDeals.filter(deal => deal.canSubmit)
  const area = useRef<HTMLDivElement>(null)
  const readMarker = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const cursor = useRef<number | undefined>(undefined)
  const scroll = useRef<'bottom' | { top: number; height: number } | undefined>(undefined)
  const atBottom = useRef(true)
  const previousWorkKey = useRef('')
  const reading = useRef(false)
  const readThrough = useRef(0)
  const pending = useRef<{ clientId: string; text: string } | undefined>(undefined)
  const sending = useRef(false)
  const loadingOlder = useRef(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [animated, setAnimated] = useState<number[]>([])
  const [loading, setLoading] = useState(true)
  const [hasOlder, setHasOlder] = useState(false)
  const [olderBusy, setOlderBusy] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [sendError, setSendError] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [fileError, setFileError] = useState('')
  const canSend = !!text.trim() || files.length > 0
  const [newBelow, setNewBelow] = useState(false)
  const [pollVersion, setPollVersion] = useState(0)
  const workKey = workDeals.flatMap(deal => deal.submissions.map(item => item.id + ':' + item.decision + ':' + deal.cancelled)).join('|')
  const oldest = hasOlder ? messages[0]?.sentAt : undefined
  const timeline: TimelineEntry[] = [
    ...messages.map(item => ({ kind: 'message' as const, item, time: item.sentAt })),
    ...workDeals.flatMap(deal => deal.submissions.filter(item => !oldest || Date.parse(item.submittedAt) >= Date.parse(oldest))
      .map(item => ({ kind: 'work' as const, deal, item, time: item.submittedAt }))),
  ]
  timeline.sort((left, right) => Date.parse(left.time) - Date.parse(right.time))

  function refreshWork() {
    work.reload()
    setPollVersion(version => version + 1)
  }

  const markRead = useCallback(() => {
    const latest = cursor.current
    if (!latest || latest <= readThrough.current || reading.current || document.hidden ||
        !area.current || !nearEnd(area.current)) return
    const marker = readMarker.current?.getBoundingClientRect()
    if (!marker || marker.bottom > window.innerHeight || marker.top < 0) return
    reading.current = true
    void apiRequest(endpoint + '/read', { method: 'PUT', body: JSON.stringify({ through: latest }) })
      .then(() => { readThrough.current = latest })
      .catch(() => { /* The next poll retries the read marker. */ })
      .finally(() => { reading.current = false })
  }, [endpoint])

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    async function poll() {
      try {
        if (document.hidden && cursor.current !== undefined) return
        const previous = cursor.current
        const page = await apiRequest<MessagePage>(endpoint + '/messages' + (previous ? '?after=' + previous : ''),
          { signal: controller.signal })
        if (controller.signal.aborted) return
        if (previous === undefined || previous === 0) setHasOlder(page.hasMore)
        cursor.current = page.items.at(-1)?.id ?? previous ?? 0
        if (page.items.length) {
          if (previous === undefined || (area.current && nearEnd(area.current))) scroll.current = 'bottom'
          else setNewBelow(true)
          if (previous !== undefined) setAnimated(page.items.map(item => item.id))
          setMessages(items => [...items, ...page.items])
        } else markRead()
        setLoading(false)
        setLoadError('')
        if (previous && page.hasMore) {
          timer = window.setTimeout(() => { timer = undefined; void poll() }, 0)
          return
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoading(false)
          setLoadError(messageError(error))
        }
      } finally {
        if (!controller.signal.aborted && timer === undefined) {
          timer = window.setTimeout(() => { timer = undefined; void poll() }, 2500)
        }
      }
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [endpoint, markRead, pollVersion])

  useEffect(() => {
    const marker = readMarker.current
    if (!marker) return
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) markRead()
    })
    observer.observe(marker)
    return () => observer.disconnect()
  }, [markRead])

  useLayoutEffect(() => {
    const list = area.current
    if (!list) return
    const resultChanged = previousWorkKey.current !== workKey
    if (scroll.current === 'bottom') list.scrollTop = list.scrollHeight
    else if (scroll.current) list.scrollTop = scroll.current.top + list.scrollHeight - scroll.current.height
    else if (resultChanged && atBottom.current) list.scrollTop = list.scrollHeight
    scroll.current = undefined
    previousWorkKey.current = workKey
    atBottom.current = nearEnd(list)
    markRead()
  }, [messages, loading, markRead, workKey])

  async function earlier() {
    if (loadingOlder.current || !messages.length) return
    loadingOlder.current = true
    setOlderBusy(true)
    try {
      const page = await apiRequest<MessagePage>(endpoint + '/messages?before=' + messages[0].id)
      const list = area.current
      if (list) scroll.current = { top: list.scrollTop, height: list.scrollHeight }
      setMessages(items => [...page.items, ...items])
      setHasOlder(page.hasMore)
      setLoadError('')
    } catch (error) {
      setLoadError(messageError(error))
    } finally {
      loadingOlder.current = false
      setOlderBusy(false)
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current || !canSend) return
    sending.current = true
    pending.current ??= { clientId: crypto.randomUUID(), text: text.trim() }
    setBusy(true)
    setSendError('')
    const body = new FormData()
    body.set('clientId', pending.current.clientId)
    body.set('text', pending.current.text)
    files.forEach(file => body.append('file', file))
    try {
      await apiRequest(endpoint + '/messages', { method: 'POST', body })
      pending.current = undefined
      setText('')
      setFiles([])
      setFileError('')
      setPollVersion(version => version + 1)
      if (document.activeElement === document.body) input.current?.focus()
    } catch (error) {
      setSendError(messageError(error))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  function latest() {
    if (area.current) area.current.scrollTop = area.current.scrollHeight
    markRead()
    setNewBelow(false)
  }

  return <section className="deal-panel" aria-label={t("Чат сделки")}>
    {hasOlder && <button className="button button-outline" disabled={olderBusy} onClick={() => void earlier()}>
      {olderBusy ? t("Загружаем…") : t("Загрузить предыдущие сообщения")}
    </button>}
    {loading && <p role="status">{t("Загружаем сообщения…")}</p>}
    {loadError && <div className="deal-retry" role="alert"><p>{localizeError(loadError)}</p>
      <button className="button button-outline" onClick={() => setPollVersion(version => version + 1)}>{t("Обновить чат")}</button></div>}
    <div className="deal-messages" ref={area} tabIndex={0} aria-label={t("История сообщений")}
      onScroll={event => {
        atBottom.current = nearEnd(event.currentTarget)
        if (atBottom.current) { setNewBelow(false); markRead() }
      }}>
      {!loading && !loadError && timeline.length === 0 && <p>{t("Сообщений пока нет.")}</p>}
      <ol aria-live="polite" aria-relevant="additions">
        {timeline.map((entry, index) => {
          const date = new Date(entry.time)
          const day = dayFormat().format(date)
          const showDay = index === 0 || dayFormat().format(new Date(timeline[index - 1].time)) !== day
          return entry.kind === 'message' ? <MessageBubble key={'message-' + entry.item.id} item={entry.item} date={date} day={day}
            showDay={showDay} animated={animated.includes(entry.item.id)} />
            : <ChatResultCard key={'work-' + entry.item.id} deal={entry.deal} item={entry.item} day={day} showDay={showDay} refresh={refreshWork} />
        })}
      </ol>
      <div ref={readMarker} className="deal-read-marker" aria-hidden="true" />
    </div>
    {newBelow && <button className="button button-outline" onClick={latest}>{t("К новым сообщениям")}</button>}
    {work.state.status === 'error' && <div className="deal-retry" role="alert"><p>{localizeError(work.state.message)}</p>
      <button type="button" className="button button-outline" onClick={work.reload}>{t("Обновить результаты")}</button></div>}
    <div className="chat-work-actions"><SubmitResult choices={eligible} refresh={refreshWork} /></div>
    <form onSubmit={send} className="record-fields">
      {files.length > 0 && <div className="chat-previews">{files.map((file, index) => <div key={index}>
        <FilePreview file={file} />
        <button type="button" className="button button-outline" aria-label={t("Убрать ") + file.name}
          disabled={busy || !!sendError} onClick={() => setFiles(items => items.filter((_, pos) => pos !== index))}><X size={15} /></button>
      </div>)}</div>}
      {fileError && <p className="form-error" role="alert">{localizeError(fileError)}</p>}
      {sendError && <p className="form-error" role="alert">{localizeError(sendError)}{' '}
        <button type="button" className="work-text-link" onClick={() => { pending.current = undefined; setSendError('') }}>{t("Изменить черновик")}</button></p>}
      <div className="chat-compose">
        <label className="button button-outline chat-file-picker" title={t("Прикрепить до трёх файлов по 5 МБ")}>
          <Paperclip size={18} aria-hidden="true" />
          <input type="file" aria-label={t("Прикрепить файлы")} multiple accept="image/jpeg,image/png,image/webp,application/pdf"
            disabled={busy || !!sendError} onChange={event => {
              const chosen = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              if (files.length + chosen.length > 3 || chosen.some(file => file.size < 1 || file.size > 5 * 1024 * 1024)) {
                setFileError(t("До трёх файлов, до 5 МБ каждый."))
                return
              }
              setFileError('')
              setFiles([...files, ...chosen])
            }} />
        </label>
        <textarea ref={input} aria-label={t("Сообщение")} placeholder={t("Сообщение")} rows={2} maxLength={2000} value={text}
          readOnly={busy || !!sendError} onChange={event => setText(event.target.value)} />
        <button className="button button-red" disabled={busy || !canSend}
          aria-label={busy ? t("Отправляем…") : sendError ? t("Повторить отправку") : t("Отправить сообщение")}>
          <Send size={16} aria-hidden="true" />
          <span className="chat-send-label">{busy ? t("Отправляем…") : sendError ? t("Повторить") : t("Отправить")}</span>
        </button>
      </div>
    </form>
  </section>
}

function ChatResultCard({ deal, item, day, showDay, refresh }: {
  deal: ChatWork; item: Submission; day: string; showDay: boolean; refresh: () => void
}) {
  useLocale()
  const accepted = item.decision === 'accepted'
  const revision = item.decision === 'revision'
  return <>
    {showDay && <li className="chat-day">{day}</li>}
    <li className="work-panel chat-work-card" data-submission-id={item.id}>
      <div className="chat-work-card-heading">
        <strong>{t("Результат работы")}</strong>
        <span className={'work-status-pill' + (accepted ? ' work-status-active' : !deal.cancelled ? ' deal-status-review' : '')}>
          {accepted ? t("Принят") : revision ? t("На доработке") : deal.cancelled ? t("Сделка отменена") : t("На проверке")}
        </span>
      </div>
      <Link className="work-text-link" to={'/deals/' + deal.id}>{deal.placementTitle}</Link>
      <p className="record-meta">{formatPeriod(deal.startDate, deal.endDate)} · {formatTimestamp(item.submittedAt)}</p>
      <ResultContents item={item} />
      {item.feedback && <div className="chat-work-feedback"><strong>{t("Замечания рекламодателя")}</strong><p className="record-description">{item.feedback}</p></div>}
      {deal.canDecide && !item.decision && <DecisionButtons endpoint={'/api/deals/' + deal.id} id={item.id} dealTitle={deal.placementTitle} refresh={refresh} />}
      {accepted && <Link className="button button-outline" to={'/deals/' + deal.id + '#deal-review'}>{t("К завершённой сделке")}</Link>}
    </li>
  </>
}

function MessageLinks({ text }: { text: string }) {
  useLocale()
  const parts: ReactNode[] = []
  let cursor = 0
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>"']+/gi)) {
    const start = match.index
    if (start > 0 && /[\p{L}\p{N}@]/u.test(text[start - 1])) continue
    let link = match[0].replace(/[.,!?;:…]+$/, '')
    while (link.endsWith(')') && (link.match(/\)/g)?.length ?? 0) > (link.match(/\(/g)?.length ?? 0)) {
      link = link.slice(0, -1)
    }
    try {
      const url = new URL(/^www\./i.test(link) ? 'https://' + link : link)
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) continue
      parts.push(text.slice(cursor, start))
      parts.push(<a key={start} className="deal-message-link" href={url.href} target="_blank" rel="noopener noreferrer">{link}</a>)
      cursor = start + link.length
    } catch { /* Keep invalid links as ordinary message text. */ }
  }
  parts.push(text.slice(cursor))
  return <>{parts}</>
}

function MessageBubble({ item, date, day, showDay, animated }: {
  item: Message; date: Date; day: string; showDay: boolean; animated: boolean
}) {
  useLocale()
  return <>
    {showDay && <li className="chat-day">{day}</li>}
    {item.isSystem ? <li className="chat-system-message">
      <p>{systemMessage(item.systemCode, item.systemReason, item.text)}</p>
      <Link className="work-text-link" to={'/deals/' + item.dealId}>{t("К сделке")}{item.dealTitle && ' · ' + item.dealTitle}</Link>
      <time dateTime={item.sentAt}>{timeFormat().format(date)}</time>
    </li> : <li className={'deal-message' + (item.mine ? ' deal-message-mine' : '')} data-new={animated}>
      <div><strong>{item.name}</strong><time dateTime={item.sentAt}>{timeFormat().format(date)}</time></div>
      {item.text && <p><MessageLinks text={item.text} /></p>}
      {item.attachments.length > 0 && <div className="chat-files">
        {item.attachments.map(file => <a key={file.id} href={chatFileUrl(file.id)} className="work-text-link">
          {file.contentType === 'application/pdf' ? <><FileText size={16} aria-hidden="true" />{file.name}</>
            : <img width={110} height={82} src={chatFileUrl(file.id)} alt={file.name} />}
        </a>)}
      </div>}
    </li>}
  </>
}

function FilePreview({ file }: { file: File }) {
  useLocale()
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file.type.startsWith('image/')) { setUrl(''); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url ? <img width={110} height={82} src={url} alt={file.name} /> : <span>{file.name}</span>
}
