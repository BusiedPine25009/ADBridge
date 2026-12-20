// Поиск публичных заявок, открытие условий и форма отклика владельца площадки.
import { t, useLocale, locale } from '../Localization/LanguageSettings'
import { useState } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { DataState, useApiData, useSearchData } from '../Api/ApiData'
import { formatMoney, formatPeriod } from '../Localization/DisplayFormatting'
import { SearchField, useUrlFilters } from '../Components/SearchFilters'
import type { AdRequest, Catalog } from '../Records/RecordTypes'
import { ReportButton } from '../Admin/ReportPages'
import { OfferForm } from '../Deals/OfferAndDealPages'

type OpenRequest = Pick<AdRequest, 'id' | 'title' | 'description' | 'city' | 'country' | 'format' |
  'startDate' | 'endDate' | 'budgetKzt'> & { isMine: boolean; publishedAtUtc: string }

function RequestTerms({ item }: { item: OpenRequest }) {
  useLocale()
  return <dl className="record-values">
    <div><dt>{t("География")}</dt><dd>{[item.city, item.country].filter(Boolean).join(', ') || t("Любая")}</dd></div>
    <div><dt>{t("Бюджет")}</dt><dd>{formatMoney(item.budgetKzt)}</dd></div>
    <div><dt>{t("Период")}</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>
  </dl>
}

export function OpenRequestsPage() {
  useLocale()
  const { params, setFilter, reset } = useUrlFilters()
  const query = useSearchData<OpenRequest[]>('/api/open-requests', params, 'q,city')
  const formats = useApiData<Record<string, string>>('/api/placement-formats')
  return <main className="work-page records-page">
    <div className="work-page-heading"><h1>{t("Все заявки")}</h1></div>
    <DataState query={formats}>{labels => <>
      <form className="work-panel catalog-tools catalog-filters open-request-filters record-fields" onSubmit={event => event.preventDefault()}>
        <SearchField label={t("Название")} name="q" value={params.get('q') ?? ''} onChange={value => setFilter('q', value)} />
        <SearchField label={t("Город")} name="city" value={params.get('city') ?? ''} onChange={value => setFilter('city', value)} maxLength={100} />
        <label>{t("Формат")}<select name="format" value={params.get('format') ?? ''} onChange={event => setFilter('format', event.target.value)}>
          <option value="">{t("Все форматы")}</option>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
        </select></label>
        <label>{t("Сортировка")}<select name="sort" value={params.get('sort') ?? 'newest'} onChange={event => setFilter('sort', event.target.value === 'newest' ? '' : event.target.value)}>
          <option value="newest">{t("Сначала новые")}</option>
          <option value="oldest">{t("Сначала старые")}</option>
        </select></label>
        <div className="filter-actions"><button type="button" className="button button-outline" disabled={!params.size} onClick={() => reset()}>{t("Сбросить")}</button></div>
      </form>
      <DataState query={query}>{items => items.length > 0 ? <div className="record-grid">
        {items.map(item => <article className="record-card work-interactive-card" key={item.id}>
          <h2><Link to={'/open-requests/' + item.id}>{item.title} <ArrowUpRight size={16} aria-hidden="true" /></Link></h2>
          <p className="record-meta">{item.format ? t(labels[item.format] ?? item.format) : t("Любой формат")} · {' '}
            <time dateTime={item.publishedAtUtc}>{new Date(item.publishedAtUtc).toLocaleDateString(locale())}</time>
          </p>
          <RequestTerms item={item} />
        </article>)}
      </div> : <p className="record-message">{t("Доступных заявок по этим условиям пока нет.")}</p>}</DataState>
    </>}</DataState>
  </main>
}

export function OpenRequestPage() {
  useLocale()
  const { id } = useParams()
  const query = useApiData<OpenRequest>('/api/open-requests/' + id)
  const formats = useApiData<Record<string, string>>('/api/placement-formats')
  const [responding, setResponding] = useState(false)
  return <main className="work-page records-page" key={id}>
    <Link className="records-back" to="/open-requests"><ArrowLeft size={16} aria-hidden="true" />{t("К каталогу заявок")}</Link>
    <DataState query={query}>{item => <>
      <div className="work-page-heading"><h1>{item.title}</h1></div>
      <section className="work-panel deal-panel">
        <DataState query={formats}>{labels => <p>{item.format ? t(labels[item.format] ?? item.format) : t("Любой формат")}</p>}</DataState>
        <RequestTerms item={item} />
        {item.description && <p className="record-description">{item.description}</p>}
        {item.isMine ? <Link className="work-text-link" to={'/requests/' + item.id}>{t("Управлять публикацией")}</Link>
          : <div className="record-actions record-actions-aligned"><button className="button button-red" aria-expanded={responding}
            onClick={() => setResponding(open => !open)}>{t("Откликнуться")}</button>
            <ReportButton kind="request" id={item.id} /></div>}
        {!item.isMine && responding && <ResponseEditor item={item} key={item.id} />}
      </section>
    </>}</DataState>
  </main>
}

function ResponseEditor({ item }: { item: OpenRequest }) {
  useLocale()
  const sites = useApiData<Catalog>('/api/placements?mine=true')
  const [selected, setSelected] = useState('')
  return <DataState query={sites}>{catalog => {
    const published = catalog.items.filter(site => site.isPublished && !site.isArchived)
    const placement = published.find(site => site.id === selected)
    return published.length > 0 ? <>
      <div className="record-fields"><label>{t("Ваша опубликованная площадка")}<select value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">{t("Выберите площадку")}</option>
          {published.map(site => <option key={site.id} value={site.id}>{site.title}</option>)}
        </select>
      </label></div>
      {placement && <OfferForm response request={item} placement={placement} key={placement.id} />}
    </> : <p>{t("Опубликуйте площадку, чтобы откликнуться. ")}<Link className="work-text-link" to="/catalog/new">{t("Создать площадку")}</Link></p>
  }}</DataState>
}
