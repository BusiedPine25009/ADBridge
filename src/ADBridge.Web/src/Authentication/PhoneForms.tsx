// Формы ввода телефона и кода подтверждения, привязка номера в аккаунте.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiRequest } from '../Api/ApiClient'
import { useWriteAction } from '../Api/useWriteAction'
import { DataState, useApiData } from '../Api/ApiData'

export function PhoneCodeForm({ registration, onVerified }: { registration: boolean; onVerified: () => Promise<void> | void }) {
  useLocale()
  const [number, setNumber] = useState('')
  const [delivery, setDelivery] = useState<'sms' | 'local'>()
  const action = useWriteAction()
  const path = registration ? '/api/auth/phone' : '/api/auth/phone/linked'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const payload = { number, code: data.get('code'), name: data.get('name'), password: data.get('password') }
    void action.run(async () => {
      await apiRequest(registration ? path + '/register' : path, { method: 'POST', body: JSON.stringify(payload) })
      await onVerified()
    })
  }

  return <form className={registration ? 'auth-form phone-code-form' : 'record-fields'} onSubmit={submit}>
    <h2>{registration ? t("Регистрация по телефону") : t("Привязать телефон")}</h2>
    <label>{t("Телефон")}<input type="tel" name="number" autoComplete="tel" maxLength={40} required
      placeholder="+7 700 000 00 00" value={number} disabled={action.busy}
      onChange={event => { setNumber(event.target.value); setDelivery(undefined) }} /></label>
    <div className="record-actions">
      <button className="button button-outline" type="button" disabled={action.busy || !number.trim()}
        onClick={() => void action.run(async () => {
          const result = await apiRequest<{ delivery: 'sms' | 'local' }>(path + '/code', {
            method: 'POST', body: JSON.stringify({ number }),
          })
          setDelivery(result.delivery)
        })}>{delivery ? t("Запросить новый код") : t("Получить код")}</button>
    </div>
    {delivery && <>
      <p role="status">{delivery === 'local'
        ? t("Локальный режим. Код сохранён в папке оператора. SMS не отправлялась.")
        : t("Код отправлен по SMS. Он действует 5 минут.")}</p>
      <label>{t("Код подтверждения")}<input name="code" inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{6}" maxLength={6} required disabled={action.busy} /></label>
      {registration && <>
        <label>{t("Имя")}<input name="name" autoComplete="name" minLength={2} maxLength={80} required /></label>
        <label>{t("Пароль")}<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      </>}
    </>}
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    {delivery && <div className="record-actions"><button className="button button-red" disabled={action.busy}>
      {registration ? t("Зарегистрироваться") : t("Подтвердить номер")}
    </button></div>}
  </form>
}

export function LinkedPhone() {
  useLocale()
  const query = useApiData<{ number: string | null }>('/api/auth/phone/linked')
  return <DataState query={query}>{data => data.number
    ? <dl className="record-values"><div><dt>{t("Подтверждённый телефон")}</dt><dd>{data.number}</dd></div></dl>
    : <PhoneCodeForm registration={false} onVerified={query.reload} />}</DataState>
}
