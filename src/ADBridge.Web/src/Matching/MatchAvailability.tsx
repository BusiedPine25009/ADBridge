// Текстовая метка занятости площадки на даты заявки.
import { t, useLocale } from '../Localization/LanguageSettings'
export type Availability = 'busy' | 'no_overlap' | 'unknown'

const labels: Record<Availability, string> = {
  get busy() { return t("Занята на эти даты") },
  get no_overlap() { return t("Нет пересечения с известными бронированиями") },
  get unknown() { return t("Доступность требует уточнения") },
}

export function MatchAvailability({ status }: { status: Availability }) {
  useLocale()
  return <div className="match-availability">
    <span className={'work-status-pill match-availability-' + status}>{labels[status]}</span>
    {status === 'busy' && <p className="match-explanation">{t("Период заявки пересекается с датами согласованной сделки.")}</p>}
  </div>
}
