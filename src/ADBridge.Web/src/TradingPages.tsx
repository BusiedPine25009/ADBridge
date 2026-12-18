import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { apiRequest } from './api'
import { DataState, formatMoney, formatPeriod, useApiData } from './WorkspaceRecords'
import type { AdRequest, Placement } from './WorkspaceRecords'

type Terms = {
  id: string
  placementTitle: string
  placementId: string | null
  requestId: string | null
  incoming: boolean
  amountKzt: number
  startDate: string
  endDate: string
  comment: string | null
}

const offerStatuses = {
  pending: 'Ожидает ответа',
  accepted: 'Принято',
  declined: 'Отклонено',
  withdrawn: 'Отозвано',
}
type Offer = Terms & { publisherInitiated: boolean; status: keyof typeof offerStatuses }
type Decision = 'accept' | 'decline' | 'withdraw'

function TermsDetails({ item }: { item: Terms }) {
  return <>
    <dl className="record-values">
      <div><dt>Сумма</dt><dd>{formatMoney(item.amountKzt)}</dd></div>
      <div><dt>Период</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>
    </dl>
    {item.comment && <p className="record-description">{item.comment}</p>}
  </>
}

function TermsLinks({ item }: { item: Terms }) {
  if (!item.placementId && !item.requestId) return null
  return <div className="record-actions trading-card-links">
    {item.placementId && <Link className="work-text-link" to={'/catalog/' + item.placementId}>К площадке <ArrowUpRight size={15} aria-hidden="true" /></Link>}
    {item.requestId && <Link className="work-text-link" to={'/requests/' + item.requestId}>К заявке <ArrowUpRight size={15} aria-hidden="true" /></Link>}
  </div>
}

function OfferCard({ item }: { item: Offer }) {
  const inFlight = useRef(false)
  const statusLabel = useRef<HTMLSpanElement>(null)
  const [decisionStatus, setDecisionStatus] = useState<Offer['status']>()
  const [motion, setMotion] = useState(false)
  const status = decisionStatus ?? item.status
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function decide(decision: Decision, animate: boolean, trigger: HTMLButtonElement) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/offers/' + item.id + '/' + decision, { method: 'POST' })
      setMotion(animate)
      const statuses = { accept: 'accepted', decline: 'declined', withdraw: 'withdrawn' } as const
      const focused = document.activeElement === trigger || document.activeElement === document.body
      setDecisionStatus(statuses[decision])
      if (focused) requestAnimationFrame(() => statusLabel.current?.focus())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось обновить предложение.')
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }

  return <article id={'offer-' + item.id} className="record-card trading-card" aria-busy={busy}>
    <span ref={statusLabel} tabIndex={-1} role="status"
      className={'work-status-pill offer-status' + (status === 'accepted' ? ' work-status-active' : '')}>
      <span key={status} className="offer-status-label work-motion-surface" data-motion={motion}>{offerStatuses[status]}</span>
    </span>
    {item.publisherInitiated && <p className="record-meta">Отклик на открытую заявку</p>}
    <h2>{item.placementTitle}</h2>
    <TermsDetails item={item} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="trading-card-footer">
      <TermsLinks item={item} />
      {status === 'pending' && <div className="record-actions">
        {item.incoming ? <>
          <button className="button button-red" type="button" disabled={busy} onClick={event => void decide('accept', event.detail > 0, event.currentTarget)}>Принять</button>
          <button className="button button-outline" type="button" disabled={busy} onClick={event => void decide('decline', event.detail > 0, event.currentTarget)}>Отклонить</button>
        </> : <button className="button button-outline" type="button" disabled={busy} onClick={event => void decide('withdraw', event.detail > 0, event.currentTarget)}>Отозвать</button>}
      </div>}
      {status === 'accepted' && <Link className="button button-outline" to={'/deals/' + item.id}>Открыть сделку <ArrowUpRight size={15} aria-hidden="true" /></Link>}
    </div>
  </article>
}

export function OffersPage() {
  const [search] = useSearchParams()
  const incoming = search.get('direction') !== 'outgoing'
  const query = useApiData<Offer[]>('/api/offers', 5000)
  const { state, hash } = useLocation()
  useEffect(() => {
    if (hash && query.state.status === 'ready') document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' })
  }, [hash, query.state.status])
  return <main className="work-page records-page">
    <div className="work-page-heading">
      <div><h1>Предложения</h1><p>Согласуйте сумму и даты размещения.</p></div>
    </div>
    {!incoming && typeof state?.sent === 'string' && <p className="record-notice" role="status">
      {state.response ? 'Отклик отправлен.' : 'Предложение отправлено.'} <Link className="work-text-link" to={'/offers?direction=outgoing#offer-' + state.sent}>Посмотреть в исходящих</Link>
    </p>}
    <nav className="record-tabs" aria-label="Направление предложений">
      <Link to="/offers" aria-current={incoming ? 'page' : undefined}>Входящие</Link>
      <Link to="/offers?direction=outgoing" aria-current={!incoming ? 'page' : undefined}>Исходящие</Link>
    </nav>
    <DataState query={query}>{offers => {
      const visible = offers.filter(item => item.incoming === incoming)
      return visible.length > 0
        ? <div className="record-grid">{visible.map(item => <OfferCard key={item.id} item={item} />)}</div>
        : <section className="work-panel work-empty">
          <h2>{incoming ? 'Входящих предложений пока нет' : 'Исходящих предложений пока нет'}</h2>
          {!incoming && <Link className="work-text-link" to="/requests">Подобрать площадку по заявке <ArrowUpRight size={15} aria-hidden="true" /></Link>}
        </section>
    }}</DataState>
  </main>
}

export function DealsPage() {
  const query = useApiData<(Terms & { completed: boolean; cancelled: boolean; awaitingReview: boolean; unread: number })[]>('/api/deals', 5000)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash && query.state.status === 'ready') document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash, query.state.status])
  return <main className="work-page records-page">
    <div className="work-page-heading"><div><h1>Сделки</h1><p>Согласованные размещения и их условия.</p></div></div>
    <DataState query={query}>{deals => {
      const groups = [
        { title: 'Активные сделки', items: deals.filter(item => !item.completed && !item.cancelled) },
        { title: 'История сделок', items: deals.filter(item => item.completed || item.cancelled) },
      ]
      if (!deals.length) return <section className="work-panel work-empty">
        <h2>Сделок пока нет</h2><p>Сделка появится после принятия предложения.</p>
        <Link className="work-text-link" to="/offers">К предложениям <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </section>
      return <div className="deal-stack">{groups.map(({ title, items }) => <section className="profile-section" key={title}>
        <h2>{title}</h2>
        {items.length === 0 ? <p className="record-message">В этом разделе пока нет сделок.</p>
          : <div className="record-grid">{items.map(item => <article className="record-card trading-card" key={item.id} id={'deal-' + item.id}>
            <div className="deal-list-status">
              <span className={'work-status-pill' + (item.completed ? ' work-status-active' : item.awaitingReview ? ' deal-status-review' : '')}>
                {item.cancelled ? 'Отменена' : item.completed ? 'Завершена' : item.awaitingReview ? 'На проверке' : 'В работе'}
              </span>
              {item.unread > 0 && <span className="deal-unread">Непрочитанных · {item.unread}</span>}
            </div>
            <h3>{item.placementTitle}</h3>
            <TermsDetails item={item} />
            <div className="trading-card-footer">
              <TermsLinks item={item} />
              <Link className="button button-outline" to={'/deals/' + item.id}>Открыть сделку <ArrowUpRight size={15} aria-hidden="true" /></Link>
            </div>
          </article>)}</div>}
      </section>)}</div>
    }}</DataState>
  </main>
}

type OfferRequest = Pick<AdRequest, 'id' | 'title' | 'budgetKzt' | 'startDate' | 'endDate'> &
  Partial<Pick<AdRequest, 'isCancelled' | 'isArchived'>>

export function OfferForm({ request, placement, response = false }: {
  request: OfferRequest; placement: Placement; response?: boolean
}) {
  const navigate = useNavigate()
  const saving = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const data = new FormData(event.currentTarget)
    const startDate = String(data.get('startDate'))
    const endDate = String(data.get('endDate'))
    if (endDate < startDate) {
      setError('Дата окончания должна быть не раньше даты начала.')
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const created = await apiRequest<{ id: string }>(response ? '/api/offers/response' : '/api/offers', { method: 'POST', body: JSON.stringify({
        requestId: request.id, placementId: placement.id, amountKzt: Number(data.get('amount')),
        startDate, endDate, comment: String(data.get('comment')).trim() || null,
      }) })
      navigate('/offers?direction=outgoing', { state: { sent: created.id, response } })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось отправить предложение.')
      setBusy(false)
    } finally {
      saving.current = false
    }
  }

  if (request.isCancelled || request.isArchived || !placement.isPublished || placement.isMine !== response) {
    return <p className="record-message" role="alert">Для этой заявки и площадки предложение недоступно.</p>
  }

  return <form className="record-form record-fields" onSubmit={submit} aria-busy={busy}>
    <dl className="record-values">
      <div><dt>Площадка</dt><dd>{placement.title}</dd></div>
      <div><dt>Ваша заявка</dt><dd>{request.title}</dd></div>
    </dl>
    <label>Предлагаемая сумма, ₸
      <input name="amount" type="number" inputMode="numeric" required min={1} max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={request.budgetKzt ?? ''} />
    </label>
    <div className="record-form-row">
      <label>Дата начала<input name="startDate" type="date" required defaultValue={request.startDate ?? ''} /></label>
      <label>Дата окончания<input name="endDate" type="date" required defaultValue={request.endDate ?? ''} /></label>
    </div>
    <label>Комментарий <span className="optional-label">необязательно</span>
      <textarea name="comment" maxLength={2000} rows={4} />
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="record-actions"><button className="button button-red" disabled={busy}>{busy ? 'Отправляем…' : response ? 'Отправить отклик' : 'Отправить предложение'}</button></div>
  </form>
}

export function OfferEditor() {
  const [search] = useSearchParams()
  const requestId = search.get('request')
  const placementId = search.get('placement')
  const request = useApiData<AdRequest>(requestId && '/api/ad-requests/' + encodeURIComponent(requestId))
  const placement = useApiData<Placement>(placementId && '/api/placements/' + encodeURIComponent(placementId))
  const fromCatalog = search.get('from') === 'catalog' && placementId !== null
  const backUrl = fromCatalog ? '/catalog/' + encodeURIComponent(placementId)
    : requestId ? '/requests/' + encodeURIComponent(requestId) + '/matches' : '/requests'
  return <main className="work-page records-page">
    <Link className="records-back" to={backUrl}>
      <ArrowLeft size={16} aria-hidden="true" />{fromCatalog ? 'К площадке' : 'К подбору площадок'}
    </Link>
    <div className="work-page-heading"><div><h1>Новое предложение</h1><p>Проверьте сумму и обе даты. Владелец площадки увидит эти условия и ваш комментарий.</p></div></div>
    {requestId && placementId
      ? <DataState query={request}>{item => <DataState query={placement}>{site =>
        <OfferForm request={item} placement={site} key={item.id + site.id} />
      }</DataState>}</DataState>
      : <p className="record-message" role="alert">Выберите площадку и заявку для предложения.</p>}
  </main>
}
