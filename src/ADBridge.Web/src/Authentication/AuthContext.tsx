// Состояние авторизации React и актуальный профиль пользователя.
import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocale } from '../Localization/LanguageSettings'
import { apiRequest } from '../Api/ApiClient'
import type { WorkspaceUser } from '../Workspace/WorkspaceLayout'

type User = WorkspaceUser
type CurrentUser = { authenticated: boolean; user: User | null }
type AuthContextValue = {
  user: User | null
  loading: boolean
  restrictedMessage: string
  login: (identifier: string, password: string, byPhone?: boolean) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  updateProfile: (profile: Pick<User, 'name' | 'avatarId'>) => void
  refreshUser: () => Promise<void>
}
const AuthContext = createContext<AuthContextValue | null>(null)

// Хранит текущий аккаунт и обновляет его после входа, изменения профиля и выхода.
export function AuthProvider({ children }: { children: ReactNode }) {
  useLocale()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [restrictedMessage, setRestrictedMessage] = useState('')
  useEffect(() => {
    function restricted(event: Event) {
      setRestrictedMessage((event as CustomEvent<string>).detail)
      setUser(null)
    }
    window.addEventListener('adbridge:restricted', restricted)
    return () => window.removeEventListener('adbridge:restricted', restricted)
  }, [])
  useEffect(() => {
    let active = true
    void apiRequest<CurrentUser>('/api/auth/me')
      .then(current => { if (active) setUser(current.user) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const value: AuthContextValue = {
    user,
    loading,
    restrictedMessage,
    async login(identifier, password, byPhone) {
      const endpoint = byPhone ? '/api/auth/phone/login' : '/api/auth/login'
      const body = byPhone ? { number: identifier, password } : { email: identifier, password }
      const current = await apiRequest<CurrentUser>(endpoint, { method: 'POST', body: JSON.stringify(body) })
      setUser(current.user)
      setRestrictedMessage('')
    },
    async register(name, email, password) {
      const current = await apiRequest<CurrentUser>('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) })
      setUser(current.user)
    },
    async refreshUser() {
      const current = await apiRequest<CurrentUser>('/api/auth/me')
      setUser(current.user)
    },
    updateProfile(profile) { setUser(current => current ? { ...current, ...profile } : current) },
    async logout() {
      await apiRequest('/api/auth/logout', { method: 'POST' })
      setUser(null)
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}
