// Редактор и галерея фотографий, превью и заглушка площадки.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useEffect, useId, useRef } from 'react'
import { ImageIcon, X } from 'lucide-react'
import { photoUrl } from '../Api/ApiClient'

const photoLimit = 5
const fileLimit = 5 * 1024 * 1024
const mimeTypes = ['image/jpeg', 'image/png', 'image/webp']

export type EditablePhoto = { id: string; file?: File }

export function PhotoEditor({ photos, onChange, disabled, error, onError, limit = photoLimit, title = t("Фотографии"), urlFor = photoUrl }: {
  photos: EditablePhoto[]
  onChange: (photos: EditablePhoto[]) => void
  disabled: boolean
  error: string
  onError: (message: string) => void
  limit?: number
  title?: string
  urlFor?: (id: string) => string
}) {
  useLocale()
  const labelId = useId()
  const helpId = useId()
  function add(files: File[]) {
    if (photos.length + files.length > limit) {
      onError(limit === 1 ? t("Можно прикрепить одно фото.") : t("Можно прикрепить до 5 фотографий."))
      return
    }
    if (files.some(file => file.size < 1 || file.size > fileLimit || (file.type && !mimeTypes.includes(file.type)))) {
      onError(t("Выберите фотографии JPG, PNG или WebP до 5 МБ."))
      return
    }
    onChange([...photos, ...files.map(file => ({ id: crypto.randomUUID(), file }))])
  }

  return <section className="photo-editor" aria-labelledby={labelId}>
    <h2 id={labelId}>{title} <span className="optional-label">{t("необязательно")}</span></h2>
    <p id={helpId}>{limit === 1 ? t("Одно фото") : t("До ") + limit + t(" фото")}{t(" JPG, PNG или WebP, до 5 МБ.")}</p>
    {photos.length > 0 && <ul className="photo-editor-grid">
      {photos.map((photo, index) => <li key={photo.id}>
        <PhotoPreview urlFor={urlFor} photo={photo} label={t("Фото ") + (index + 1)} />
        <button type="button" className="photo-remove" disabled={disabled} aria-label={t("Убрать фото ") + (index + 1)}
          onClick={() => onChange(photos.filter(item => item.id !== photo.id))}><X size={17} aria-hidden="true" /></button>
      </li>)}
    </ul>}
    {error && <p className="form-error" role="alert">{localizeError(error)}</p>}
    {photos.length < limit && <label className="photo-select">{limit === 1 ? t("Добавить фото") : t("Добавить фотографии")}
      <input type="file" multiple={limit > 1} accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={disabled}
        aria-describedby={helpId} onChange={event => {
          add(Array.from(event.target.files ?? []))
          event.target.value = ''
        }} />
    </label>}
  </section>
}

function PhotoPreview({ photo, label, urlFor }: { photo: EditablePhoto; label: string; urlFor: (id: string) => string }) {
  useLocale()
  const preview = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const image = preview.current
    if (!photo.file || !image) return
    const url = URL.createObjectURL(photo.file)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [photo.file, photo.id])

  return <img ref={preview} src={photo.file ? undefined : urlFor(photo.id)} alt={label} />
}

export function PlacementCover({ id }: { id?: string }) {
  useLocale()
  return <div className="placement-cover">
    {id ? <img src={photoUrl(id)} alt={t("Обложка площадки")} loading="lazy" /> : <div className="placement-cover-empty">
      <ImageIcon size={24} aria-hidden="true" /><span>{t("Без фото")}</span>
    </div>}
  </div>
}

export function PhotoGallery({ ids }: { ids: string[] }) {
  useLocale()
  if (!ids.length) return null
  return <section className="record-gallery">
    <h2>{t("Фотографии")}</h2>
    <div className="record-gallery-grid">
      {ids.map((id, index) => <a href={photoUrl(id)} target="_blank" rel="noreferrer" key={id} aria-label={t("Открыть фото ") + (index + 1)}>
        <img src={photoUrl(id)} alt={t("Фото ") + (index + 1)} loading="lazy" />
      </a>)}
    </div>
  </section>
}
