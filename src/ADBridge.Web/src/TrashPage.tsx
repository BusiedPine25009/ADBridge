import { useRef, useState } from 'react'
import { ArchiveRestore, ClipboardList, PanelsTopLeft, Trash2 } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { restoreRecord, restoredRecordUrl } from './trash'
import type { OutletTrashContext, TrashRecord } from './trash'
import { DataState, useApiData } from './WorkspaceRecords'

type TrashEntry = TrashRecord & { deletedAtUtc: string }
const date = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' })

function TrashList({ entries }: { entries: TrashEntry[] }) {
  const { clearTrashNotice } = useOutletContext<OutletTrashContext>()
  const inFlight = useRef(new Set<string>())
  const feedback = useRef<HTMLAnchorElement>(null)
  const [pending, setPending] = useState<string[]>([])
  const [restored, setRestored] = useState<string[]>([])
  const [lastRestored, setLastRestored] = useState<TrashEntry>()
  const [errors, setErrors] = useState<Record<string, string>>({})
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
      setErrors(current => ({ ...current, [key]: reason instanceof Error ? reason.message : 'Не удалось восстановить запись.' }))
    } finally {
      inFlight.current.delete(key)
      setPending(current => current.filter(currentKey => currentKey !== key))
    }
  }

  return <>
    {lastRestored && <div className="record-notice trash-restored">
      <span role="status">{lastRestored.kind === 'placement' ? 'Площадка восстановлена как черновик.' : 'Заявка восстановлена.'}</span>
      <Link ref={feedback} className="work-text-link" to={restoredRecordUrl(lastRestored)}>Открыть запись</Link>
    </div>}
    {entriesLeft.length > 0 ? <ul className="work-panel trash-list" aria-label="Удалённые записи">
      {entriesLeft.map(item => {
        const key = item.kind + item.id
        const isPlacement = item.kind === 'placement'
        const Icon = isPlacement ? PanelsTopLeft : ClipboardList
        const busy = pending.includes(key)
        return <li className="trash-row" key={key} aria-busy={busy}>
          <span className="trash-row-icon"><Icon size={20} aria-hidden="true" /></span>
          <div className="trash-row-copy">
            <h2>{item.title}</h2>
            <p>{isPlacement ? 'Площадка' : 'Заявка'}<span aria-hidden="true"> · </span>
              <time dateTime={item.deletedAtUtc}>{date.format(new Date(item.deletedAtUtc))}</time>
            </p>
            {errors[key] && <p className="form-error" role="alert">{errors[key]}</p>}
          </div>
          <button type="button" className="button button-outline" disabled={busy} onClick={() => void restore(item)}>
            <ArchiveRestore size={17} aria-hidden="true" />{busy ? 'Восстанавливаем…' : 'Восстановить'}
          </button>
        </li>
      })}
    </ul> : <section className="work-panel work-empty">
      <span className="work-empty-icon"><Trash2 size={21} aria-hidden="true" /></span>
      <h2>Корзина пуста</h2><p>Удалённые заявки и площадки появятся здесь.</p>
    </section>}
  </>
}

export default function TrashPage() {
  const query = useApiData<TrashEntry[]>('/api/trash')
  return <main className="work-page records-page">
    <div className="work-page-heading"><div><h1>Корзина</h1><p>Здесь можно восстановить удалённую заявку или площадку.</p></div></div>
    <DataState query={query}>{entries => <TrashList entries={entries} />}</DataState>
  </main>
}
