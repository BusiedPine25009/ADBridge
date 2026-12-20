// Главная страница пользователя со счётчиками площадок и заявок.
import { t, useLocale, formatNumber } from '../Localization/LanguageSettings'
import { ArrowRight, CircleX, ClipboardList, Eye, EyeOff, PanelsTopLeft, Plus, Megaphone, Handshake } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DataState, useApiData } from '../Api/ApiData'
import { RequestList } from '../Requests/RequestsPage'
import type { AdRequest, Catalog } from '../Records/RecordTypes'
import type { WorkspaceUser } from './WorkspaceLayout'

export default function WorkspaceOverview({ user }: { user: WorkspaceUser }) {
  useLocale()
  const placements = useApiData<Catalog>('/api/placements?mine=true')
  const requests = useApiData<AdRequest[]>('/api/ad-requests')
  return <main className="work-page">
    <div className="work-page-heading">
      <div><h1>{t("Обзор")}</h1><p>{t("Здравствуйте, ")}{user.name}{t(". Здесь сводка по вашим площадкам и заявкам.")}</p></div>
      <div className="work-page-actions">
        <Link className="button button-outline" to="/catalog/new"><Plus size={17} aria-hidden="true" />{t("Добавить площадку")}</Link>
        <Link className="button button-red" to="/requests/new"><Plus size={17} aria-hidden="true" />{t("Создать заявку")}</Link>
      </div>
    </div>

    <section className="work-summary" aria-label={t("Сводка по записям")}>
      <DataState query={placements}>{catalog => {
        const published = catalog.items.filter(item => item.isPublished).length
        return <>
          <Metric icon={Eye} label={t("Опубликованные площадки")} value={published} to="/catalog?mine=true&published=true" />
          <Metric icon={EyeOff} label={t("Неопубликованные площадки")} value={catalog.items.length - published} to="/catalog?mine=true&published=false" />
        </>
      }}</DataState>
      <DataState query={requests}>{items => {
        const active = items.filter(item => !item.isCancelled).length
        return <>
          <Metric icon={ClipboardList} label={t("Активные заявки")} value={active} to="/requests?status=active" />
          <Metric icon={CircleX} label={t("Отменённые заявки")} value={items.length - active} to="/requests?status=cancelled" />
        </>
      }}</DataState>
    </section>
    <nav className="work-page-actions work-overview-links" aria-label={t("Разделы обзора")}>
      <Link className="button button-outline" to="/open-requests"><Megaphone size={17} aria-hidden="true" />{t("Все заявки")}</Link>
      <Link className="button button-outline" to="/deals"><Handshake size={17} aria-hidden="true" />{t("Сделки")}</Link>
    </nav>

    {requests.state.status === 'ready' &&
      <RequestList items={requests.state.data.slice(0, 5)} title={t("Последние мои заявки")}
        action={<Link className="work-text-link" to="/requests">{t("Мои заявки ")}<ArrowRight size={16} aria-hidden="true" /></Link>} />
    }
    {placements.state.status === 'ready' && placements.state.data.items.length === 0 &&
      <section className="work-panel work-overview-prompt">
        <span className="work-empty-icon"><PanelsTopLeft size={21} aria-hidden="true" /></span>
        <div><h2>{t("У вас пока нет площадок")}</h2><p>{t("Опубликуйте первую площадку, чтобы её увидели в каталоге.")}</p></div>
        <Link className="work-text-link" to="/catalog/new">{t("Добавить площадку ")}<ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    }
  </main>
}

function Metric({ icon: Icon, label, value, to }: { icon: typeof Eye; label: string; value: number; to: string }) {
  useLocale()
  return <Link to={to} className="work-metric">
    <span className="work-metric-label">{label}</span>
    <span className="work-metric-icon"><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
    <strong>{formatNumber(value)}</strong>
  </Link>
}
