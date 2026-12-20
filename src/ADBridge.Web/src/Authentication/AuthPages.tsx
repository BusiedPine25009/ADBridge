// Страницы входа и регистрации по email или телефону.
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { PhoneCodeForm } from './PhoneForms'
import { useAuth } from './AuthContext'

function AuthLayout({ children, eyebrow, title, text }: { children: ReactNode; eyebrow: string; title: string; text: string }) {
  useLocale()
  return <main className="auth-page container"><div className="auth-aside"><div className="eyebrow"><span className="eyebrow-dot"/>{eyebrow}</div><h1>{title}</h1><p>{text}</p><div className="auth-aside-note"><LockKeyhole size={16}/>{t(" Защищённая сессия с сохранением входа")}</div></div><div className="auth-panel">{children}<div className="auth-support"><Link className="work-text-link" to="/support">{t("Помощь и поддержка")}</Link></div></div></main>
}
// Форма передаёт введённые данные провайдеру авторизации.
export function LoginPage() {
  useLocale()
  const { login, restrictedMessage } = useAuth()
  const [byPhone, setByPhone] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setBusy(true)
    const data = new FormData(event.currentTarget)
    try {
      await login(String(data.get('identifier')), String(data.get('password')), byPhone)
      const from = (location.state as { from?: { pathname: string; search: string; hash: string } } | null)?.from
      navigate(from ?? '/app', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("Не удалось войти.")) }
    finally { setBusy(false) }
  }
  return <AuthLayout eyebrow={t("С ВОЗВРАЩЕНИЕМ")} title={t("Войти в аккаунт.")} text={t("Рабочее пространство ADBridge для рекламодателей и владельцев площадок.")}><form className="auth-form" onSubmit={onSubmit}><h2>{t("Вход")}</h2>{restrictedMessage && !error && <p className="form-error" role="alert">{localizeError(restrictedMessage)}</p>}
    <button type="button" className="work-text-link" onClick={() => { setByPhone(value => !value); setError('') }}>
      {byPhone ? t("Войти по email") : t("Войти по телефону")}
    </button>
    <label key={String(byPhone)}>{byPhone ? t("Телефон") : 'Email'}
      <input name="identifier" type={byPhone ? 'tel' : 'email'} autoComplete={byPhone ? 'tel' : 'email'}
        maxLength={byPhone ? 40 : 254} required placeholder={byPhone ? '+7 700 000 00 00' : 'you@example.com'} />
    </label><label>{t("Пароль")}<input name="password" type="password" autoComplete="current-password" required placeholder={t("Ваш пароль")}/></label>{error && <div className="form-error" role="alert">{localizeError(error)}</div>}<button className="button button-red form-submit" disabled={busy}>{busy ? t("Входим…") : t("Войти")} <ArrowRight size={16}/></button><p className="form-foot">{t("Нет аккаунта? ")}<Link to="/register">{t("Зарегистрироваться")}</Link></p></form></AuthLayout>
}
// Создаёт аккаунт выбранным способом через API.
export function RegisterPage() {
  useLocale()
  const { register, refreshUser } = useAuth()
  const [byPhone, setByPhone] = useState(false)
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setBusy(true)
    const data = new FormData(event.currentTarget)
    try {
      await register(String(data.get('name')), String(data.get('email')), String(data.get('password')))
      navigate('/app', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("Не удалось создать аккаунт.")) }
    finally { setBusy(false) }
  }
  return <AuthLayout eyebrow={t("ОДИН АККАУНТ ДЛЯ ВСЕХ")} title={t("Создайте аккаунт.")} text={t("Для компаний, частных лиц и подрядчиков. Зарегистрируйтесь, чтобы открыть рабочее пространство.")}><button type="button" className="work-text-link auth-method" onClick={() => { setByPhone(value => !value); setError('') }}>
    {byPhone ? t("Регистрация по email") : t("Регистрация по телефону")}
  </button>
  {byPhone ? <PhoneCodeForm registration onVerified={async () => { await refreshUser(); navigate('/app', { replace: true }) }} />
  : <form className="auth-form" onSubmit={onSubmit}><h2>{t("Регистрация")}</h2><label>{t("Имя")}<input name="name" type="text" autoComplete="name" minLength={2} maxLength={80} required placeholder={t("Как к вам обращаться")}/></label><label>Email<input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></label><label>{t("Пароль")}<input name="password" type="password" autoComplete="new-password" minLength={8} required placeholder={t("Не менее 8 символов, с цифрой")}/></label>{error && <div className="form-error" role="alert">{localizeError(error)}</div>}<button className="button button-red form-submit" disabled={busy}>{busy ? t("Создаём аккаунт…") : t("Зарегистрироваться")} <ArrowRight size={16}/></button><p className="form-foot">{t("Уже есть аккаунт? ")}<Link to="/login">{t("Войти")}</Link></p></form>}</AuthLayout>
}
