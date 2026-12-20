// Общие элементы поиска, сброса поля и фильтрации через параметры URL.
import { t, useLocale } from '../Localization/LanguageSettings'
import { useId, useRef } from 'react'
import { X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

export const normalizeSearch = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru')

export function useUrlFilters() {
  const [params, setParams] = useSearchParams()
  function setFilter(name: string, value: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (value) next.set(name, value)
      else next.delete(name)
      next.delete('page')
      return next
    }, { replace: true })
  }
  return { params, setFilter, reset: (next = new URLSearchParams()) => setParams(next, { replace: true }) }
}

export function SearchField({ label, name, value, onChange, maxLength = 120, placeholder }: {
  label: string; name: string; value: string; onChange: (value: string) => void; maxLength?: number; placeholder?: string
}) {
  useLocale()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  return <div className="record-field search-field">
    <label htmlFor={id}>{label}</label>
    <div className="search-field-input">
      <input ref={input} id={id} type="search" name={name} value={value} maxLength={maxLength} placeholder={placeholder}
        onChange={event => onChange(event.target.value)} />
      {value && <button type="button" className="search-clear" aria-label={t("Очистить поле «") + label + '»'} onClick={() => {
        onChange('')
        input.current?.focus()
      }}><X size={16} aria-hidden="true" /></button>}
    </div>
  </div>
}
