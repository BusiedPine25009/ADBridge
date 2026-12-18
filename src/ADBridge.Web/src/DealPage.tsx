import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Check, Star } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest } from './api'
import { DataState, formatMoney, formatPeriod, useApiData } from './WorkspaceRecords'
import { formatTimestamp } from './DealChat'
import { DecisionButtons, ResultContents, SubmitResult } from './DealResultActions'
import type { Submission, SubmissionDecision } from './DealResultActions'
import { useWriteAction } from './useWriteAction'
import './collaboration.css'

type DealReview = { rating: number; text: string }
type Deal = {
  placementTitle: string; amountKzt: number; startDate: string; endDate: string; comment: string | null
  incoming: boolean; partner: { id: string; name: string } | null
  acceptedAt: string; completed: boolean; cancelledAt: string | null; cancelledByMe: boolean
  cancellationReason: string | null; placementDeleted: boolean; requestDeleted: boolean
  submissions: Submission[]; review: DealReview | null
}

function ReviewForm({ endpoint, refresh }: { endpoint: string; refresh: () => void }) {
  const action = useWriteAction()
  const [rating, setRating] = useState(0)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void action.run(async () => {
      await apiRequest(endpoint + '/review', {
        method: 'POST', body: JSON.stringify({ rating: Number(data.get('rating')), text: data.get('text') }),
      })
      refresh()
    })
  }
  return <form className="record-fields deal-review-form" onSubmit={submit}>
    <fieldset className="deal-rating-field">
      <legend>Оценка</legend>
      <div className="deal-rating-options">
        {[1, 2, 3, 4, 5].map(value => <label className="deal-rating-choice" key={value}>
          <input type="radio" name="rating" value={value} aria-label={value + ' из 5'} checked={rating === value}
            onChange={() => setRating(value)} required disabled={action.busy} />
          <Star fill={rating >= value ? 'currentColor' : 'none'} className={rating >= value ? 'deal-star-selected' : ''} aria-hidden="true" />
        </label>)}
        <span className="record-meta">{rating ? rating + ' из 5' : 'Выберите оценку'}</span>
      </div>
    </fieldset>
    <label>Короткий отзыв<textarea name="text" required maxLength={600} rows={3} disabled={action.busy} /></label>
    {action.error && <p className="form-error" role="alert">{action.error}</p>}
    <div className="record-actions"><button className="button button-red" disabled={action.busy}>Оставить отзыв</button></div>
  </form>
}

function CancelDeal({ endpoint, onDone }: { endpoint: string; onDone: () => void }) {
  const opener = useRef<HTMLButtonElement>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const title = useId()
  const action = useWriteAction()
  return <>
    <button type="button" className="button button-outline" ref={opener} onClick={() => modal.current?.showModal()}>
      Отменить сделку
    </button>
    <dialog ref={modal} className="record-confirm work-motion-surface deal-dialog" data-motion="true"
      aria-labelledby={title} onCancel={event => { if (action.busy) event.preventDefault() }}
      onClose={() => opener.current?.focus()}>
      <form className="record-fields" onSubmit={event => {
        event.preventDefault()
        const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
        void action.run(async () => {
          await apiRequest(endpoint + '/cancel', { method: 'POST', body: JSON.stringify({ reason }) })
          modal.current?.close()
          onDone()
        })
      }}>
        <h2 id={title}>Отменить сделку?</h2>
        <p>Другая сторона получит уведомление и увидит причину в чате. Сделка перейдёт в историю вместе с условиями, перепиской и вложениями.</p>
        <label>Причина отмены<textarea name="reason" required maxLength={600} rows={4} disabled={action.busy} /></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="record-actions">
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => modal.current?.close()}>Оставить сделку</button>
          <button type="submit" className="button button-red" disabled={action.busy}>Подтвердить отмену</button>
        </div>
      </form>
    </dialog>
  </>
}

function DealReviewSection({ deal, endpoint, refresh }: { deal: Deal; endpoint: string; refresh: () => void }) {
  const [open, setOpen] = useState(false)
  const reviewForm = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (open) reviewForm.current?.querySelector<HTMLInputElement>('input[name=rating]')?.focus()
  }, [open])
  return <section id="deal-review" className="work-panel deal-panel">
    <h2>Отзыв о партнёре</h2>
    {deal.review ? <div role="status"><strong>Отзыв опубликован · {deal.review.rating} из 5</strong>
      <p className="record-description">{deal.review.text}</p></div>
      : deal.cancelledAt ? <p>Отзывы доступны участникам завершённых сделок.</p>
      : !deal.completed ? <p>Оставить отзыв можно после приёмки размещения.</p>
      : open ? <div ref={reviewForm}><ReviewForm endpoint={endpoint} refresh={refresh} /></div>
      : <button type="button" className="button button-red" onClick={() => setOpen(true)}>Оставить отзыв</button>}
  </section>
}

export function DealPage() {
  const { id } = useParams()
  const endpoint = '/api/deals/' + id
  const query = useApiData<Deal>(endpoint, 4000)
  const heading = useRef<HTMLHeadingElement>(null)
  const successHeading = useRef<HTMLHeadingElement>(null)
  const [focusCompleted, setFocusCompleted] = useState(false)
  const completed = query.state.status === 'ready' && query.state.data.completed
  useLayoutEffect(() => {
    if (completed && focusCompleted) {
      successHeading.current?.focus({ preventScroll: true })
      successHeading.current?.scrollIntoView({ block: 'center' })
      setFocusCompleted(false)
    }
  }, [completed, focusCompleted])

  function afterDecision(decision?: SubmissionDecision) {
    if (decision === 'accepted') setFocusCompleted(true)
    else heading.current?.focus()
    query.reload()
  }

  return <main className="work-page deal-page work-screen" key={id}>
    <Link className="records-back" to="/deals"><ArrowLeft size={16} aria-hidden="true" />К сделкам</Link>
    <DataState query={query}>{deal => {
      const latest = deal.submissions.at(-1)
      const active = !deal.cancelledAt && !deal.completed
      const pending = active && latest && !latest.decision
      return <>
        <div className="work-page-heading"><div><h1>{deal.placementTitle}</h1>
          {deal.partner && <p>{deal.incoming ? 'Рекламодатель' : 'Владелец площадки'} ·{' '}
            <Link className="work-text-link" to={'/profiles/' + deal.partner.id}>{deal.partner.name} <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </p>}</div>
          <div className="deal-list-status deal-heading-actions">
            <span className={'work-status-pill' + (deal.completed ? ' work-status-active' : pending ? ' deal-status-review' : '')}>
              {deal.cancelledAt ? 'Отменена' : deal.completed ? 'Завершена' : pending ? 'На проверке' : 'В работе'}
            </span>
            {active && deal.incoming && !pending && id && <SubmitResult choices={[{ id, placementTitle: deal.placementTitle, startDate: deal.startDate, endDate: deal.endDate }]} refresh={afterDecision} />}
            <Link className="button button-outline" to={'/chats/' + id}>К чату</Link>
            {active && <CancelDeal endpoint={endpoint} onDone={query.reload} />}
          </div>
        </div>
        <div className="deal-details">
          <div className="deal-stack">
            {deal.completed && <section className="work-panel deal-success" role="status">
              <span className="deal-success-icon"><Check aria-hidden="true" /></span>
              <div><h2 ref={successHeading} tabIndex={-1}>Поздравляем! Сделка успешно завершена</h2>
                {!deal.review && <p>Оцените работу партнёра. <a className="work-text-link" href="#deal-review">Оставить отзыв <ArrowUpRight size={15} aria-hidden="true" /></a></p>}
              </div>
            </section>}
            <section className="work-panel deal-panel">
              <h2>Условия</h2>
              {(deal.placementDeleted || deal.requestDeleted) && <p className="record-message">
                {deal.placementDeleted && 'Площадка удалена.'}{deal.requestDeleted && ' Заявка удалена.'}
              </p>}
              {deal.cancelledAt && <p className="record-message">
                {deal.cancelledByMe ? 'Вы отменили сделку' : 'Другой участник отменил сделку'} · {formatTimestamp(deal.cancelledAt)}.
                {' '}{deal.cancellationReason}
              </p>}
              <dl className="record-values">
                <div><dt>Согласованная сумма</dt><dd>{formatMoney(deal.amountKzt)}</dd></div>
                <div><dt>Период</dt><dd>{formatPeriod(deal.startDate, deal.endDate)}</dd></div>
              </dl>
              {deal.comment && <p className="record-description">{deal.comment}</p>}
            </section>
            <section className="work-panel deal-panel">
              <h2 ref={heading} tabIndex={-1}>Подтверждение размещения</h2>
              <ol className="deal-history">
                <li><strong>Предложение принято</strong><time dateTime={deal.acceptedAt}>{formatTimestamp(deal.acceptedAt)}</time></li>
                {deal.submissions.map(item => <li key={item.id}>
                  <strong>Результат отправлен</strong><time dateTime={item.submittedAt}>{formatTimestamp(item.submittedAt)}</time>
                  <ResultContents item={item} />
                  {item.decidedAt && <div className="deal-decision">
                    <strong>{item.decision === 'accepted' ? 'Результат принят' : 'Возвращено на доработку'}</strong>
                    <time dateTime={item.decidedAt}>{formatTimestamp(item.decidedAt)}</time>
                    {item.feedback && <p className="record-description">{item.feedback}</p>}
                  </div>}
                </li>)}
              </ol>
              {pending && !deal.incoming && <DecisionButtons endpoint={endpoint} id={latest.id} dealTitle={deal.placementTitle} refresh={afterDecision} key={latest.id} />}
              {pending && deal.incoming && <p role="status">Результат ожидает проверки рекламодателем.</p>}
              {active && !pending && deal.incoming && <p>{latest ? 'Исправьте замечания и сдайте работу повторно.' : 'Когда размещение будет готово, нажмите «Сдать работу».'}</p>}
              {!latest && !deal.incoming && !deal.cancelledAt && <p>Результат ещё не отправлен.</p>}
            </section>
            <DealReviewSection deal={deal} endpoint={endpoint} refresh={query.reload} key={endpoint} />
          </div>
        </div>
      </>
    }}</DataState>
  </main>
}
