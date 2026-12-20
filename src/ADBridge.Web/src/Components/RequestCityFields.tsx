// Поля географии с подсказками городов для площадок и заявок.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useId, useState } from 'react'

export type Geography = { country: string; cities: { name: string; aliases: string[] }[] }
const normalize = (value: string) => value.trim().toLocaleLowerCase('ru').replace(/[\s-]+/g, ' ')

export default function RequestCityFields({ initialCountry, initialCity, data, cityError }: { initialCountry?: string | null; initialCity?: string | null; data?: Geography; cityError?: string }) {
  useLocale()
  const [country, setCountry] = useState(initialCountry ?? '')
  const [city, setCity] = useState(initialCity ?? '')
  const [show, setShow] = useState(false)
  const suggestionsId = useId()
  const countriesId = useId()
  const query = normalize(city)
  const countryMatches = !country.trim() || [data?.country ?? '', 'Қазақстан', 'Kazakhstan', 'KZ']
    .some(value => normalize(value) === normalize(country))
  const suggestions = show && data && countryMatches ? data.cities.filter(item =>
    [item.name, ...item.aliases].some(value => normalize(value).includes(query))).slice(0, 6) : []

  return <div className="record-form-row">
    <label>{t("Страна ")}<span className="optional-label">{t("необязательно")}</span>
      <input name="country" list={countriesId} maxLength={80} value={country} onChange={event => setCountry(event.target.value)} />
      <datalist id={countriesId}>{data && <option value={data.country} />}</datalist>
    </label>
    <div className="record-field city-field" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setShow(false)
    }} onKeyDown={event => {
      if (event.key === 'Escape' && show) {
        event.currentTarget.querySelector('input')?.focus()
        setShow(false)
      }
    }}>
      <label htmlFor={suggestionsId + '-input'}>{t("Город ")}<span className="optional-label">{t("необязательно")}</span></label>
      <input id={suggestionsId + '-input'} name="city" maxLength={80} autoComplete="off" value={city}
        aria-invalid={cityError ? true : undefined} aria-describedby={cityError ? suggestionsId + '-error' : undefined}
        aria-controls={suggestions.length ? suggestionsId : undefined}
        onFocus={() => setShow(true)} onChange={event => { setCity(event.target.value); setShow(true) }} />
      {cityError && <small id={suggestionsId + '-error'} className="record-field-error">{localizeError(cityError)}</small>}
      {suggestions.length > 0 && <ul id={suggestionsId} className="city-suggestions" aria-label={t("Подсказки городов")}>
        {suggestions.map(item => <li key={item.name}><button type="button" onPointerDown={event => event.preventDefault()} onClick={event => {
          setCity(item.name)
          if (!country.trim() && data) setCountry(data.country)
          event.currentTarget.closest('.city-field')?.querySelector('input')?.focus()
          setShow(false)
        }}>{item.name}</button></li>)}
      </ul>}
    </div>
  </div>
}
