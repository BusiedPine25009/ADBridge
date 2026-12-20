// Ограничение переходов на страницы рабочего пространства и административного раздела.
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { t, useLocale } from '../Localization/LanguageSettings'
import { useAuth } from './AuthContext'
import WorkLayout from '../Workspace/WorkspaceLayout'

// Без активной сессии переводим на форму входа.
export function ProtectedRoute() {
  useLocale()
  const { user, loading, logout } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <WorkLayout user={user} logout={logout} />
}

// На клиенте отображаем администратора только для роли Admin; сервер выполняет собственную проверку.
export function AdminRoute() {
  useLocale()
  const { user, loading, logout } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (user.isAdmin) return <WorkLayout user={user} logout={logout} moderation />
  return <main className="work-page">
    <div className="work-page-heading"><div><h1>{t("Доступ закрыт")}</h1><p>{t("Этот раздел доступен администраторам ADBridge.")}</p></div></div>
    <section className="work-panel work-empty">
      <span className="work-empty-icon"><LockKeyhole size={21} aria-hidden="true" /></span>
      <h2>{t("Недостаточно прав")}</h2>
      <Link className="button button-red" to="/app">{t("Вернуться к обзору ")}<ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  </main>
}

function LoadingPage() {
  useLocale()
  return <main className="simple-page container"><div className="loading-mark" /><p role="status">{t("Загружаем рабочее пространство…")}</p></main>
}
