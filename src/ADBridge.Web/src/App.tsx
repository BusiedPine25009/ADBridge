// Единая таблица маршрутов сайта: связывает URL с компонентами публичных, рабочих и административных страниц.
import { AdminOverview, AdminUsers, AdminUserDetail, AdminReports, AdminPublications, AdminDeals, AdminAudit } from './Admin/AdminPages'
import { MyReportsPage } from './Admin/ReportPages'
import { ProfilePage } from './Users/ProfilePage'
import { NotificationsPage } from './Marketplace/NotificationsPage'
import { OpenRequestPage, OpenRequestsPage } from './Requests/PublicRequestPages'
import { SubscriptionsPage } from './Marketplace/MarketplacePages'
import ChatsPage from './Chats/ChatsPage'
import { DealPage } from './Deals/DealPage'
import TrashPage from './Trash/TrashPage'
import { DealsPage, OfferEditor, OffersPage } from './Deals/OfferAndDealPages'
import { useEffect } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppearancePage } from './Appearance/AppearanceSettings'
import { t, useLocale } from './Localization/LanguageSettings'
import { AdminSupport, MySupport, NewSupport, PublicSupport, SupportDetail } from './Support/SupportPages'
import { CatalogPage } from './Placements/CatalogPage'
import { RecordDetail, RecordEditor } from './Records/RecordPages'
import { RequestsPage } from './Requests/RequestsPage'
import WorkspaceOverview from './Workspace/WorkspaceOverview'
import PlacementMatches from './Matching/PlacementMatches'
import { AuthProvider, useAuth } from './Authentication/AuthContext'
import { LoginPage, RegisterPage } from './Authentication/AuthPages'
import { ProtectedRoute, AdminRoute } from './Authentication/RouteGuards'
import { AccountPage, AccountSettings } from './Users/AccountPages'
import { PublicLayout } from './Landing/PublicLayout'
import { LandingPage } from './Landing/LandingPage'

function ScrollToHash() {
  useLocale()
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0)
      return
    }
    const timer = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 80)
    return () => window.clearTimeout(timer)
  }, [pathname, hash])
  return null
}

function WorkspacePage() {
  useLocale()
  const { user } = useAuth()
  return user && <WorkspaceOverview user={user} />
}

function SupportLanding() {
  useLocale()
  const { user } = useAuth()
  return <PublicSupport signedIn={!!user} />
}

function NotFound() {
  useLocale()
  return <main className="simple-page container"><div className="eyebrow">{t("404 / СТРАНИЦА НЕ НАЙДЕНА")}</div><h1>{t("Кажется,")}<br/><span>{t("мы свернули.")}</span></h1><Link className="button button-red" to="/">{t("На главную ")}<ArrowRight size={16}/></Link></main> }

export default function App() {
  useLocale()
  return <AuthProvider><ScrollToHash /><Routes>
    <Route element={<PublicLayout />}>
      <Route path="/" element={<LandingPage />} />
      <Route path="/bloggers" element={<Navigate to="/#examples" replace />} />
      <Route path="/transport" element={<Navigate to="/#examples" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/support" element={<SupportLanding />} />
      <Route path="*" element={<NotFound />} />
    </Route>
    <Route element={<ProtectedRoute />}>
      <Route path="/app" element={<WorkspacePage />} />
      <Route path="/account" element={<AccountPage />} />
      <Route path="/account/settings" element={<AccountSettings />} />
      <Route path="/account/appearance" element={<AppearancePage />} />
      <Route path="/open-requests" element={<OpenRequestsPage />} />
      <Route path="/open-requests/:id" element={<OpenRequestPage />} />
      <Route path="/subscriptions" element={<SubscriptionsPage />} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/chats" element={<ChatsPage />} />
      <Route path="/chats/:id" element={<ChatsPage />} />
      <Route path="/catalog" element={<CatalogPage />} />
      <Route path="/catalog/new" element={<RecordEditor kind="placement" />} />
      <Route path="/catalog/:id" element={<RecordDetail kind="placement" key="placement" />} />
      <Route path="/catalog/:id/edit" element={<RecordEditor kind="placement" editing />} />
      <Route path="/requests" element={<RequestsPage />} />
      <Route path="/requests/new" element={<RecordEditor kind="request" />} />
      <Route path="/requests/:id" element={<RecordDetail kind="request" key="request" />} />
      <Route path="/requests/:id/matches" element={<PlacementMatches />} />
      <Route path="/offers" element={<OffersPage />} />
      <Route path="/offers/new" element={<OfferEditor />} />
      <Route path="/deals" element={<DealsPage />} />
      <Route path="/deals/:id" element={<DealPage />} />
      <Route path="/profiles/:id" element={<ProfilePage />} />
      <Route path="/trash" element={<TrashPage />} />
      <Route path="/requests/:id/edit" element={<RecordEditor kind="request" editing />} />
      <Route path="/reports" element={<MyReportsPage />} />
      <Route path="/support/my" element={<MySupport />} />
      <Route path="/support/new" element={<NewSupport />} />
      <Route path="/support/tickets/:id" element={<SupportDetail />} />
    </Route>
    <Route path="/admin" element={<AdminRoute />}>
      <Route index element={<AdminOverview />} />
      <Route path="users" element={<AdminUsers />} />
      <Route path="users/:id" element={<AdminUserDetail />} />
      <Route path="reports" element={<AdminReports />} />
      <Route path="placements" element={<AdminPublications kind="placement" key="placement" />} />
      <Route path="requests" element={<AdminPublications kind="request" key="request" />} />
      <Route path="deals" element={<AdminDeals />} />
      <Route path="audit" element={<AdminAudit />} />
      <Route path="support" element={<AdminSupport />} />
      <Route path="support/:id" element={<SupportDetail admin />} />
    </Route>
  </Routes></AuthProvider>
}
