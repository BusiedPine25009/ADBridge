// Страницы своего профиля и настроек аккаунта.
import { t, useLocale } from '../Localization/LanguageSettings'
import { useAuth } from '../Authentication/AuthContext'
import { ProfilePage } from './ProfilePage'
import { LinkedPhone } from '../Authentication/PhoneForms'

export function AccountPage() {
  useLocale()
  const { user, updateProfile } = useAuth()
  return user && <ProfilePage user={user} onProfileChange={updateProfile} />
}

export function AccountSettings() {
  useLocale()
  const { user } = useAuth()
  return user && <main className="work-page">
    <div className="work-page-heading"><h1>{t("Настройки аккаунта")}</h1></div>
    <section className="work-panel deal-panel"><h2>{t("Личные данные")}</h2>
      <dl className="record-values"><div><dt>Email</dt><dd>{user.email || t("Не указан")}</dd></div>
        <div><dt>{t("Роль")}</dt><dd>{user.isAdmin ? t("Администратор") : t("Пользователь")}</dd></div></dl>
      <LinkedPhone />
    </section>
  </main>
}
