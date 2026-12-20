// Аватар пользователя с подстановкой инициалов при отсутствии изображения.
import { useLocale } from '../Localization/LanguageSettings'
import { useState } from 'react'
import { sharedPhotoUrl } from '../Api/ApiClient'

export default function Avatar({ name, avatarId }: { name: string; avatarId?: string | null }) {
  useLocale()
  const [failedId, setFailedId] = useState<string>()
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? []
  const initials = words.slice(0, 2).map(part => Array.from(part)[0]).join('')

  return <span className="work-avatar" aria-hidden="true">
    {avatarId && avatarId !== failedId
      ? <img src={sharedPhotoUrl(avatarId)} alt="" onError={() => setFailedId(avatarId)} />
      : initials.toLocaleUpperCase('ru') || 'A'}
  </span>
}
