import { useId, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

export default function RecordConfirmDialog({ action, motion, busy, error, offersUrl, onConfirm, onDismiss }: {
  action: 'trash' | 'cancel'
  motion: boolean
  busy: boolean
  error: string
  offersUrl: string
  onConfirm: (motion: boolean) => void
  onDismiss: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  const heading = useId()
  const description = useId()
  const trash = action === 'trash'

  useLayoutEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    dismiss.current?.focus()
    return () => {
      element?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  return <dialog className="record-confirm work-motion-surface" ref={dialog} data-motion={motion}
    aria-labelledby={heading} aria-describedby={description} aria-busy={busy}
    onCancel={event => {
      event.preventDefault()
      if (!busy) onDismiss()
    }}>
    <h2 id={heading}>{trash ? 'Переместить в корзину?' : 'Отменить заявку?'}</h2>
    <p id={description}>{trash
      ? 'Запись исчезнет из списка. Её можно вернуть из корзины вместе с фотографиями.'
      : 'Заявка останется в списке, но её редактирование станет недоступно.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="record-actions">
      <button ref={dismiss} type="button" className="button button-outline" disabled={busy} onClick={onDismiss}>Оставить запись</button>
      <button type="button" className="button button-red" disabled={busy} onClick={event => onConfirm(event.detail > 0)}>
        {busy ? 'Сохраняем…' : trash ? 'Переместить в корзину' : 'Подтвердить отмену'}
      </button>
      {trash && error.includes('предложения') && <Link className="work-text-link" to={offersUrl}>К предложениям</Link>}
    </div>
  </dialog>
}
