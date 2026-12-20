// Списки предложений и сделок, согласование суммы и периода размещения.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../Api/ApiClient'
import { DataState, useApiData } from '../Api/ApiData'
import { formatMoney, formatPeriod } from '../Localization/DisplayFormatting'
import type { AdRequest, Placement } from '../Records/RecordTypes'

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
  get pending() { return t("Ожидает ответа") },
  get accepted() { return t("Принято") },
  get declined() { return t("Отклонено") },
  get withdrawn() { return t("Отозвано") },
}
type Offer = Terms & { publisherInitiated: boolean; status: keyof typeof offerStatuses }
type Decision = 'accept' | 'decline' | 'withdraw'

function TermsDetails({ item }: { item: Terms }) {
  useLocale()
  return <>
    <dl className="record-values">
      <div><dt>{t("Сумма")}</dt><dd>{formatMoney(item.amountKzt)}</dd></div>
      <div><dt>{t("Период")}</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>
    </dl>
    {item.comment && <p className="record-description">{item.comment}</p>}
  </>
}

function TermsLinks({ item }: { item: Terms }) {
  useLocale()
  if (!item.placementId && !item.requestId) return null
  return <div className="record-actions trading-card-links">
    {item.placementId && <Link className="work-text-link" to={'/catalog/' + item.placementId}>{t("К площадке ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
    {item.requestId && <Link className="work-text-link" to={'/requests/' + item.requestId}>{t("К заявке ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
  </div>
}

function OfferCard({ item }: { item: Offer }) {
  useLocale()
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
      setError(reason instanceof Error ? reason.message : t("Не удалось обновить предложение."))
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
    {item.publisherInitiated && <p className="record-meta">{t("Отклик на открытую заявку")}</p>}
    <h2>{item.placementTitle}</h2>
    <TermsDetails item={item} />
    {error && <p className="form-error" role="alert">{localizeError(error)}</p>}
    <div className="trading-card-footer">
      <TermsLinks item={item} />
      {status === 'pending' && <div className="record-actions">
        {item.incoming ? <>
          <button className="button button-red" type="button" disabled={busy} onClick={event => void decide('accept', event.detail > 0, event.currentTarget)}>{t("Принять")}</button>
          <button className="button button-outline" type="button" disabled={busy} onClick={event => void decide('decline', event.detail > 0, event.currentTarget)}>{t("Отклонить")}</button>
        </> : <button className="button button-outline" type="button" disabled={busy} onClick={event => void decide('withdraw', event.detail > 0, event.currentTarget)}>{t("Отозвать")}</button>}
      </div>}
      {status === 'accepted' && <Link className="button button-outline" to={'/deals/' + item.id}>{t("Открыть сделку ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
    </div>
  </article>
}

export function OffersPage() {
  useLocale()
  const [search] = useSearchParams()
  const incoming = search.get('direction') !== 'outgoing'
  const query = useApiData<Offer[]>('/api/offers', 5000)
  const { state, hash } = useLocation()
  useEffect(() => {
    if (hash && query.state.status === 'ready') document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' })
  }, [hash, query.state.status])
  return <main className="work-page records-page">
    <div className="work-page-heading">
      <div><h1>{t("Предложения")}</h1><p>{t("Согласуйте сумму и даты размещения.")}</p></div>
    </div>
    {!incoming && typeof state?.sent === 'string' && <p className="record-notice" role="status">
      {state.response ? t("Отклик отправлен.") : t("Предложение отправлено.")} <Link className="work-text-link" to={'/offers?direction=outgoing#offer-' + state.sent}>{t("Посмотреть в исходящих")}</Link>
    </p>}
    <nav className="record-tabs" aria-label={t("Направление предложений")}>
      <Link to="/offers" aria-current={incoming ? 'page' : undefined}>{t("Входящие")}</Link>
      <Link to="/offers?direction=outgoing" aria-current={!incoming ? 'page' : undefined}>{t("Исходящие")}</Link>
    </nav>
    <DataState query={query}>{offers => {
      const visible = offers.filter(item => item.incoming === incoming)
      return visible.length > 0
        ? <div className="record-grid">{visible.map(item => <OfferCard key={item.id} item={item} />)}</div>
        : <section className="work-panel work-empty">
          <h2>{incoming ? t("Входящих предложений пока нет") : t("Исходящих предложений пока нет")}</h2>
          {!incoming && <Link className="work-text-link" to="/requests">{t("Подобрать площадку по заявке ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
        </section>
    }}</DataState>
  </main>
}

export function DealsPage() {
  useLocale()
  const query = useApiData<(Terms & { completed: boolean; cancelled: boolean; awaitingReview: boolean; unread: number })[]>('/api/deals', 5000)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash && query.state.status === 'ready') document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash, query.state.status])
  return <main className="work-page records-page">
    <div className="work-page-heading"><div><h1>{t("Сделки")}</h1><p>{t("Согласованные размещения и их условия.")}</p></div></div>
    <DataState query={query}>{deals => {
      const groups = [
        { title: t("Активные сделки"), items: deals.filter(item => !item.completed && !item.cancelled) },
        { title: t("История сделок"), items: deals.filter(item => item.completed || item.cancelled) },
      ]
      if (!deals.length) return <section className="work-panel work-empty">
        <h2>{t("Сделок пока нет")}</h2><p>{t("Сделка появится после принятия предложения.")}</p>
        <Link className="work-text-link" to="/offers">{t("К предложениям ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
      </section>
      return <div className="deal-stack">{groups.map(({ title, items }) => <section className="profile-section" key={title}>
        <h2>{title}</h2>
        {items.length === 0 ? <p className="record-message">{t("В этом разделе пока нет сделок.")}</p>
          : <div className="record-grid">{items.map(item => <article className="record-card trading-card" key={item.id} id={'deal-' + item.id}>
            <div className="deal-list-status">
              <span className={'work-status-pill' + (item.completed ? ' work-status-active' : item.awaitingReview ? ' deal-status-review' : '')}>
                {item.cancelled ? t("Отменена") : item.completed ? t("Завершена") : item.awaitingReview ? t("На проверке") : t("В работе")}
              </span>
              {item.unread > 0 && <span className="deal-unread">{t("Непрочитанных · ")}{item.unread}</span>}
            </div>
            <h3>{item.placementTitle}</h3>
            <TermsDetails item={item} />
            <div className="trading-card-footer">
              <TermsLinks item={item} />
              <Link className="button button-outline" to={'/deals/' + item.id}>{t("Открыть сделку ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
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
  useLocale()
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
      setError(t("Дата окончания должна быть не раньше даты начала."))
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
      setError(reason instanceof Error ? reason.message : t("Не удалось отправить предложение."))
      setBusy(false)
    } finally {
      saving.current = false
    }
  }

  if (request.isCancelled || request.isArchived || !placement.isPublished || placement.isMine !== response) {
    return <p className="record-message" role="alert">{t("Для этой заявки и площадки предложение недоступно.")}</p>
  }

  return <form className="record-form record-fields" onSubmit={submit} aria-busy={busy}>
    <dl className="record-values">
      <div><dt>{t("Площадка")}</dt><dd>{placement.title}</dd></div>
      <div><dt>{t("Ваша заявка")}</dt><dd>{request.title}</dd></div>
    </dl>
    <label>{t("Предлагаемая сумма, ₸")}<input name="amount" type="number" inputMode="numeric" required min={1} max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={request.budgetKzt ?? ''} />
    </label>
    <div className="record-form-row">
      <label>{t("Дата начала")}<input name="startDate" type="date" required defaultValue={request.startDate ?? ''} /></label>
      <label>{t("Дата окончания")}<input name="endDate" type="date" required defaultValue={request.endDate ?? ''} /></label>
    </div>
    <label>{t("Комментарий ")}<span className="optional-label">{t("необязательно")}</span>
      <textarea name="comment" maxLength={2000} rows={4} />
    </label>
    {error && <p className="form-error" role="alert">{localizeError(error)}</p>}
    <div className="record-actions"><button className="button button-red" disabled={busy}>{busy ? t("Отправляем…") : response ? t("Отправить отклик") : t("Отправить предложение")}</button></div>
  </form>
}

export function OfferEditor() {
  useLocale()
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
      <ArrowLeft size={16} aria-hidden="true" />{fromCatalog ? t("К площадке") : t("К подбору площадок")}
    </Link>
    <div className="work-page-heading"><div><h1>{t("Новое предложение")}</h1><p>{t("Проверьте сумму и обе даты. Владелец площадки увидит эти условия и ваш комментарий.")}</p></div></div>
    {requestId && placementId
      ? <DataState query={request}>{item => <DataState query={placement}>{site =>
        <OfferForm request={item} placement={site} key={item.id + site.id} />
      }</DataState>}</DataState>
      : <p className="record-message" role="alert">{t("Выберите площадку и заявку для предложения.")}</p>}
  </main>
}
