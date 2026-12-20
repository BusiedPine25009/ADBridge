// Переключение RU/KK/EN, сохранение выбора, локализация системных кодов и ошибок.
import { useSyncExternalStore } from 'react'
import { translations } from './InterfaceTranslations'

export type Language = 'ru' | 'kk' | 'en'
function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem('adbridge.language')
    if (saved === 'kk' || saved === 'en') return saved
  } catch {}
  return 'ru'
}
let language = initialLanguage()
const subscribers = new Set<() => void>()
const canonical = new Map<string, string>()
for (const [source, values] of Object.entries(translations)) {
  for (const value of values) canonical.set(value, source)
}

export function t(source: string): string {
  const key = source.trim().replace(/\s+/g, ' ')
  const values = translations[key]
  if (!values || language === 'ru') return source
  return source.replace(/\S(?:[\s\S]*\S)?/, values[language === 'en' ? 0 : 1])
}

// Errors may have been produced before the language changed.
export function localizeError(source: string): string {
  const restriction = 'Доступ к аккаунту ограничен. Причина: '
  if (source.startsWith(restriction)) {
    const tail = source.slice(restriction.length)
    return t(restriction) + tail.replace(/ Срок не установлен\.$/, value => t(value))
      .replace(/ До (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) UTC\.$/, (_, value: string) =>
        ' ' + t('До') + ' ' + new Date(value.replace(' ', 'T') + ':00Z').toLocaleString(locale()))
  }
  return source.split('\n').map(part => t(canonical.get(part) ?? part)).join(' ')
}
export const locale = () => ({ ru: 'ru-RU', kk: 'kk-KZ', en: 'en-US' }[language])
export const formatNumber = (number: number, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale(), options).format(number)
function applyLanguage() {
  document.documentElement.lang = language
  document.title = t('ADBridge — реклама там, где люди')
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('ADBridge помогает компаниям находить рекламу у блогеров и на транспорте.'))
}
function subscribe(callback: () => void) {
  subscribers.add(callback)
  return () => { subscribers.delete(callback) }
}
export function useLocale() {
  return useSyncExternalStore(subscribe, () => language)
}
// Меняем язык сразу для подписанных компонентов и сохраняем выбор в localStorage.
export function setLanguage(value: Language) {
  if (language === value) return
  language = value
  try { localStorage.setItem('adbridge.language', value) } catch {}
  applyLanguage()
  subscribers.forEach(callback => callback())
}
export function LanguageToggle() {
  const current = useLocale()
  return <select className="language-toggle" aria-label={t('Язык интерфейса')} value={current}
    onChange={event => setLanguage(event.target.value as Language)}>
    <option value="ru" lang="ru">RU</option>
    <option value="kk" lang="kk">KK</option>
    <option value="en" lang="en">EN</option>
  </select>
}
applyLanguage()

const systemMessages: Record<string, string> = {
  deal_agreed: 'Новая сделка согласована',
  result_submitted: 'Исполнитель отправил результат на проверку.',
  revision_requested: 'Рекламодатель вернул работу на доработку.',
  deal_completed: 'Сделка успешно завершена.',
  deal_cancelled: 'Сделка отменена. Причина:',
  attachment: 'Вложение',
}
export function systemMessage(code: string | null | undefined, reason: string | null | undefined, original: string): string {
  return code && systemMessages[code] ? t(systemMessages[code]) + (reason ? ' ' + reason : '') : original
}
const matchReasons: Record<string, string> = {
  same_city: 'Совпадает город.',
  same_format: 'Совпадает формат.',
  country_match: 'Совпадает страна.',
}
export function matchExplanation(reasons: string[] | undefined, original: string) {
  return reasons ? reasons.filter(code => code in matchReasons).map(code => t(matchReasons[code])).join(' ') : original
}
