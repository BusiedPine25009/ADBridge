// Страница корзины, восстановление записей и подтверждение окончательного удаления.
import { t, useLocale, locale } from '../Localization/LanguageSettings'
import { useRef, useState } from 'react'
import { ArchiveRestore, ClipboardList, PanelsTopLeft, Trash2 } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { apiRequest } from '../Api/ApiClient'
import RecordConfirmDialog from '../Components/RecordConfirmDialog'
import { useWriteAction } from '../Api/useWriteAction'
import { restoreRecord, restoredRecordUrl } from './TrashActions'
import type { OutletTrashContext, TrashRecord } from './TrashActions'
import { DataState, useApiData } from '../Api/ApiData'

type TrashEntry = TrashRecord & { deletedAtUtc: string }
const date = () => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' })

function TrashList({ entries, reload }: { entries: TrashEntry[]; reload: () => void }) {
  useLocale()
  const { clearTrashNotice } = useOutletContext<OutletTrashContext>()
  const inFlight = useRef(new Set<string>())
  const feedback = useRef<HTMLAnchorElement>(null)
  const [pending, setPending] = useState<string[]>([])
  const [restored, setRestored] = useState<string[]>([])
  const [lastRestored, setLastRestored] = useState<TrashEntry>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [deletion, setDeletion] = useState<{ item?: TrashEntry; motion: boolean }>()
  const purge = useWriteAction()
  const entriesLeft = entries.filter(item => !restored.includes(item.kind + item.id))

  async function restore(item: TrashEntry) {
    const key = item.kind + item.id
    if (inFlight.current.has(key)) return
    inFlight.current.add(key)
    setPending(current => [...current, key])
    setErrors(current => ({ ...current, [key]: '' }))
    try {
      await restoreRecord(item)
      clearTrashNotice(item)
      setRestored(current => [...current, key])
      setLastRestored(item)
      requestAnimationFrame(() => feedback.current?.focus())
    } catch (reason) {
      setErrors(current => ({ ...current, [key]: reason instanceof Error ? reason.message : t("Не удалось восстановить запись.") }))
    } finally {
      inFlight.current.delete(key)
      setPending(current => current.filter(currentKey => currentKey !== key))
    }
  }

  return <>
    <div className="work-page-heading">
      <div><h1>{t("Корзина")}</h1><p>{t("Здесь можно восстановить удалённую заявку или площадку.")}</p></div>
      {entriesLeft.length > 0 && <button type="button" className="button button-outline" disabled={pending.length > 0}
        onClick={event => {
          event.currentTarget.focus()
          setDeletion({ motion: event.detail > 0 })
        }}>{t("Очистить корзину")}</button>}
    </div>
    {deletion && <RecordConfirmDialog action={deletion.item ? 'purge' : 'empty'} motion={deletion.motion}
      count={entriesLeft.length} busy={purge.busy} error={purge.error} onDismiss={() => setDeletion(undefined)}
      onConfirm={() => void purge.run(async () => {
        const item = deletion.item
        if (item) {
          await apiRequest('/api/trash/' + item.kind + '/' + item.id, { method: 'DELETE' })
          clearTrashNotice(item)
        } else {
          const ids = (kind: TrashEntry['kind']) => entriesLeft.filter(entry => entry.kind === kind).map(entry => entry.id)
          await apiRequest('/api/trash/empty', { method: 'POST', body: JSON.stringify({ placements: ids('placement'), requests: ids('request') }) })
          entriesLeft.forEach(clearTrashNotice)
        }
        setDeletion(undefined)
        reload()
      })}>
      {purge.error && <button type="button" className="button button-outline" onClick={reload}>{t("Обновить список")}</button>}
    </RecordConfirmDialog>}
    {lastRestored && <div className="record-notice trash-restored">
      <span role="status">{lastRestored.kind === 'placement' ? t("Площадка восстановлена как черновик.") : t("Заявка восстановлена.")}</span>
      <Link ref={feedback} className="work-text-link" to={restoredRecordUrl(lastRestored)}>{t("Открыть запись")}</Link>
    </div>}
    {entriesLeft.length > 0 ? <ul className="work-panel trash-list" aria-label={t("Удалённые записи")}>
      {entriesLeft.map(item => {
        const key = item.kind + item.id
        const isPlacement = item.kind === 'placement'
        const Icon = isPlacement ? PanelsTopLeft : ClipboardList
        const busy = pending.includes(key)
        return <li className="trash-row" key={key} aria-busy={busy}>
          <span className="trash-row-icon"><Icon size={20} aria-hidden="true" /></span>
          <div className="trash-row-copy">
            <h2>{item.title}</h2>
            <p>{isPlacement ? t("Площадка") : t("Заявка")}<span aria-hidden="true"> · </span>
              <time dateTime={item.deletedAtUtc}>{date().format(new Date(item.deletedAtUtc))}</time>
            </p>
            {errors[key] && <p className="form-error" role="alert">{errors[key]}</p>}
          </div>
          <div className="trash-actions"><button type="button" className="button button-outline" disabled={busy} onClick={() => void restore(item)}>
            <ArchiveRestore size={17} aria-hidden="true" />{busy ? t("Восстанавливаем…") : t("Восстановить")}
          </button>
          <button type="button" className="button button-outline" disabled={busy || pending.length > 0} onClick={event => {
            event.currentTarget.focus()
            setDeletion({ item, motion: event.detail > 0 })
          }}>{t("Удалить навсегда")}</button></div>
        </li>
      })}
    </ul> : <section className="work-panel work-empty">
      <span className="work-empty-icon"><Trash2 size={21} aria-hidden="true" /></span>
      <h2>{t("Корзина пуста")}</h2><p>{t("Удалённые заявки и площадки появятся здесь.")}</p>
    </section>}
  </>
}

export default function TrashPage() {
  useLocale()
  const query = useApiData<TrashEntry[]>('/api/trash')
  return <main className="work-page records-page">
    <DataState query={query}>{entries => <TrashList entries={entries} reload={query.reload} />}</DataState>
  </main>
}
