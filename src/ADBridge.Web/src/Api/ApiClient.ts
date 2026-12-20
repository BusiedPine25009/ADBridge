// HTTP-клиент: запросы к ASP.NET Core, cookie сессии, CSRF-токен и обработка ошибок.
import { apiErrorSources } from '../Localization/ApiErrorTranslations'
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/$/, '')


export const photoUrl = (id: string) => apiBaseUrl + '/api/photos/' + encodeURIComponent(id)

export const sharedPhotoUrl = (id: string) => apiBaseUrl + '/api/shared-photos/' + encodeURIComponent(id)

export const chatFileUrl = (id: string) => apiBaseUrl + '/api/chat-files/' + encodeURIComponent(id)

let tokenRequest: Promise<string> | undefined

async function fetchApi(path: string, init: RequestInit = {}) {
  try {
    return await fetch(apiBaseUrl + path, { ...init, credentials: 'include' })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new Error('Не удалось связаться с сервером. Повторите попытку.')
  }
}

async function fetchCsrfToken() {
  const response = await fetchApi('/api/auth/csrf')
  if (!response.ok) throw new Error('Не удалось подготовить защищённый запрос.')
  const body = await response.json() as { token?: string }
  if (!body.token) throw new Error('Сервер не вернул защитный токен.')
  return body.token
}

function csrfToken() {
  tokenRequest ??= fetchCsrfToken().catch(error => {
    tokenRequest = undefined
    throw error
  })
  return tokenRequest
}

// При изменении данных добавляем защитный токен CSRF; cookie сессии отправляется вместе с запросом.
export async function apiRequest<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (mutating) headers.set('X-CSRF-TOKEN', await csrfToken())

  const response = await fetchApi(path, { ...init, method, headers })
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined)
  if (!response.ok) {
    if (response.status === 400 && body?.code === 'csrf_invalid' && mutating && !retried) {
      tokenRequest = undefined
      return apiRequest<T>(path, init, true)
    }
    if (body?.code === 'account_restricted')
      window.dispatchEvent(new CustomEvent('adbridge:restricted', { detail: body.message }))
    const details = body?.errors ? [...new Set(Object.entries(body.errors).flatMap(([field, messages]) =>
      (Array.isArray(messages) ? messages : []).map((message, index) =>
        apiErrorSources[body.errorCodes?.[field]?.[index] ?? field] ?? String(message))))].join('\n') : ''
    const fallback = response.status === 401 ? 'Сессия завершилась. Войдите снова.' : response.status === 403 ? 'Доступ запрещён.' : response.status === 404 ? 'Запись не найдена.' : 'Не удалось выполнить запрос.'
    throw new Error((body?.code !== 'account_restricted' && apiErrorSources[body?.errorCode ?? body?.code]) || body?.message || details || body?.detail || fallback)
  }

  if (['/api/auth/login', '/api/auth/register', '/api/auth/phone/login', '/api/auth/phone/register', '/api/auth/logout'].includes(path)) tokenRequest = undefined
  return body as T
}

export async function apiBlob(path: string, headers?: Record<string, string>, signal?: AbortSignal) {
  const response = await fetchApi(path, { headers, signal })
  if (!response.ok) throw new Error('Фото недоступно.')
  return response.blob()
}
