// Результаты C++-подбора с объяснениями, ценой и доступностью.
import { t, useLocale, matchExplanation } from '../Localization/LanguageSettings'
import { ArrowLeft, ArrowUpRight, CalendarDays, Search } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { MatchAvailability } from './MatchAvailability'
import type { Availability } from './MatchAvailability'
import { DataState, useApiData } from '../Api/ApiData'
import { formatMoney, formatPeriod } from '../Localization/DisplayFormatting'

type PlacementMatch = {
  id: string
  title: string
  city: string | null
  format: string
  priceKzt: number | null
  priceLabel: string
  reasons: string[]; explanation: string
  clarify: string[]
  availability: Availability
  canOffer: boolean
}
type MatchResults = {
  requestTitle: string
  startDate: string | null
  endDate: string | null
  noFilters: boolean
  limit: number
  items: PlacementMatch[]
}

const clarificationLabels: Record<string, string> = {
  get price() { return t("итоговую цену") }, get country() { return t("страну размещения") },
  get audienceCountry() { return t("страну аудитории") }, get period() { return t("период размещения") },
}

// Загружает проверенные сервером результаты C++ для конкретной заявки.
export default function PlacementMatches() {
  useLocale()
  const { id } = useParams()
  const requestUrl = '/requests/' + id
  const query = useApiData<MatchResults>('/api/ad-requests/' + id + '/matches')

  return <main className="work-page">
    <Link to={requestUrl} className="records-back"><ArrowLeft size={16} aria-hidden="true" />{t("К заявке")}</Link>
    <div className="work-page-heading"><div><h1>{t("Подбор площадок")}</h1><p>{t("Опубликованные площадки по условиям вашей заявки.")}</p></div></div>
    <DataState query={query} loadingLabel={t("Подбираем площадки…")}>{results => <>
      <section className="work-panel match-context" aria-label={t("Заявка и даты")}>
        <CalendarDays size={20} aria-hidden="true" />
        <div>
          <Link className="work-text-link" to={requestUrl}>{results.requestTitle}</Link>
          <p>{formatPeriod(results.startDate, results.endDate)}</p>
          {results.noFilters && <p>{t("Фильтры не заданы. Показываем до ")}{results.limit}{t(" опубликованных площадок.")}</p>}
        </div>
      </section>
      {results.items.length > 0 ? <div className="record-grid" aria-label={t("Найденные площадки")}>
        {results.items.map(item => {
          const clarify = item.clarify.filter(field => field !== 'availability')
          return <article key={item.id} className="record-card match-card">
            <p className="record-meta">{item.city ? item.city + ' · ' : ''}{t(item.format)}</p>
            <h2>{item.title}</h2>
            {item.explanation && <p className="match-explanation">{matchExplanation(item.reasons, item.explanation)}</p>}
            <MatchAvailability status={item.availability} />
            {clarify.length > 0 && <p className="match-explanation">{t("Уточнить ")}{clarify.map(field => clarificationLabels[field] ?? field).join(', ')}.
            </p>}
            <dl className="match-price"><div><dt>{t(item.priceLabel)}</dt><dd>{formatMoney(item.priceKzt)}</dd></div></dl>
            <div className="record-actions">
              {item.canOffer && <Link className="button button-red" to={'/offers/new?' + new URLSearchParams({ request: id ?? '', placement: item.id })}>{t("Предложить размещение")}</Link>}
              <Link className="work-text-link" to={'/catalog/' + item.id}>{t("Открыть площадку ")}<ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>
        })}
      </div> : <section className="work-panel work-empty">
        <span className="work-empty-icon"><Search size={21} aria-hidden="true" /></span>
        <h2>{t("Подходящих площадок пока нет")}</h2>
        <p>{t("В каталоге нет опубликованных площадок по заданным условиям. Можно проверить выдачу позже.")}</p>
        <button type="button" className="button button-outline" onClick={query.reload}>{t("Повторить подбор")}</button>
      </section>}
    </>}</DataState>
  </main>
}
