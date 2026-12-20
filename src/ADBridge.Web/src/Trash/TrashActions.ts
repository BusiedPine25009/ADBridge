// Типы и запросы восстановления из корзины.
import { apiRequest } from '../Api/ApiClient'

export type TrashRecord = {
  kind: 'placement' | 'request'
  id: string
  title: string
}

export type OutletTrashContext = {
  notifyTrash: (record: TrashRecord, motion: boolean) => void
  clearTrashNotice: (record: TrashRecord) => void
}

export function restoreRecord(record: TrashRecord) {
  return apiRequest('/api/trash/' + record.kind + '/' + encodeURIComponent(record.id) + '/restore', { method: 'POST' })
}

export function restoredRecordUrl(record: TrashRecord) {
  return (record.kind === 'placement' ? '/catalog/' : '/requests/') + encodeURIComponent(record.id)
}
