// Локализованное отображение дат, периода размещения и денежных сумм в тенге.
import { t, locale } from './LanguageSettings'

const tenge = () => new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 })
const dates = () => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const formatDate = (date: string) => dates().format(new Date(date))
export function formatPeriod(start: string | null, end: string | null) {
  if (start && end) return formatDate(start) + ' — ' + formatDate(end)
  if (start) return t("С ") + formatDate(start)
  if (end) return t("По ") + formatDate(end)
  return t("По договорённости")
}

export const formatMoney = (amount: number | null) => amount === null ? t("По договорённости") : tenge().format(amount) + ' ₸'
