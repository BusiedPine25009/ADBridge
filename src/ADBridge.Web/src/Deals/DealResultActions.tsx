// Общие формы отправки результата, принятия работы и возврата на доработку.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Upload } from 'lucide-react'
import { apiRequest, sharedPhotoUrl } from '../Api/ApiClient'
import { formatPeriod } from '../Localization/DisplayFormatting'
import { PhotoEditor } from '../Components/RecordPhotos'
import type { EditablePhoto } from '../Components/RecordPhotos'
import { useWriteAction } from '../Api/useWriteAction'

export type Submission = {
  id: string; photoId: string | null; photoIds: string[]; link: string | null; comment: string | null
  decision: 'accepted' | 'revision' | null; feedback: string | null; submittedAt: string; decidedAt: string | null
}

export type DealChoice = { id: string; placementTitle: string; startDate: string; endDate: string }

export function ResultContents({ item }: { item: Submission }) {
  useLocale()
  const photos = item.photoIds ?? (item.photoId ? [item.photoId] : [])
  return <>
    {photos.length > 0 && <div className="deal-evidence-grid">
      {photos.map((id, index) => <a className="deal-evidence" href={sharedPhotoUrl(id)} target="_blank" rel="noreferrer" key={id}>
        <img src={sharedPhotoUrl(id)} alt={t("Фото размещения ") + (index + 1)} loading="lazy" />
      </a>)}
    </div>}
    {item.link && <a className="work-text-link" href={item.link} target="_blank" rel="noreferrer">{t("Открыть ссылку ")}<ArrowUpRight size={15} aria-hidden="true" /></a>}
    {item.comment && <p className="record-description">{item.comment}</p>}
  </>
}

export function SubmitResult({ choices, refresh }: { choices: DealChoice[]; refresh: () => void }) {
  useLocale()
  const action = useWriteAction()
  const [photos, setPhotos] = useState<EditablePhoto[]>([])
  const [photoError, setPhotoError] = useState('')
  const [selected, setSelected] = useState('')
  const [openedChoices, setOpenedChoices] = useState<DealChoice[] | null>(null)
  const displayedChoices = openedChoices ?? choices
  const selectedAvailable = choices.some(choice => choice.id === selected)
  const attempt = useRef<{ dealId: string; submissionId: string } | undefined>(undefined)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const saved = useRef(false)
  const title = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photoError) return
    const form = event.currentTarget
    const data = new FormData(form)
    const dealId = selected
    if (!selectedAvailable) return
    if (attempt.current?.dealId !== dealId) attempt.current = { dealId, submissionId: crypto.randomUUID() }
    data.set('submissionId', attempt.current.submissionId)
    photos.forEach(photo => { if (photo.file) data.append('photo', photo.file) })
    void action.run(async () => {
      await apiRequest('/api/deals/' + dealId + '/submissions', { method: 'POST', body: data })
      saved.current = true
      attempt.current = undefined
      form.reset()
      setPhotos([])
      setSelected('')
      dialog.current?.close()
      refresh()
    })
  }
  if (!choices.length && !openedChoices) return null
  return <>
    {!!choices.length && <button ref={trigger} type="button" className="button button-red" aria-haspopup="dialog" onClick={() => {
      saved.current = false
      setOpenedChoices(choices)
      setSelected(choices.length === 1 ? choices[0].id : '')
      dialog.current?.showModal()
      heading.current?.focus()
    }}><Upload size={16} aria-hidden="true" />{t("Сдать работу")}</button>}
    <dialog className="record-confirm work-motion-surface deal-dialog" data-motion="true" ref={dialog} aria-labelledby={title}
      onCancel={event => { if (action.busy) event.preventDefault() }} onClose={() => { setOpenedChoices(null); if (!saved.current) trigger.current?.focus() }}>
      <form className="record-fields deal-form" onSubmit={submit}>
        <h2 id={title} ref={heading} tabIndex={-1}>{t("Сдать работу")}</h2>
        <p>{t("Добавьте фотографии размещения или ссылку на результат. Рекламодатель получит работу на проверку.")}</p>
        {displayedChoices.length > 1 ? <label>{t("Сделка")}<select name="dealId" required value={selected}
          disabled={action.busy} onChange={event => setSelected(event.target.value)}>
          <option value="" disabled>{t("Выберите сделку")}</option>
          {displayedChoices.map(choice => <option key={choice.id} value={choice.id} disabled={!choices.some(current => current.id === choice.id)}>{choice.placementTitle} · {formatPeriod(choice.startDate, choice.endDate)}</option>)}
        </select></label> : displayedChoices[0] && <p className="record-meta">{displayedChoices[0].placementTitle} · {formatPeriod(displayedChoices[0].startDate, displayedChoices[0].endDate)}</p>}
        {selected && !selectedAvailable && <p className="form-error" role="status">{t("Эта сделка больше не доступна для сдачи. Выберите другую сделку или закройте форму.")}</p>}
        <PhotoEditor photos={photos} onChange={value => { setPhotos(value); setPhotoError('') }}
          disabled={action.busy} error={photoError} onError={setPhotoError} title={t("Фото размещения")} />
        <label>{t("Ссылка ")}<span className="optional-label">{t("вместо фото или вместе с ним")}</span>
          <input type="url" name="link" placeholder="https://" maxLength={2000} disabled={action.busy} /></label>
        <label>{t("Комментарий")}<textarea name="comment" maxLength={1000} rows={3} disabled={action.busy} /></label>
        {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
        <div className="record-actions">
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => dialog.current?.close()}>{t("Закрыть")}</button>
          <button className="button button-red" disabled={action.busy || !selectedAvailable}>{action.busy ? t("Отправляем…") : t("Отправить результат")}</button>
        </div>
      </form>
    </dialog>
  </>
}

export type SubmissionDecision = 'accepted' | 'revision'

export function DecisionButtons({ endpoint, id, dealTitle, refresh }: { endpoint: string; id: string; dealTitle: string; refresh: (decision: SubmissionDecision) => void }) {
  useLocale()
  const [decision, setDecision] = useState<SubmissionDecision>()
  return <>
    <p className="record-meta">{t("Результат ожидает вашего решения.")}</p>
    <div className="record-actions">
      <button className="button button-red" aria-haspopup="dialog" onClick={event => { event.currentTarget.focus(); setDecision('accepted') }}>{t("Принять и завершить сделку")}</button>
      <button className="button button-outline" aria-haspopup="dialog" onClick={event => { event.currentTarget.focus(); setDecision('revision') }}>{t("Вернуть на доработку")}</button>
    </div>
    {decision && <DecisionDialog endpoint={endpoint} id={id} dealTitle={dealTitle} decision={decision} dismiss={() => setDecision(undefined)}
      saved={() => { setDecision(undefined); refresh(decision) }} key={decision} />}
  </>
}

function DecisionDialog({ endpoint, id, dealTitle, decision, dismiss, saved }: {
  endpoint: string; id: string; dealTitle: string; decision: SubmissionDecision; dismiss: () => void; saved: () => void
}) {
  useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLTextAreaElement>(null)
  const title = useId()
  const action = useWriteAction()
  const committed = useRef(false)
  const accepting = decision === 'accepted'

  useLayoutEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    if (accepting) heading.current?.focus()
    else feedback.current?.focus()
    return () => {
      element?.close()
      if (!committed.current && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [accepting])

  return <dialog className="record-confirm work-motion-surface deal-dialog" data-motion="true" ref={dialog} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (!action.busy) dismiss() }}>
    <form className="record-fields" onSubmit={event => {
      event.preventDefault()
      const explanation = accepting ? undefined : String(new FormData(event.currentTarget).get('feedback'))
      void action.run(async () => {
        await apiRequest(endpoint + '/submissions/' + id + '/decision', { method: 'PUT', body: JSON.stringify({ decision, feedback: explanation }) })
        committed.current = true
        dialog.current?.close()
        saved()
      })
    }}>
      <h2 id={title} ref={heading} tabIndex={-1}>{accepting ? t("Завершить сделку?") : t("Вернуть на доработку")}</h2>
      <p className="record-meta">{dealTitle}</p>
      {accepting ? <p>{t("Вы подтверждаете, что работа выполнена. Сделка перейдёт в историю, и оба участника смогут оставить отзыв.")}</p>
        : <label>{t("Что нужно исправить")}<textarea ref={feedback} name="feedback" rows={4} maxLength={1000} required disabled={action.busy} /></label>}
      {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
      <div className="record-actions">
        <button type="button" className="button button-outline" disabled={action.busy} onClick={dismiss}>{t("Закрыть")}</button>
        <button className="button button-red" disabled={action.busy}>{action.busy ? t("Сохраняем…") : accepting ? t("Подтвердить завершение") : t("Отправить пояснение")}</button>
      </div>
    </form>
  </dialog>
}

