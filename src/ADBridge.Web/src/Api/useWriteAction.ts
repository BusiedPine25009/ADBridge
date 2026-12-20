// Общее состояние изменяющего запроса: выполнение, ошибка и защита от повторного нажатия.
import { t } from '../Localization/LanguageSettings'
import { useRef, useState } from 'react'

export function useWriteAction() {
  const inFlight = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (reason) { setError(reason instanceof Error ? reason.message : t("Не удалось сохранить данные.")) }
    finally { setBusy(false); inFlight.current = false }
  }
  return { busy, error, run }
}
