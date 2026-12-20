// Действие «Предложить размещение» и выбор своей активной заявки.
import { t, useLocale } from '../Localization/LanguageSettings'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DataState, useApiData } from '../Api/ApiData'
import type { AdRequest } from '../Records/RecordTypes'

export function PlacementOfferAction({ placementId }: { placementId: string }) {
  useLocale()
  const [motion, setMotion] = useState<boolean>()
  return <>
    <button type="button" className="button button-red" aria-haspopup="dialog" onClick={event => {
      event.currentTarget.focus()
      setMotion(event.detail > 0)
    }}>{t("Предложить размещение")}</button>
    {motion !== undefined && <PlacementOfferDialog placementId={placementId} motion={motion}
      onDismiss={() => setMotion(undefined)} />}
  </>
}

function PlacementOfferDialog({ placementId, motion, onDismiss }: {
  placementId: string
  motion: boolean
  onDismiss: () => void
}) {
  useLocale()
  const query = useApiData<AdRequest[]>('/api/ad-requests')
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    heading.current?.focus()
    return () => {
      element?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  return <dialog ref={dialog} className="record-confirm work-motion-surface" data-motion={motion}
    aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onDismiss() }}>
    <h2 id={titleId} ref={heading} tabIndex={-1}>{t("Выберите заявку")}</h2>
    <DataState query={query} loadingLabel={t("Загружаем заявки…")}>{requests => {
      const active = requests.filter(request => !request.isCancelled && !request.isArchived)
      if (!active.length) return <>
        <p>{t("У вас пока нет активных заявок.")}</p>
        <div className="record-actions">
          <Link className="button button-red" to="/requests/new">{t("Создать заявку")}</Link>
          <button type="button" className="button button-outline" onClick={onDismiss}>{t("Закрыть")}</button>
        </div>
      </>
      return <form className="record-fields" onSubmit={event => {
        event.preventDefault()
        const requestId = String(new FormData(event.currentTarget).get('request'))
        if (!active.some(request => request.id === requestId)) return
        const params = new URLSearchParams({ request: requestId, placement: placementId, from: 'catalog' })
        navigate('/offers/new?' + params)
      }}>
        <label>{t("Активная заявка")}<select name="request" defaultValue="" required>
            <option value="" disabled>{t("Выберите заявку")}</option>
            {active.map(request => <option key={request.id} value={request.id}>{request.title}</option>)}
          </select>
        </label>
        <div className="record-actions">
          <button className="button button-red">{t("Продолжить")}</button>
          <button type="button" className="button button-outline" onClick={onDismiss}>{t("Закрыть")}</button>
        </div>
      </form>
    }}</DataState>
    {query.state.status !== 'ready' && <div className="record-actions">
      <button type="button" className="button button-outline" onClick={onDismiss}>{t("Закрыть")}</button>
    </div>}
  </dialog>
}
