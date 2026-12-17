import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export default function RecordConfirmDialog({ action, motion, busy, error, offersUrl, count, children, confirmDisabled, onConfirm, onDismiss }: {
  action: 'trash' | 'cancel' | 'portfolio' | 'purge' | 'empty'
  motion: boolean
  busy: boolean
  error: string
  offersUrl?: string
  count?: number
  children?: ReactNode
  confirmDisabled?: boolean
  onConfirm: (motion: boolean) => void
  onDismiss: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  const heading = useId()
  const description = useId()
  const copy = {
    trash: ['Переместить в корзину?', 'Запись исчезнет из списка. Её можно вернуть из корзины вместе с фотографиями.', 'Оставить запись', 'Переместить в корзину'],
    cancel: ['Отменить заявку?', 'Заявка останется в списке, но её редактирование станет недоступно.', 'Оставить запись', 'Подтвердить отмену'],
    purge: ['Удалить запись навсегда?', 'Восстановить запись будет невозможно. История сделок, переписка и вложения сделок сохранятся.', 'Оставить запись', 'Удалить навсегда'],
    empty: ['Очистить корзину?', 'Записей в корзине — ' + count + '. После очистки их нельзя восстановить. История сделок, переписка и вложения сделок сохранятся.', 'Оставить записи', 'Очистить корзину'],
    portfolio: ['Удалить работу?', 'Работа и её фотография исчезнут из портфолио.', 'Оставить работу', 'Удалить работу'],
  }[action]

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
    <h2 id={heading}>{copy[0]}</h2>
    <p id={description}>{copy[1]}</p>
    {children}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="record-actions">
      <button ref={dismiss} type="button" className="button button-outline" disabled={busy} onClick={onDismiss}>{copy[2]}</button>
      <button type="button" className="button button-red" disabled={busy || confirmDisabled} onClick={event => onConfirm(event.detail > 0)}>
        {busy ? 'Сохраняем…' : copy[3]}
      </button>
      {offersUrl && error.includes('предложения') && <Link className="work-text-link" to={offersUrl}>К предложениям</Link>}
    </div>
  </dialog>
}
