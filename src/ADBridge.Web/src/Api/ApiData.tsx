// Общие хуки загрузки и обновления данных, поиск с задержкой и состояния результата.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { apiRequest } from './ApiClient'
import { normalizeSearch } from '../Components/SearchFilters'

type LoadState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string }

export const errorText = (error: unknown) => error instanceof Error ? error.message : t("Не удалось выполнить запрос.")

// Загружает данные по адресу API, отменяет устаревшие запросы и обновляет экран по интервалу.
export function useApiData<T>(path: string | null, refreshMs = 0, searchFields = '', accessCode?: string) {
  const previousPath = useRef<string | null>(null)
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{ path: string; accessCode?: string; version: number; state: LoadState<T> }>()
  useEffect(() => {
    if (!path) return
    const previous = previousPath.current
    previousPath.current = path
    const delay = searchDelay(previous, path, searchFields)
    const controller = new AbortController()
    async function refresh() {
      if (!path) return
      try {
        const data = await apiRequest<T>(path, { signal: controller.signal, headers: accessCode ? { 'X-Support-Code': accessCode } : undefined })
        if (!controller.signal.aborted) setResult({ path, accessCode, version, state: { status: 'ready', data } })
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => previous?.path === path && previous.accessCode === accessCode &&
          previous.version === version && previous.state.status === 'ready' ? previous
          : { path, accessCode, version, state: { status: 'error', message: errorText(error) } })
      }
    }
    let timer: number | undefined
    async function update() {
      await refresh()
      if (refreshMs && !controller.signal.aborted) timer = window.setTimeout(() => {
        if (document.hidden) timer = window.setTimeout(update, refreshMs)
        else void update()
      }, refreshMs)
    }
    if (delay) timer = window.setTimeout(() => { timer = undefined; void update() }, delay)
    else void update()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [path, version, refreshMs, searchFields, accessCode])
  const state: LoadState<T> = result && result.path === path && result.accessCode === accessCode && (result.version === version || (refreshMs > 0 && result.state.status === 'ready'))
    ? result.state : { status: 'loading' }
  return { state, reload: () => setVersion(current => current + 1) }
}

function searchDelay(previous: string | null, path: string, fields: string) {
  if (!previous || !fields || previous.split('?')[0] !== path.split('?')[0]) return 0
  const before = new URLSearchParams(previous.split('?')[1])
  const after = new URLSearchParams(path.split('?')[1])
  const changed = fields.split(',').filter(field => before.get(field) !== after.get(field))
  return changed.length > 0 && changed.every(field => after.get(field)) ? 300 : 0
}

// Нормализует параметры поиска; задержка применяется лишь при вводе непустого значения.
export function useSearchData<T>(endpoint: string, params: URLSearchParams, fields = 'q') {
  const normalized = new URLSearchParams(params)
  for (const field of fields.split(',')) {
    const value = normalizeSearch(normalized.get(field) ?? '')
    if (value) normalized.set(field, value)
    else normalized.delete(field)
  }
  normalized.sort()
  return useApiData<T>(endpoint + (normalized.size ? '?' + normalized : ''), 0, fields)
}

// Единое отображение загрузки, ошибки с повтором и готового результата.
export function DataState<T>({ query, children, loadingLabel = t("Загружаем данные…") }: {
  query: { state: LoadState<T>; reload: () => void }
  children: (data: T) => ReactNode
  loadingLabel?: string
}) {
  useLocale()
  if (query.state.status === 'loading') return <p className="record-message" role="status">{loadingLabel}</p>
  if (query.state.status === 'error') {
    return <div className="record-message" role="alert">
      <p>{localizeError(query.state.message)}</p>
      <button type="button" className="button button-outline" onClick={query.reload}>{t("Повторить")}</button>
    </div>
  }
  return <>{children(query.state.data)}</>
}
