// Каталог площадок, свои площадки, черновики, фильтры и карточки.
import { t, useLocale } from '../Localization/LanguageSettings'
import { useEffect, useState } from 'react'
import { ArrowUpRight, Plus } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { DataState, useApiData, useSearchData } from '../Api/ApiData'
import { formatMoney } from '../Localization/DisplayFormatting'
import { PlacementCover } from '../Components/RecordPhotos'
import { SearchField, useUrlFilters } from '../Components/SearchFilters'
import { placementStatus, myPlacementsUrl, draftsUrl } from './PlacementState'
import type { Catalog, Placement, Formats } from '../Records/RecordTypes'

function PlacementCard({ item, formats }: { item: Placement; formats: Formats }) {
  useLocale()
  return <article className="record-card work-interactive-card">
    <PlacementCover id={item.photoIds[0]} />
    <p className="record-meta">{item.city ?? item.country ?? t("География не указана")} · {item.format ? t(formats[item.format] ?? item.format) : t("Формат не указан")}</p>
    <h2><Link to={'/catalog/' + item.id}>{item.title}<ArrowUpRight size={17} aria-hidden="true" /></Link></h2>
    <p className="record-preview">{item.description}</p>
    <div className="record-card-bottom">
      <strong>{formatMoney(item.priceKzt)}</strong>
      {item.isMine && <span className="record-tag">{item.isPublished ? t("Моя площадка") : placementStatus(item)}</span>}
    </div>
  </article>
}

// Параметры URL определяют список собственных, опубликованных или неопубликованных площадок.
export function CatalogPage() {
  useLocale()
  const { params, setFilter, reset } = useUrlFilters()
  const mine = params.get('mine') === 'true'
  const drafts = mine && params.get('drafts') === 'true'
  const publication = mine ? params.get('published') : null
  const { state } = useLocation()
  const savedDraft = drafts && (state as { savedDraft?: string } | null)?.savedDraft
  const query = useSearchData<Catalog>('/api/placements', params)
  const formats = useApiData<Formats>('/api/placement-formats')
  const [knownCities, setKnownCities] = useState<{ mine: boolean; drafts: boolean; items: string[]; publication: string | null }>()
  const cities = query.state.status === 'ready' ? query.state.data.cities
    : knownCities?.mine === mine && knownCities.drafts === drafts && knownCities.publication === publication ? knownCities.items : []
  useEffect(() => {
    if (query.state.status === 'ready') setKnownCities({ mine, drafts, publication, items: query.state.data.cities })
  }, [mine, drafts, publication, query.state])

  const filtered = params.has('q') || params.has('city') || params.has('format')
  function resetFilters() {
    const next = new URLSearchParams()
    if (mine) next.set('mine', 'true')
    if (drafts) next.set('drafts', 'true')
    if (publication !== null) next.set('published', publication)
    reset(next)
  }

  return <main className="work-page records-page">
    <div className="work-page-heading records-heading">
      <div><h1>{t("Каталог площадок")}</h1><p>{t("Найдите место для рекламы или опубликуйте свою площадку.")}</p></div>
      <Link className="button button-red" to="/catalog/new"><Plus size={17} aria-hidden="true" />{t("Добавить площадку")}</Link>
    </div>
    <DataState query={formats}>{items => <>
      <div className="work-panel catalog-tools">
        <nav className="record-tabs" aria-label={t("Разделы каталога")}>
          <Link to="/catalog" aria-current={!mine ? 'page' : undefined}>{t("Опубликованные")}</Link>
          <Link to={myPlacementsUrl} aria-current={mine ? 'page' : undefined}>{t("Мои площадки")}</Link>
        </nav>
        {mine && <nav className="record-tabs record-subtabs" aria-label={t("Мои площадки")}>
          <Link to={myPlacementsUrl} aria-current={!drafts && publication === null ? 'page' : undefined}>{t("Все мои площадки")}</Link>
          <Link to={myPlacementsUrl + '&published=true'} aria-current={publication === 'true' ? 'page' : undefined}>{t("Опубликованные")}</Link>
          <Link to={myPlacementsUrl + '&published=false'} aria-current={publication === 'false' ? 'page' : undefined}>{t("Неопубликованные")}</Link>
          <Link to={draftsUrl} aria-current={drafts ? 'page' : undefined}>{t("Черновики")}</Link>
        </nav>}
        <form className="catalog-filters record-fields" onSubmit={event => event.preventDefault()}>
          <SearchField label={t("Название")} name="q" value={params.get('q') ?? ''} onChange={value => setFilter('q', value)} placeholder={t("Поиск по названию")} />
          <div className="record-field">
            <label htmlFor="catalog-city">{t("Город")}</label>
            <select id="catalog-city" name="city" value={params.get('city') ?? ''} onChange={event => setFilter('city', event.target.value)}>
              <option value="">{t("Все города")}</option>
              {[...new Set([params.get('city') ?? '', ...cities])].filter(Boolean).map(city => <option key={city}>{city}</option>)}
            </select>
          </div>
          <div className="record-field">
            <label htmlFor="catalog-format">{t("Формат")}</label>
            <select id="catalog-format" name="format" value={params.get('format') ?? ''} onChange={event => setFilter('format', event.target.value)}>
              <option value="">{t("Все форматы")}</option>
              {Object.entries(items).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select>
          </div>
          <div className="filter-actions">
            <button type="button" className="button button-outline" disabled={!filtered} onClick={resetFilters}>{t("Сбросить")}</button>
          </div>
        </form>
      </div>
      {savedDraft && <div className="draft-saved">
        <p className="record-notice" role="status">{t("Черновик сохранён.")}</p>
        <Link className="work-text-link" to={'/catalog/' + savedDraft}>{t("Открыть черновик ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>}
      <DataState query={query}>{catalog => catalog.items.length > 0
        ? <div className="record-grid">{catalog.items.map(item => <PlacementCard key={item.id} item={item} formats={items} />)}</div>
        : <p className="record-message" role="status">
          {params.has('q') || params.has('city') || params.has('format')
            ? t("Площадки по этим фильтрам не найдены.")
            : drafts ? t("У вас пока нет черновиков.") : mine ? t("У вас пока нет площадок.") : t("В каталоге пока нет опубликованных площадок.")}
        </p>}
      </DataState>
    </>}</DataState>
  </main>
}
