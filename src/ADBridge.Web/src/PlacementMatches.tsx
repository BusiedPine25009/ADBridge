import { ArrowLeft, ArrowUpRight, CalendarDays, Search } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { MatchAvailability } from './MatchAvailability'
import type { Availability } from './MatchAvailability'
import { DataState, formatMoney, formatPeriod, useApiData } from './WorkspaceRecords'

type PlacementMatch = {
  id: string
  title: string
  city: string | null
  format: string
  priceKzt: number | null
  priceLabel: string
  explanation: string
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
  price: 'итоговую цену', country: 'страну размещения',
  audienceCountry: 'страну аудитории', period: 'период размещения',
}

export default function PlacementMatches() {
  const { id } = useParams()
  const requestUrl = '/requests/' + id
  const query = useApiData<MatchResults>('/api/ad-requests/' + id + '/matches')

  return <main className="work-page">
    <Link to={requestUrl} className="records-back"><ArrowLeft size={16} aria-hidden="true" />К заявке</Link>
    <div className="work-page-heading"><div><h1>Подбор площадок</h1><p>Опубликованные площадки по условиям вашей заявки.</p></div></div>
    <DataState query={query} loadingLabel="Подбираем площадки…">{results => <>
      <section className="work-panel match-context" aria-label="Заявка и даты">
        <CalendarDays size={20} aria-hidden="true" />
        <div>
          <Link className="work-text-link" to={requestUrl}>{results.requestTitle}</Link>
          <p>{formatPeriod(results.startDate, results.endDate)}</p>
          {results.noFilters && <p>Фильтры не заданы. Показываем до {results.limit} опубликованных площадок.</p>}
        </div>
      </section>
      {results.items.length > 0 ? <div className="record-grid" aria-label="Найденные площадки">
        {results.items.map(item => {
          const clarify = item.clarify.filter(field => field !== 'availability')
          return <article key={item.id} className="record-card match-card">
            <p className="record-meta">{item.city ? item.city + ' · ' : ''}{item.format}</p>
            <h2>{item.title}</h2>
            {item.explanation && <p className="match-explanation">{item.explanation}</p>}
            <MatchAvailability status={item.availability} />
            {clarify.length > 0 && <p className="match-explanation">
              Уточнить {clarify.map(field => clarificationLabels[field] ?? field).join(', ')}.
            </p>}
            <dl className="match-price"><div><dt>{item.priceLabel}</dt><dd>{formatMoney(item.priceKzt)}</dd></div></dl>
            <div className="record-actions">
              {item.canOffer && <Link className="button button-red" to={'/offers/new?' + new URLSearchParams({ request: id ?? '', placement: item.id })}>Предложить размещение</Link>}
              <Link className="work-text-link" to={'/catalog/' + item.id}>
                Открыть площадку <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>
        })}
      </div> : <section className="work-panel work-empty">
        <span className="work-empty-icon"><Search size={21} aria-hidden="true" /></span>
        <h2>Подходящих площадок пока нет</h2>
        <p>В каталоге нет опубликованных площадок по заданным условиям. Можно проверить выдачу позже.</p>
        <button type="button" className="button button-outline" onClick={query.reload}>Повторить подбор</button>
      </section>}
    </>}</DataState>
  </main>
}
