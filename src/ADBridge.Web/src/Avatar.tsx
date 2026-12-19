import { useLocale } from './i18n'
import { useState } from 'react'
import { sharedPhotoUrl } from './api'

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
