import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest, sharedPhotoUrl } from './api'
import { DataState, formatMoney, formatPeriod, useApiData } from './WorkspaceRecords'
import { formatTimestamp } from './DealChat'
import { PhotoEditor } from './RecordPhotos'
import type { EditablePhoto } from './RecordPhotos'
import { useWriteAction } from './useWriteAction'
import './collaboration.css'

type Submission = {
  id: string; photoId: string | null; link: string | null; comment: string | null
  decision: 'accepted' | 'revision' | null; feedback: string | null; submittedAt: string; decidedAt: string | null
}
type DealReview = { rating: number; text: string }
type Deal = {
  placementTitle: string; amountKzt: number; startDate: string; endDate: string; comment: string | null
  incoming: boolean; partner: { id: string; name: string } | null
  acceptedAt: string; completed: boolean; cancelledAt: string | null; cancelledByMe: boolean
  cancellationReason: string | null; placementDeleted: boolean; requestDeleted: boolean
  submissions: Submission[]; review: DealReview | null
}

function SubmitResult({ endpoint, refresh }: { endpoint: string; refresh: () => void }) {
  const action = useWriteAction()
  const [photos, setPhotos] = useState<EditablePhoto[]>([])
  const [photoError, setPhotoError] = useState('')
  const id = useRef<string | undefined>(undefined)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photoError) return
    const form = event.currentTarget
    const data = new FormData(form)
    id.current ??= crypto.randomUUID()
    data.set('submissionId', id.current)
    if (photos[0]?.file) data.set('photo', photos[0].file)
    void action.run(async () => {
      await apiRequest(endpoint + '/submissions', { method: 'POST', body: data })
      id.current = undefined
      form.reset()
      setPhotos([])
      refresh()
    })
  }
  return <form className="record-fields deal-form" onSubmit={submit}>
    <h3>Отправить результат</h3>
    <PhotoEditor photos={photos} onChange={value => { setPhotos(value); setPhotoError('') }}
      disabled={action.busy} error={photoError} onError={setPhotoError} limit={1} title="Фото размещения" />
    <label>Ссылка <span className="optional-label">вместо фото или вместе с ним</span>
      <input type="url" name="link" placeholder="https://" maxLength={2000} disabled={action.busy} /></label>
    <label>Комментарий<textarea name="comment" maxLength={1000} rows={3} disabled={action.busy} /></label>
    {action.error && <p className="form-error" role="alert">{action.error}</p>}
    <div className="record-actions"><button className="button button-red" disabled={action.busy}>
      {action.busy ? 'Отправляем…' : 'Отправить результат'}
    </button></div>
  </form>
}

function DecisionButtons({ endpoint, id, refresh }: { endpoint: string; id: string; refresh: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const revision = useRef<HTMLButtonElement>(null)
  const feedbackField = useRef<HTMLTextAreaElement>(null)
  const action = useWriteAction()
  const [returning, setReturning] = useState(false)
  const decisionSaved = useRef(false)

  function decide(decision: 'accepted' | 'revision', feedback?: string) {
    void action.run(async () => {
      await apiRequest(endpoint + '/submissions/' + id + '/decision',
        { method: 'PUT', body: JSON.stringify({ decision, feedback }) })
      decisionSaved.current = true
      dialog.current?.close()
      refresh()
    })
  }

  return <>
    <p className="record-meta">Результат ожидает вашего решения.</p>
    <div className="record-actions">
      <button className="button button-red" disabled={action.busy} onClick={() => decide('accepted')}>Принять результат</button>
      <button ref={revision} className="button button-outline" disabled={action.busy} onClick={() => {
        setReturning(true)
        dialog.current?.showModal()
        feedbackField.current?.focus()
      }}>Вернуть на доработку</button>
    </div>
    {!returning && action.error && <p className="form-error" role="alert">{action.error}</p>}
    <dialog className="record-confirm work-motion-surface deal-dialog" data-motion="true" ref={dialog}
      aria-labelledby="revision-heading" onCancel={event => { if (action.busy) event.preventDefault() }}
      onClose={() => { setReturning(false); if (!decisionSaved.current) revision.current?.focus() }}>
      <form className="record-fields" onSubmit={event => {
        event.preventDefault()
        decide('revision', String(new FormData(event.currentTarget).get('feedback')))
      }}>
        <h3 id="revision-heading">Вернуть на доработку</h3>
        <label>Что нужно исправить<textarea ref={feedbackField} name="feedback" rows={4} maxLength={1000} required disabled={action.busy} /></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="record-actions">
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => dialog.current?.close()}>Закрыть</button>
          <button className="button button-red" disabled={action.busy}>Отправить пояснение</button>
        </div>
      </form>
    </dialog>
  </>
}

function ReviewForm({ endpoint, refresh }: { endpoint: string; refresh: () => void }) {
  const action = useWriteAction()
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
  return <form className="record-fields" onSubmit={submit}>
    <label>Оценка<select name="rating" defaultValue="" required disabled={action.busy}>
      <option value="" disabled>Выберите оценку</option>
      {[5, 4, 3, 2, 1].map(value => <option value={value} key={value}>{value} из 5</option>)}
    </select></label>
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
    if (open) reviewForm.current?.querySelector('select')?.focus()
  }, [open])
  return <section className="work-panel deal-panel">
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
  function afterDecision() {
    heading.current?.focus()
    query.reload()
  }

  return <main className="work-page deal-page work-screen" key={id}>
    <Link className="records-back" to="/deals"><ArrowLeft size={16} aria-hidden="true" />К сделкам</Link>
    <DataState query={query}>{deal => {
      const latest = deal.submissions.at(-1)
      const pending = !deal.cancelledAt && latest && !latest.decision
      return <>
        <div className="work-page-heading"><div><h1>{deal.placementTitle}</h1>
          {deal.partner && <p>{deal.incoming ? 'Рекламодатель' : 'Владелец площадки'} ·{' '}
            <Link className="work-text-link" to={'/profiles/' + deal.partner.id}>{deal.partner.name} <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </p>}</div>
          <div className="deal-list-status"><span className="work-status-pill work-status-active">{deal.cancelledAt ? 'Отменена' : deal.completed ? 'Завершена' : pending ? 'Результат на проверке' : 'В работе'}</span>
          <Link className="button button-outline" to={'/chats/' + id}>К чату</Link>
          {!deal.completed && !deal.cancelledAt && <CancelDeal endpoint={endpoint} onDone={query.reload} />}</div>
        </div>
        <div className="deal-details">
          <div className="deal-stack">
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
                  {item.photoId && <a className="deal-evidence" href={sharedPhotoUrl(item.photoId)} target="_blank" rel="noreferrer">
                    <img src={sharedPhotoUrl(item.photoId)} alt="Фото размещения" /></a>}
                  {item.link && <a className="work-text-link" href={item.link} target="_blank" rel="noreferrer">Открыть ссылку <ArrowUpRight size={15} aria-hidden="true" /></a>}
                  {item.comment && <p className="record-description">{item.comment}</p>}
                  {item.decidedAt && <div className="deal-decision">
                    <strong>{item.decision === 'accepted' ? 'Результат принят' : 'Возвращено на доработку'}</strong>
                    <time dateTime={item.decidedAt}>{formatTimestamp(item.decidedAt)}</time>
                    {item.feedback && <p className="record-description">{item.feedback}</p>}
                  </div>}
                </li>)}
              </ol>
              {pending && !deal.incoming && <DecisionButtons endpoint={endpoint} id={latest.id} refresh={afterDecision} key={latest.id} />}
              {pending && deal.incoming && <p role="status">Результат ожидает проверки рекламодателем.</p>}
              {!pending && deal.incoming && !deal.completed && !deal.cancelledAt && <SubmitResult endpoint={endpoint} refresh={query.reload} />}
              {!latest && !deal.incoming && !deal.cancelledAt && <p>Результат ещё не отправлен.</p>}
            </section>
            <DealReviewSection deal={deal} endpoint={endpoint} refresh={query.reload} key={endpoint} />
          </div>
        </div>
      </>
    }}</DataState>
  </main>
}
