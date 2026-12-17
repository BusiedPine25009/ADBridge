import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { FileText, Paperclip, Send, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest, chatFileUrl } from './api'

type Attachment = { id: string; name: string; contentType: string }
type Message = { id: number; dealId: string; isSystem: boolean; text: string; name: string; mine: boolean; sentAt: string; attachments: Attachment[] }
type MessagePage = { items: Message[]; hasMore: boolean }
const timestamp = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })
export const formatTimestamp = (date: string) => timestamp.format(new Date(date))
const dayFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'long' })
const timeFormat = new Intl.DateTimeFormat('ru', { hour: 'numeric', minute: 'numeric' })
const messageError = (error: unknown) => error instanceof Error ? error.message : 'Не удалось обновить чат.'

function nearEnd(list: HTMLDivElement) {
  return list.scrollHeight - list.scrollTop - list.clientHeight < 36
}

export function DealChat({ endpoint }: { endpoint: string }) {
  const area = useRef<HTMLDivElement>(null)
  const readMarker = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const cursor = useRef<number | undefined>(undefined)
  const scroll = useRef<'bottom' | { top: number; height: number } | undefined>(undefined)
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
    if (scroll.current === 'bottom') list.scrollTop = list.scrollHeight
    else if (scroll.current) list.scrollTop = scroll.current.top + list.scrollHeight - scroll.current.height
    scroll.current = undefined
    markRead()
  }, [messages, loading, markRead])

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

  return <section className="deal-panel" aria-label="Чат сделки">
    {hasOlder && <button className="button button-outline" disabled={olderBusy} onClick={() => void earlier()}>
      {olderBusy ? 'Загружаем…' : 'Загрузить предыдущие сообщения'}
    </button>}
    {loading && <p role="status">Загружаем сообщения…</p>}
    {loadError && <div className="deal-retry" role="alert"><p>{loadError}</p>
      <button className="button button-outline" onClick={() => setPollVersion(version => version + 1)}>Обновить чат</button></div>}
    <div className="deal-messages" ref={area} tabIndex={0} aria-label="История сообщений"
      onScroll={event => {
        if (nearEnd(event.currentTarget)) { setNewBelow(false); markRead() }
      }}>
      {!loading && !loadError && messages.length === 0 && <p>Сообщений пока нет.</p>}
      <ol aria-live="polite" aria-relevant="additions">
        {messages.map((item, index) => {
          const date = new Date(item.sentAt)
          const day = dayFormat.format(date)
          return <MessageBubble key={item.id} item={item} date={date} day={day}
            showDay={index === 0 || dayFormat.format(new Date(messages[index - 1].sentAt)) !== day}
            animated={animated.includes(item.id)} />
        })}
      </ol>
      <div ref={readMarker} className="deal-read-marker" aria-hidden="true" />
    </div>
    {newBelow && <button className="button button-outline" onClick={latest}>К новым сообщениям</button>}
    <form onSubmit={send} className="record-fields">
      {files.length > 0 && <div className="chat-previews">{files.map((file, index) => <div key={index}>
        <FilePreview file={file} />
        <button type="button" className="button button-outline" aria-label={'Убрать ' + file.name}
          disabled={busy || !!sendError} onClick={() => setFiles(items => items.filter((_, pos) => pos !== index))}><X size={15} /></button>
      </div>)}</div>}
      {fileError && <p className="form-error" role="alert">{fileError}</p>}
      {sendError && <p className="form-error" role="alert">{sendError}{' '}
        <button type="button" className="work-text-link" onClick={() => { pending.current = undefined; setSendError('') }}>
          Изменить черновик
        </button></p>}
      <div className="chat-compose">
        <label className="button button-outline chat-file-picker" title="Прикрепить до трёх файлов по 5 МБ">
          <Paperclip size={18} aria-hidden="true" />
          <input type="file" aria-label="Прикрепить файлы" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
            disabled={busy || !!sendError} onChange={event => {
              const chosen = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              if (files.length + chosen.length > 3 || chosen.some(file => file.size < 1 || file.size > 5 * 1024 * 1024)) {
                setFileError('До трёх файлов, до 5 МБ каждый.')
                return
              }
              setFileError('')
              setFiles([...files, ...chosen])
            }} />
        </label>
        <textarea ref={input} aria-label="Сообщение" placeholder="Сообщение" rows={2} maxLength={2000} value={text}
          readOnly={busy || !!sendError} onChange={event => setText(event.target.value)} />
        <button className="button button-red" disabled={busy || !canSend}
          aria-label={busy ? 'Отправляем…' : sendError ? 'Повторить отправку' : 'Отправить сообщение'}>
          <Send size={16} aria-hidden="true" />
          <span className="chat-send-label">{busy ? 'Отправляем…' : sendError ? 'Повторить' : 'Отправить'}</span>
        </button>
      </div>
    </form>
  </section>
}

function MessageBubble({ item, date, day, showDay, animated }: {
  item: Message; date: Date; day: string; showDay: boolean; animated: boolean
}) {
  return <>
    {showDay && <li className="chat-day">{day}</li>}
    {item.isSystem ? <li className="chat-system-message">
      <p>{item.text}</p>
      <Link className="work-text-link" to={'/deals/' + item.dealId}>К сделке</Link>
      <time dateTime={item.sentAt}>{timeFormat.format(date)}</time>
    </li> : <li className={'deal-message' + (item.mine ? ' deal-message-mine' : '')} data-new={animated}>
      <div><strong>{item.name}</strong><time dateTime={item.sentAt}>{timeFormat.format(date)}</time></div>
      {item.text && <p>{item.text}</p>}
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
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file.type.startsWith('image/')) { setUrl(''); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url ? <img width={110} height={82} src={url} alt={file.name} /> : <span>{file.name}</span>
}
