// Диалог подтверждения действий с записью и управлением фокусом.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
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
  useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  const heading = useId()
  const description = useId()
  const copy = {
    trash: [t("Переместить в корзину?"), t("Запись исчезнет из списка. Её можно вернуть из корзины вместе с фотографиями."), t("Оставить запись"), t("Переместить в корзину")],
    cancel: [t("Отменить заявку?"), t("Заявка останется в списке, но её редактирование станет недоступно."), t("Оставить запись"), t("Подтвердить отмену")],
    purge: [t("Удалить запись навсегда?"), t("Восстановить запись будет невозможно. История сделок, переписка и вложения сделок сохранятся."), t("Оставить запись"), t("Удалить навсегда")],
    empty: [t("Очистить корзину?"), t("Записей в корзине — ") + count + t(". После очистки их нельзя восстановить. История сделок, переписка и вложения сделок сохранятся."), t("Оставить записи"), t("Очистить корзину")],
    portfolio: [t("Удалить работу?"), t("Работа и её фотография исчезнут из портфолио."), t("Оставить работу"), t("Удалить работу")],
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
    {error && <p className="form-error" role="alert">{localizeError(error)}</p>}
    <div className="record-actions">
      <button ref={dismiss} type="button" className="button button-outline" disabled={busy} onClick={onDismiss}>{copy[2]}</button>
      <button type="button" className="button button-red" disabled={busy || confirmDisabled} onClick={event => onConfirm(event.detail > 0)}>
        {busy ? t("Сохраняем…") : copy[3]}
      </button>
      {offersUrl && error.includes('предложения') && <Link className="work-text-link" to={offersUrl}>{t("К предложениям")}</Link>}
    </div>
  </dialog>
}
