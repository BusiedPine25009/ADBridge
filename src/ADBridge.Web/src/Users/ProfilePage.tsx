// Просмотр собственного и чужого профиля, редактирование, портфолио и рейтинг.
import { t, useLocale, locale, localizeError } from '../Localization/LanguageSettings'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Pencil, Plus, Star } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest, sharedPhotoUrl } from '../Api/ApiClient'
import { PhotoEditor, PlacementCover } from '../Components/RecordPhotos'
import type { EditablePhoto } from '../Components/RecordPhotos'
import { DataState, useApiData } from '../Api/ApiData'
import Avatar from '../Components/Avatar'
import { ReportButton, BlockButton } from '../Admin/ReportPages'
import type { WorkspaceUser } from '../Workspace/WorkspaceLayout'
import { useWriteAction } from '../Api/useWriteAction'
import { FollowButton } from '../Marketplace/MarketplacePages'
import RecordConfirmDialog from '../Components/RecordConfirmDialog'

type Account = { id: string; name: string; description: string | null; city: string | null; avatarId: string | null }
type ProfileIdentity = Pick<Account, 'name' | 'avatarId'>
type Portfolio = { id: string; title: string; description: string | null; photoId: string | null; placementId: string | null }
type Site = { id: string; title: string; city: string | null; coverId: string | null }
type Profile = {
  account: Account; isMine: boolean; isFollowing: boolean; isBlocked: boolean; followerCount: number; followingCount: number; placements: Site[]; entries: Portfolio[]
  rating: { count: number; average: number } | null
  reviews: { rating: number; text: string; author: string; authorId: string }[]
}

function writePhoto(form: FormData, photos: EditablePhoto[]) {
  if (photos[0]?.file) form.set('photo', photos[0].file)
  if (!photos.length) form.set('removePhoto', 'true')
}

function ProfileEditor({ account, done, close }: {
  account: Account; done: (profile: ProfileIdentity) => void; close: () => void
}) {
  useLocale()
  const [photos, setPhotos] = useState<EditablePhoto[]>(account.avatarId ? [{ id: account.avatarId }] : [])
  const [photoError, setPhotoError] = useState('')
  const action = useWriteAction()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photoError) return
    const data = new FormData(event.currentTarget)
    writePhoto(data, photos)
    void action.run(async () => {
      const profile = await apiRequest<ProfileIdentity>('/api/profiles/me', { method: 'PUT', body: data })
      done(profile)
    })
  }

  return <form className="record-fields deal-form" onSubmit={submit}>
    <label>{t("Отображаемое имя")}<input name="name" required minLength={2} maxLength={80} defaultValue={account.name} disabled={action.busy} /></label>
    <label>{t("Город")}<input name="city" maxLength={100} defaultValue={account.city ?? ''} disabled={action.busy} /></label>
    <label>{t("О себе")}<textarea name="description" rows={3} maxLength={500} defaultValue={account.description ?? ''} disabled={action.busy} /></label>
    <PhotoEditor photos={photos} onChange={value => { setPhotos(value); setPhotoError('') }} error={photoError} onError={setPhotoError}
      limit={1} title={t("Аватар")} disabled={action.busy} urlFor={sharedPhotoUrl} />
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    <div className="record-actions">
      <button className="button button-red" disabled={action.busy}>{t("Сохранить")}</button>
      <button type="button" className="button button-outline" disabled={action.busy} onClick={close}>{t("Отмена")}</button>
    </div>
  </form>
}

function PortfolioEditor({ entry, placements, done, close }: {
  entry: Portfolio | null; placements: Site[]; done: () => void; close: () => void
}) {
  useLocale()
  const id = useRef(entry?.id)
  const [photos, setPhotos] = useState<EditablePhoto[]>(entry?.photoId ? [{ id: entry.photoId }] : [])
  const [photoError, setPhotoError] = useState('')
  const action = useWriteAction()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photoError) return
    const data = new FormData(event.currentTarget)
    writePhoto(data, photos)
    id.current ??= crypto.randomUUID()
    void action.run(async () => {
      await apiRequest('/api/profiles/me/portfolio/' + id.current, { method: 'PUT', body: data })
      done()
    })
  }

  return <form className="work-panel deal-panel record-fields" onSubmit={submit}>
    <h3>{entry ? t("Редактировать работу") : t("Новая работа")}</h3>
    <p>{t("Публикуйте материалы и логотипы брендов с разрешения правообладателя.")}</p>
    <label>{t("Название работы")}<input name="title" maxLength={120} required defaultValue={entry?.title ?? ''} disabled={action.busy} /></label>
    <label>{t("Описание работы")}<textarea name="description" maxLength={1000} rows={3} defaultValue={entry?.description ?? ''} disabled={action.busy} /></label>
    <label>{t("Опубликованная площадка")}<select name="placementId" defaultValue={entry?.placementId ?? ''} disabled={action.busy}>
      <option value="">{t("Без ссылки на площадку")}</option>
      {placements.map(site => <option value={site.id} key={site.id}>{site.title}</option>)}
    </select></label>
    <PhotoEditor photos={photos} onChange={value => { setPhotos(value); setPhotoError('') }} error={photoError} onError={setPhotoError}
      limit={1} title={t("Фото работы")} disabled={action.busy} urlFor={sharedPhotoUrl} />
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    <div className="record-actions">
      <button className="button button-red" disabled={action.busy}>{t("Сохранить работу")}</button>
      <button type="button" className="button button-outline" disabled={action.busy} onClick={close}>{t("Отмена")}</button>
    </div>
  </form>
}

function PortfolioCard({ entry, editable, edit, changed }: {
  entry: Portfolio; editable: boolean; edit: () => void; changed: () => void
}) {
  useLocale()
  const action = useWriteAction()
  const [confirm, setConfirm] = useState(false)
  const [motion, setMotion] = useState(false)
  return <article className="record-card work-interactive-card">
    {entry.photoId && <a className="placement-cover" href={sharedPhotoUrl(entry.photoId)} target="_blank" rel="noreferrer"
      aria-label={t("Открыть фото работы ") + entry.title}><img src={sharedPhotoUrl(entry.photoId)} alt="" loading="lazy" /></a>}
    <h3>{entry.title}</h3>
    {entry.description && <p className="record-description">{entry.description}</p>}
    {entry.placementId && <Link className="work-text-link" to={'/catalog/' + entry.placementId}>{t("К площадке ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
    {editable && <div className="record-actions">
      <button className="button button-outline" onClick={edit}>{t("Редактировать")}</button>
      <button className="button button-outline" onClick={event => { setMotion(event.detail > 0); setConfirm(true) }}>{t("Удалить работу")}</button>
    </div>}
    {action.error && !confirm && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    {confirm && <RecordConfirmDialog action="portfolio" busy={action.busy} motion={motion} error={action.error}
      onDismiss={() => setConfirm(false)}
      onConfirm={() => void action.run(async () => {
        await apiRequest('/api/profiles/me/portfolio/' + entry.id, { method: 'DELETE' })
        setConfirm(false)
        changed()
      })} />}
  </article>
}

export function ProfilePage({ user, onProfileChange }: { user?: WorkspaceUser; onProfileChange?: (profile: ProfileIdentity) => void }) {
  useLocale()
  const { id } = useParams()
  const own = !!user
  const query = useApiData<Profile>('/api/profiles/' + (own ? 'me' : encodeURIComponent(id ?? '')))
  const [editProfile, setEditProfile] = useState(false)
  const editing = own && editProfile
  const [editEntry, setEditEntry] = useState<Portfolio | null | undefined>(undefined)
  const profileButton = useRef<HTMLButtonElement>(null)
  const portfolioButton = useRef<HTMLButtonElement>(null)
  function closeEditor() {
    setEditProfile(false)
    setEditEntry(undefined)
    requestAnimationFrame(() => profileButton.current?.focus())
  }
  function closePortfolio() {
    setEditEntry(undefined)
    requestAnimationFrame(() => portfolioButton.current?.focus())
  }
  return <main className="work-page work-screen profile-page">
    <div className="work-page-heading">
      <h1>{own ? t("Личный кабинет") : t("Профиль")}</h1>
      {own && !editing && query.state.status === 'ready' && <button className="button button-outline"
        ref={profileButton} onClick={() => setEditProfile(true)}>
        <Pencil size={16} aria-hidden="true" />{t("Редактировать профиль")}</button>}
    </div>
    <DataState query={query}>{profile => {
      const entries = editing ? profile.entries : profile.entries.filter(entry => entry.photoId || entry.placementId)
      return <>
      <section className="work-panel deal-panel">
        <div className="profile-summary">
          <Avatar name={profile.account.name} avatarId={profile.account.avatarId} />
          <div><h2>{profile.account.name}</h2>{profile.account.city && <p>{profile.account.city}</p>}</div>
        </div>
        <dl className="profile-follow-counts">
          <div><dt>{t("Подписчики")}</dt><dd>{profile.followerCount}</dd></div>
          <div><dt>{t("Подписки")}</dt><dd>{profile.followingCount}</dd></div>
        </dl>
        {profile.account.description && <p className="record-description">{profile.account.description}</p>}
        {profile.rating ? <p className="profile-rating"><Star size={16} aria-hidden="true" />
          <strong>{profile.rating.average.toLocaleString(locale(), { maximumFractionDigits: 2 })}{t(" из 5")}</strong>
          <span>{t("Оценок · ")}{profile.rating.count}</span>
        </p> : <p>{t("Оценок пока нет.")}</p>}
        {!own && !profile.isMine && <div className="record-actions record-actions-aligned">
          <FollowButton id={profile.account.id} following={profile.isFollowing} changed={query.reload} />
          <ReportButton kind="profile" id={profile.account.id} />
          <BlockButton id={profile.account.id} blocked={profile.isBlocked} changed={query.reload} />
        </div>}
        {editing && <ProfileEditor account={profile.account} close={closeEditor} done={saved => {
          onProfileChange?.(saved)
          closeEditor()
          query.reload()
        }} />}
      </section>
      <section className="profile-section">
        <div className="profile-section-heading"><h2>{t("Портфолио")}</h2>
          {editing && <button ref={portfolioButton} className="button button-outline" aria-expanded={editEntry !== undefined}
            onClick={() => setEditEntry(null)}><Plus size={16} aria-hidden="true" />{t("Добавить работу")}</button>}
        </div>
        {editEntry !== undefined && <PortfolioEditor entry={editEntry} placements={profile.placements} key={editEntry?.id ?? 'new'}
          close={closePortfolio} done={() => { closePortfolio(); query.reload() }} />}
        {entries.length > 0 ? <div className="record-grid">
          {entries.map(entry => <PortfolioCard key={entry.id} entry={entry} editable={editing}
            edit={() => setEditEntry(entry)} changed={query.reload} />)}
        </div> : <p className="record-message">{t("Работ пока нет.")}</p>}
      </section>
      <section className="profile-section">
        <h2>{t("Опубликованные площадки")}</h2>
        {profile.placements.length ? <div className="record-grid">
          {profile.placements.map(site => <article className="record-card work-interactive-card" key={site.id}>
            <PlacementCover id={site.coverId ?? undefined} />
            <h3><Link to={'/catalog/' + site.id}>{site.title} <ArrowUpRight size={16} aria-hidden="true" /></Link></h3>
            {site.city && <p>{site.city}</p>}
          </article>)}
        </div> : <p className="record-message">{t("Опубликованных площадок пока нет.")}</p>}
      </section>
      <section className="profile-section">
        <h2>{t("Отзывы")}</h2>
        {profile.reviews.length ? <div className="record-grid">
          {profile.reviews.map((review, index) => <article className="record-card" key={review.authorId + '-' + index}>
            <Link className="work-text-link" to={'/profiles/' + review.authorId}>{review.author}</Link>
            <strong>{review.rating}{t(" из 5")}</strong><p className="record-description">{review.text}</p>
          </article>)}
        </div> : <p className="record-message">{t("Отзывов пока нет.")}</p>}
      </section>
    </>}}</DataState>
  </main>
}
