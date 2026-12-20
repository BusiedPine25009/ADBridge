// Общие адреса списков площадок и локализованные состояния публикации.
import { t } from '../Localization/LanguageSettings'
import type { Placement } from '../Records/RecordTypes'

export const myPlacementsUrl = '/catalog?mine=true'
export const draftsUrl = myPlacementsUrl + '&drafts=true'

export function placementStatus(item: Placement) {
  if (item.moderationReason) return t("Скрыта модератором")
  if (item.isPublished) return t("Опубликована")
  return item.wasPublished ? t("Снята с публикации") : t("Черновик")
}
