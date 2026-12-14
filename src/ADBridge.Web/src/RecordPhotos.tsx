import { useEffect, useRef } from 'react'
import { ImageIcon, X } from 'lucide-react'
import { photoUrl } from './api'

const photoLimit = 5
const fileLimit = 5 * 1024 * 1024
const mimeTypes = ['image/jpeg', 'image/png', 'image/webp']

export type EditablePhoto = { id: string; file?: File }

export function PhotoEditor({ photos, onChange, disabled, error, onError }: {
  photos: EditablePhoto[]
  onChange: (photos: EditablePhoto[]) => void
  disabled: boolean
  error: string
  onError: (message: string) => void
}) {
  function add(files: File[]) {
    if (photos.length + files.length > photoLimit) {
      onError('Можно прикрепить до 5 фотографий.')
      return
    }
    if (files.some(file => file.size < 1 || file.size > fileLimit || (file.type && !mimeTypes.includes(file.type)))) {
      onError('Выберите фотографии JPG, PNG или WebP до 5 МБ.')
      return
    }
    onChange([...photos, ...files.map(file => ({ id: crypto.randomUUID(), file }))])
  }

  return <section className="photo-editor" aria-labelledby="photo-editor-heading">
    <h2 id="photo-editor-heading">Фотографии <span className="optional-label">необязательно</span></h2>
    <p id="photo-help">До {photoLimit} фото JPG, PNG или WebP, до 5 МБ каждое.</p>
    {photos.length > 0 && <ul className="photo-editor-grid">
      {photos.map((photo, index) => <li key={photo.id}>
        <PhotoPreview photo={photo} label={'Фото ' + (index + 1)} />
        <button type="button" className="photo-remove" disabled={disabled} aria-label={'Убрать фото ' + (index + 1)}
          onClick={() => onChange(photos.filter(item => item.id !== photo.id))}><X size={17} aria-hidden="true" /></button>
      </li>)}
    </ul>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {photos.length < photoLimit && <label className="photo-select">Добавить фотографии
      <input type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={disabled}
        aria-describedby="photo-help" onChange={event => {
          add(Array.from(event.target.files ?? []))
          event.target.value = ''
        }} />
    </label>}
  </section>
}

function PhotoPreview({ photo, label }: { photo: EditablePhoto; label: string }) {
  const preview = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const image = preview.current
    if (!photo.file || !image) return
    const url = URL.createObjectURL(photo.file)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [photo.file, photo.id])

  return <img ref={preview} src={photo.file ? undefined : photoUrl(photo.id)} alt={label} />
}

export function PlacementCover({ id }: { id?: string }) {
  return <div className="placement-cover">
    {id ? <img src={photoUrl(id)} alt="Обложка площадки" loading="lazy" /> : <div className="placement-cover-empty">
      <ImageIcon size={24} aria-hidden="true" /><span>Без фото</span>
    </div>}
  </div>
}

export function PhotoGallery({ ids }: { ids: string[] }) {
  if (!ids.length) return null
  return <section className="record-gallery">
    <h2>Фотографии</h2>
    <div className="record-gallery-grid">
      {ids.map((id, index) => <a href={photoUrl(id)} target="_blank" rel="noreferrer" key={id} aria-label={'Открыть фото ' + (index + 1)}>
        <img src={photoUrl(id)} alt={'Фото ' + (index + 1)} loading="lazy" />
      </a>)}
    </div>
  </section>
}
