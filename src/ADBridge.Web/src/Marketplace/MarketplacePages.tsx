// Лента подписок, выбор автора, фильтры и рекомендации по заявке.
import { t, useLocale, matchExplanation, locale, localizeError } from '../Localization/LanguageSettings'
import { useState } from 'react'
import { ArrowUpRight, Plus, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../Api/ApiClient'
import { DataState, useApiData, useSearchData } from '../Api/ApiData'
import { formatMoney } from '../Localization/DisplayFormatting'
import { normalizeSearch, SearchField } from '../Components/SearchFilters'
import type { AdRequest } from '../Records/RecordTypes'
import Avatar from '../Components/Avatar'
import { MatchAvailability } from '../Matching/MatchAvailability'
import type { Availability } from '../Matching/MatchAvailability'
import { useWriteAction } from '../Api/useWriteAction'

type Follow = { id: string; name: string; avatarId: string | null }
type Available = { id: string; title: string; city: string | null; format: string | null; priceKzt: number | null }
type FeedPost = Available & {
  kind: 'request' | 'placement'
  ownerId: string
  description: string | null
  createdAtUtc: string
}

export function SubscriptionsPage() {
  useLocale()
  const people = useApiData<Follow[]>('/api/subscriptions')
  const formats = useApiData<Record<string, string>>('/api/placement-formats')
  const requests = useApiData<AdRequest[]>('/api/ad-requests')
  const [authorId, setAuthorId] = useState('')
  const [authorSearch, setAuthorSearch] = useState('')
  const [filters, setFilters] = useState({ query: '', kind: '', format: '' })
  const [requestId, setRequestId] = useState('')
  const search = new URLSearchParams({ author: authorId, q: filters.query, type: filters.kind, format: filters.format })
  const feed = useSearchData<FeedPost[]>('/api/subscriptions/feed', search)
  const ranked = useApiData<{ items: (Available & { reasons: string[]; explanation: string; clarify: string[]; availability: Availability })[] }>(
    requestId ? '/api/subscriptions/placements/' + requestId + '/recommendations' : null,
  )
  const selectedAuthor = people.state.status === 'ready' ? people.state.data.find(person => person.id === authorId) : undefined
  const clarification: Record<string, string> = {
    price: t("цену"), period: t("период"), country: t("страну"), audienceCountry: t("страну аудитории"),
  }

  return <main className="work-page profile-page subscriptions-page">
    <div className="work-page-heading"><h1>{t("Подписки")}</h1></div>
    <DataState query={people}>{authors => {
      const visible = authors.filter(author => normalizeSearch(author.name).includes(normalizeSearch(authorSearch)))
      return <div className="subscription-authors" role="group" aria-label={t("Авторы подписок")}>
        <button type="button" className="subscription-author" aria-pressed={!authorId} onClick={() => setAuthorId('')}>
          <span className="work-avatar" aria-hidden="true"><UsersRound size={18} /></span><span>{t("Все")}</span>
        </button>
        {visible.map(author => <button type="button" className="subscription-author" aria-pressed={authorId === author.id}
          key={author.id} onClick={() => setAuthorId(author.id)}>
          <Avatar name={author.name} avatarId={author.avatarId} />
          <span>{author.name}</span>
        </button>)}
        {visible.length === 0 && <p className="subscription-empty" role="status">
          {authors.length ? t("Авторы по этому имени не найдены.") : t("У вас пока нет подписок.")}
        </p>}
      </div>
    }}</DataState>
    <section className="work-panel subscription-controls record-fields" aria-label={t("Поиск и фильтры")}>
      <SearchField label={t("Поиск автора")} name="authorSearch" value={authorSearch} onChange={setAuthorSearch} />
      <SearchField label={t("Поиск публикаций")} name="q" value={filters.query} onChange={value => setFilters(previous => ({ ...previous, query: value }))} />
      <div className="record-field"><label htmlFor="subscription-kind">{t("Тип")}</label><select id="subscription-kind" value={filters.kind} onChange={event => setFilters({ ...filters, kind: event.target.value })}>
        <option value="">{t("Все публикации")}</option><option value="request">{t("Заявки")}</option><option value="placement">{t("Свободные площадки")}</option>
      </select></div>
      <div className="record-field"><label htmlFor="subscription-format">{t("Формат")}</label><select id="subscription-format" value={filters.format} onChange={event => setFilters({ ...filters, format: event.target.value })}>
        <option value="">{t("Все форматы")}</option>
        {formats.state.status === 'ready' && Object.entries(formats.state.data).map(([key, label]) =>
          <option key={key} value={key}>{t(label)}</option>)}
      </select></div>
      <div className="filter-actions"><button type="button" className="button button-outline" disabled={!authorId && !authorSearch && !filters.query && !filters.kind && !filters.format}
        onClick={() => { setAuthorId(''); setAuthorSearch(''); setFilters({ query: '', kind: '', format: '' }) }}>{t("Сбросить")}</button></div>
    </section>
    <section className="profile-section">
      <div className="profile-section-heading"><h2>{selectedAuthor ? t("Публикации · ") + selectedAuthor.name : t("Все публикации")}</h2>
        {selectedAuthor && <Link className="work-text-link" to={'/profiles/' + selectedAuthor.id}>{t("Профиль автора ")}<ArrowUpRight size={15} aria-hidden="true" />
        </Link>}
      </div>
      <DataState query={feed}>{posts => posts.length > 0 ? <div className="record-grid">
        {posts.map(post => {
          const author = people.state.status === 'ready' ? people.state.data.find(person => person.id === post.ownerId) : undefined
          const format = formats.state.status === 'ready' && post.format ? formats.state.data[post.format] : null
          return <article key={post.kind + post.id} className="record-card work-interactive-card subscription-post">
            <div className="record-meta">{post.kind === 'request' ? t("Заявка") : t("Площадка свободна")} · {' '}
              <time dateTime={post.createdAtUtc}>{new Date(post.createdAtUtc).toLocaleDateString(locale())}</time>
            </div>
            <h3><Link to={(post.kind === 'request' ? '/open-requests/' : '/catalog/') + post.id}>{post.title}</Link></h3>
            {(format || post.city) && <p className="record-meta">{[format ? t(format) : null, post.city].filter(Boolean).join(' · ')}</p>}
            {post.description && <p className="record-preview">{post.description}</p>}
            <div className="record-card-bottom"><strong>{formatMoney(post.priceKzt)}</strong>
              {author && <Link className="work-text-link" to={'/profiles/' + author.id}>{author.name}</Link>}
            </div>
          </article>
        })}
      </div> : <p className="record-message">{t("Публикаций по этим условиям пока нет.")}</p>}</DataState>
    </section>
    <section className="profile-section">
      <h2>{t("Рекомендации по заявке")}</h2>
      <DataState query={requests}>{items => <div className="record-fields"><label>{t("Подобрать по заявке")}<select value={requestId} onChange={event => setRequestId(event.target.value)}>
          <option value="">{t("Выберите заявку")}</option>
          {items.filter(item => !item.isCancelled && !item.isArchived).map(item =>
            <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label></div>}</DataState>
      {requestId && ranked.state.status === 'loading' && <p role="status">{t("Подбираем площадки…")}</p>}
      {requestId && ranked.state.status === 'error' && <p className="record-message" role="status">{t("Подбор недоступен. Лента выше отсортирована по времени публикаций.")}{' '}
        <button className="button button-outline" onClick={ranked.reload}>{t("Повторить подбор")}</button>
      </p>}
      {requestId && ranked.state.status === 'ready' && (ranked.state.data.items.length ? <div className="record-grid">
        {ranked.state.data.items.map(site => {
          const clarify = site.clarify.filter(field => field !== 'availability')
          return <article className="record-card work-interactive-card" key={site.id}>
            <h3><Link to={'/catalog/' + site.id}>{site.title} <ArrowUpRight size={16} aria-hidden="true" /></Link></h3>
            {site.explanation && <p>{matchExplanation(site.reasons, site.explanation)}</p>}
            <MatchAvailability status={site.availability} />
            {clarify.length > 0 && <p>{t("Уточнить ")}{clarify.map(field => clarification[field] ?? field).join(', ')}.</p>}
          </article>
        })}
      </div> : <p className="record-message">{t("В подписках нет площадок по этой заявке.")}</p>)}
    </section>
  </main>
}

export function FollowButton({ id, following, changed }: { id: string; following: boolean; changed: () => void }) {
  useLocale()
  const action = useWriteAction()
  return <div>
    <button className={'button ' + (following ? 'button-outline' : 'button-red')} disabled={action.busy}
      onClick={() => void action.run(async () => {
        await apiRequest('/api/subscriptions/' + encodeURIComponent(id), { method: following ? 'DELETE' : 'PUT' })
        changed()
      })}>
      {!following && <Plus size={16} aria-hidden="true" />}{following ? t("Отписаться") : t("Подписаться")}
    </button>
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
  </div>
}
