// Общие карточки и редакторы площадок и заявок, сохранение, публикация и корзина.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowUpRight, SlidersHorizontal } from 'lucide-react'
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../Api/ApiClient'
import { DataState, errorText, useApiData } from '../Api/ApiData'
import { formatMoney, formatPeriod } from '../Localization/DisplayFormatting'
import { PhotoEditor, PhotoGallery, PlacementCover } from '../Components/RecordPhotos'
import type { EditablePhoto } from '../Components/RecordPhotos'
import RequestCityFields from '../Components/RequestCityFields'
import type { Geography } from '../Components/RequestCityFields'
import { AnnouncePlacement } from '../Placements/PlacementAnnouncement'
import { PublishRequest } from '../Requests/RequestPublication'
import { ReportButton } from '../Admin/ReportPages'
import RecordConfirmDialog from '../Components/RecordConfirmDialog'
import type { OutletTrashContext } from '../Trash/TrashActions'
import type { BaseRecord, Placement, AdRequest, RecordKind, Formats } from './RecordTypes'
import { placementStatus, draftsUrl } from '../Placements/PlacementState'
import { PlacementOfferAction } from '../Placements/PlacementOfferAction'

const config = {
  placement: { route: '/catalog', endpoint: '/api/placements', get list() { return t("Каталог площадок") }, get add() { return t("Добавить площадку") }, get edit() { return t("Редактировать площадку") } },
  request: { route: '/requests', endpoint: '/api/ad-requests', get list() { return t("Мои заявки") }, get add() { return t("Создать заявку") }, get edit() { return t("Редактировать заявку") } },
}

function BackLink({ to, children }: { to: string; children: ReactNode }) {
  useLocale()
  return <Link className="records-back" to={to}><ArrowLeft size={16} aria-hidden="true" />{children}</Link>
}

type ActiveDeal = { id: string; placementTitle: string; amountKzt: number; startDate: string; endDate: string }

// Общие действия зависят от типа записи, владельца и состояния публикации.
export function RecordDetail({ kind }: { kind: RecordKind }) {
  useLocale()
  const { id } = useParams()
  const { endpoint, route, list, edit } = config[kind]
  const query = useApiData<Placement | AdRequest>(endpoint + '/' + id)
  const formats = useApiData<Formats>('/api/placement-formats')
  const [action, setAction] = useState({ busy: false, error: '', notice: '' })
  const [confirmation, setConfirmation] = useState<{ action: 'cancel' | 'trash'; motion: boolean }>()
  const impact = useApiData<ActiveDeal[]>(confirmation?.action === 'trash' ? '/api/trash/impact/' + kind + '/' + id : null)
  const inFlight = useRef(false)
  const navigate = useNavigate()
  const { notifyTrash } = useOutletContext<OutletTrashContext>()

  function openConfirmation(actionName: 'cancel' | 'trash', motion: boolean, opener: HTMLButtonElement) {
    // Some browsers do not focus buttons clicked with a pointer.
    opener.focus()
    setAction({ busy: false, error: '', notice: '' })
    setConfirmation({ action: actionName, motion })
  }

  async function remove(item: Placement | AdRequest, motion: boolean) {
    if (inFlight.current) return
    inFlight.current = true
    setAction({ busy: true, error: '', notice: '' })
    try {
      await apiRequest(endpoint + '/' + item.id, { method: 'DELETE' })
      notifyTrash({ id: item.id, title: item.title, kind }, motion)
      navigate(kind === 'placement' ? '/catalog?mine=true' : route, { replace: true })
      requestAnimationFrame(() => document.getElementById('work-main')?.focus())
    } catch (error) {
      setAction({ busy: false, error: errorText(error), notice: '' })
    } finally {
      inFlight.current = false
    }
  }

  async function changeStatus(item: Placement | AdRequest) {
    if (inFlight.current) return
    inFlight.current = true
    setAction({ busy: true, error: '', notice: '' })
    const path = endpoint + '/' + item.id
    try {
      if ('priceKzt' in item) {
        await apiRequest(path + '/publication', { method: 'PUT', body: JSON.stringify({ isPublished: !item.isPublished }) })
        setAction({ busy: false, error: '', notice: item.isPublished ? t("Площадка снята с публикации.") : t("Площадка опубликована.") })
      } else {
        await apiRequest(path + '/cancel', { method: 'POST' })
        setAction({ busy: false, error: '', notice: t("Заявка отменена.") })
      }
      setConfirmation(undefined)
      query.reload()
    } catch (error) {
      setAction({ busy: false, error: errorText(error), notice: '' })
    } finally {
      inFlight.current = false
    }
  }

  return <main className="work-page records-page">
    <BackLink to={route}>{list}</BackLink>
    {action.notice && <p className="record-notice" role="status">{localizeError(action.notice)}</p>}
    <DataState query={formats}>{items => <DataState query={query}>{item => {
      const isPlacement = 'priceKzt' in item
      const canDelete = !item.isArchived && (!isPlacement || item.isMine)
      const canEdit = canDelete && (isPlacement || !item.isCancelled)
      return <>
        <div className="work-page-heading records-heading"><div>
          <p className="record-meta">{item.city ?? (isPlacement ? t("География не указана") : t("Любой город"))}{item.country && ' · ' + item.country} · {item.format ? t(items[item.format] ?? item.format) : isPlacement ? t("Формат не указан") : t("Любой формат")}</p>
          <h1>{item.title}</h1>
        </div></div>
        <div className="record-detail">
          {isPlacement && <p className="record-meta">
            <Link className="work-text-link" to={item.isMine ? '/account' : '/profiles/' + item.ownerId}>{t("Профиль владельца ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
          </p>}
          <dl className="record-values">
            <div><dt>{isPlacement ? t("Ориентировочная цена") : t("Бюджет")}</dt>
              <dd>{formatMoney(isPlacement ? item.priceKzt : item.budgetKzt)}</dd></div>
            {!isPlacement && <div><dt>{t("Период размещения")}</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>}
            {isPlacement && item.address && <div><dt>{t("Адрес")}</dt><dd>{item.address}</dd></div>}
            <div><dt>{t("Статус")}</dt><dd>{item.isArchived ? t("В архиве") : isPlacement
              ? placementStatus(item)
              : item.isCancelled ? t("Отменена") : t("Активна")}</dd></div>
          </dl>
          {item.moderationReason && <p className="form-error" role="status">{t("Скрыта модератором. Причина: ")}{item.moderationReason}</p>}
          {item.description && <><h2>{t("Описание")}</h2><p className="record-description">{item.description}</p></>}
          {isPlacement && item.photoIds.length === 0
            ? <div className="record-no-photo"><PlacementCover /></div>
            : <PhotoGallery ids={item.photoIds} />}
          {action.error && !confirmation && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
          {isPlacement && item.isPublished && !item.isArchived && !item.isMine &&
            <div className="record-actions record-actions-aligned"><PlacementOfferAction placementId={item.id} key={item.id} />
              <ReportButton kind="placement" id={item.id} /></div>}
          {canDelete && <div className="record-actions">
            {!isPlacement && !item.moderationReason && <Link className="button button-red" to={route + '/' + item.id + '/matches'}>
              <SlidersHorizontal size={16} aria-hidden="true" />{t("Подобрать площадки")}</Link>}
            {canEdit && <Link className={'button ' + (isPlacement ? 'button-red' : 'button-outline')} to={route + '/' + item.id + '/edit'}>{edit}</Link>}
            {isPlacement && item.isPublished && <button type="button" className="button button-outline" disabled={action.busy} onClick={() => void changeStatus(item)}>{t("Снять с публикации")}</button>}
            {isPlacement && !item.isPublished && !item.moderationReason && <Link className="button button-outline" to={route + '/' + item.id + '/edit?publish=true'}>{t("Опубликовать")}</Link>}
            {!isPlacement && canEdit && <button type="button" className="button button-outline" aria-haspopup="dialog" onClick={event => openConfirmation('cancel', event.detail > 0, event.currentTarget)}>{t("Отменить заявку")}</button>}
            <button type="button" className="button button-outline" disabled={action.busy} aria-haspopup="dialog" onClick={event => openConfirmation('trash', event.detail > 0, event.currentTarget)}>{t("Удалить")}</button>
          </div>}
          {canEdit && !isPlacement && !item.moderationReason && <PublishRequest item={item} changed={query.reload} />}
          {canEdit && isPlacement && item.isPublished && <AnnouncePlacement id={item.id} key={item.id} />}
          {confirmation && <RecordConfirmDialog action={confirmation.action} motion={confirmation.motion}
            busy={action.busy} error={action.error}
            confirmDisabled={confirmation.action === 'trash' && impact.state.status !== 'ready'}
            offersUrl={isPlacement ? '/offers' : '/offers?direction=outgoing'}
            onConfirm={motion => confirmation.action === 'trash' ? void remove(item, motion) : void changeStatus(item)}
            onDismiss={() => {
              setConfirmation(undefined)
              setAction({ busy: false, error: '', notice: '' })
            }}>
            {confirmation.action === 'trash' && <DataState query={impact} loadingLabel={t("Проверяем связанные сделки…")}>{deals =>
              deals.length > 0 && <div className="trash-impact">
                <p>{t("Есть активные сделки. После удаления записи они останутся активными.")}</p>
                <ul>{deals.map(deal => <li key={deal.id}>
                  <Link to={'/deals/' + deal.id} className="work-text-link">
                    {deal.placementTitle} · {formatMoney(deal.amountKzt)} · {formatPeriod(deal.startDate, deal.endDate)}
                  </Link>
                </li>)}</ul>
              </div>
            }</DataState>}
          </RecordConfirmDialog>}
        </div>
      </>
    }}</DataState>}</DataState>
  </main>
}

function RecordForm({ kind, item, formats }: { kind: RecordKind; item?: Placement | AdRequest; formats: Formats }) {
  useLocale()
  const { endpoint, route, add, edit } = config[kind]
  const navigate = useNavigate()
  const placement = kind === 'placement'
  const geography = useApiData<Geography>('/api/request-geography').state
  const request = item && 'budgetKzt' in item ? item : undefined
  const site = item && 'priceKzt' in item ? item : undefined
  const isDraft = placement && !site?.isPublished && !site?.wasPublished
  const [params] = useSearchParams()
  const [savedId, setSavedId] = useState(item?.id)
  const saving = useRef(false)
  const [photos, setPhotos] = useState<EditablePhoto[]>(() => (item?.photoIds ?? []).map(id => ({ id })))
  const [photosEdited, setPhotosEdited] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ city?: string; format?: string }>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Сначала сохраняем текст, затем фото и публикацию, чтобы введённые данные не потерялись при сбое.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const data = new FormData(event.currentTarget)
    function field(name: string) { return String(data.get(name) ?? '').trim() || null }
    const publish = placement && (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish'
    const amount = field('amount')
    const dates = { startDate: field('startDate'), endDate: field('endDate') }
    setError('')
    const fields: typeof fieldErrors = {}
    if (placement && (publish || site?.isPublished)) {
      const format = field('format')
      if (!format) fields.format = t("Выберите формат для публикации.")
      else if (format !== 'blogger' && !field('city')) fields.city = t("Укажите город или населённый пункт.")
    }
    setFieldErrors(fields)
    if (fields.format || fields.city) {
      event.currentTarget.querySelector<HTMLElement>(fields.format ? '[name="format"]' : '[name="city"]')?.focus()
      return
    }
    if (!field('title')) { setError(t("Введите название.")); return }
    if (!placement && dates.startDate && dates.endDate && dates.endDate < dates.startDate) {
      setError(t("Дата окончания должна быть не раньше даты начала."))
      return
    }
    const payload = {
      title: field('title'), description: field('description'), city: field('city'), format: field('format'),
      country: field('country'),
      ...(placement ? { priceKzt: amount === null ? null : Number(amount), address: field('address') } : {
        budgetKzt: amount === null ? null : Number(amount), ...dates,
      }),
    }

    saving.current = true
    setBusy(true)
    setPhotoError('')
    let stage: 'text' | 'photos' | 'publish' = 'text'
    try {
      let id = savedId
      if (id) {
        await apiRequest(endpoint + '/' + id, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        const created = await apiRequest<BaseRecord>(endpoint, { method: 'POST', body: JSON.stringify(payload) })
        id = created.id
        setSavedId(id)
      }
      if (photosEdited) {
        stage = 'photos'
        const uploads = new FormData()
        for (const photo of photos) {
          uploads.append('photoId', photo.id)
          if (photo.file) uploads.append(photo.id, photo.file)
        }
        await apiRequest(endpoint + '/' + id + '/photos', { method: 'PUT', body: uploads })
      }
      if (publish) {
        stage = 'publish'
        await apiRequest(endpoint + '/' + id + '/publication', { method: 'PUT', body: JSON.stringify({ isPublished: true }) })
      }
      if (isDraft && !publish) navigate(draftsUrl, { state: { savedDraft: id } })
      else navigate(route + '/' + id)
    } catch (reason) {
      if (stage === 'photos') setPhotoError(errorText(reason) + t(" Текст сохранён. Можно повторить сохранение."))
      else setError(errorText(reason))
      setBusy(false)
    } finally {
      saving.current = false
    }
  }

  return <>
    <div className="work-page-heading records-heading"><div><h1>{item ? edit : add}</h1>
      <p>{placement ? t("Для черновика достаточно названия. Опубликованную площадку видят пользователи каталога.") : t("Для заявки достаточно названия. Вы можете добавить условия сейчас или уточнить их позже.")}</p>
    </div></div>
    <form className="record-form record-fields" onSubmit={submit} aria-busy={busy}>
      <label>{t("Название ")}<span className="optional-label">{t("обязательно")}</span>
        <input name="title" required minLength={1} maxLength={120} defaultValue={item?.title} /></label>
      <label>{t("Описание ")}<span className="optional-label">{t("необязательно")}</span>
        <textarea name="description" maxLength={3000} rows={5} defaultValue={item?.description ?? ''} /></label>
      <RequestCityFields initialCountry={item?.country} initialCity={item?.city}
        data={geography.status === 'ready' ? geography.data : undefined} cityError={fieldErrors.city} />
      {placement && <label>{t("Адрес ")}<span className="optional-label">{t("необязательно")}</span>
        <input name="address" maxLength={300} defaultValue={site?.address ?? ''} />
      </label>}
      <div className="record-form-row">
        <div className="record-field"><label htmlFor="editor-format">{t("Формат ")}<span className="optional-label">{t("необязательно")}</span></label>
          <select id="editor-format" name="format" defaultValue={item?.format ?? ''}
            aria-invalid={fieldErrors.format ? true : undefined} aria-describedby={fieldErrors.format ? 'editor-format-error' : undefined}
            onChange={() => setFieldErrors({})}>
            <option value="">{placement ? t("Формат не указан") : t("Любой формат")}</option>
            {Object.entries(formats).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
          </select>
          {fieldErrors.format && <small className="record-field-error" id="editor-format-error">{localizeError(fieldErrors.format)}</small>}
        </div>
        <label>{placement ? t("Ориентировочная цена, ₸") : t("Бюджет, ₸")} <span className="optional-label">{t("необязательно")}</span>
          <input name="amount" type="number" inputMode="numeric" min={1} max={placement ? 1000000000 : Number.MAX_SAFE_INTEGER} step={1}
            defaultValue={site?.priceKzt ?? request?.budgetKzt ?? ''} />
        </label>
      </div>
      {!placement && <div className="record-form-row">
        <label>{t("Дата начала ")}<span className="optional-label">{t("необязательно")}</span><input name="startDate" type="date" defaultValue={request?.startDate ?? ''} /></label>
        <label>{t("Дата окончания ")}<span className="optional-label">{t("необязательно")}</span><input name="endDate" type="date" defaultValue={request?.endDate ?? ''} /></label>
      </div>}
      <PhotoEditor photos={photos} disabled={busy} error={photoError} onError={setPhotoError} onChange={items => {
        setPhotos(items)
        setPhotosEdited(true)
        setPhotoError('')
      }} />
      {error && <p className="form-error" role="alert">{localizeError(error)}</p>}
      <div className="record-actions">
        <button className={'button ' + (placement && !site?.isPublished && params.get('publish') === 'true' ? 'button-outline' : 'button-red')}
          disabled={busy}>{busy ? t("Сохраняем…") : isDraft ? t("Сохранить черновик") : item ? t("Сохранить изменения") : t("Создать заявку")}</button>
        {placement && !site?.isPublished && !site?.moderationReason && <button type="submit" value="publish" className={'button ' +
          (params.get('publish') === 'true' ? 'button-red' : 'button-outline')} disabled={busy}>{t("Опубликовать")}</button>}
        <Link className="button button-outline" to={savedId ? route + '/' + savedId : route}>{t("Назад")}</Link>
      </div>
    </form>
  </>
}

export function RecordEditor({ kind, editing = false }: { kind: RecordKind; editing?: boolean }) {
  useLocale()
  const { id } = useParams()
  const { endpoint, route, list } = config[kind]
  const query = useApiData<Placement | AdRequest>(editing ? endpoint + '/' + id : null)
  const formats = useApiData<Formats>('/api/placement-formats')
  return <main className="work-page records-page">
    <BackLink to={editing ? route + '/' + id : route}>{editing ? t("К записи") : list}</BackLink>
    <DataState query={formats}>{items => editing
      ? <DataState query={query}>{item => (!item.isArchived && ('priceKzt' in item ? item.isMine : !item.isCancelled))
        ? <RecordForm kind={kind} item={item} formats={items} key={item.id} />
        : <p className="record-message" role="alert">{t("Эту запись нельзя редактировать.")}</p>
      }</DataState>
      : <RecordForm kind={kind} formats={items} key={kind} />
    }</DataState>
  </main>
}
