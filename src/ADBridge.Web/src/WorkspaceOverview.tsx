import { ArrowRight, CircleX, ClipboardList, Eye, EyeOff, PanelsTopLeft, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DataState, RequestList, useApiData } from './WorkspaceRecords'
import type { AdRequest, Catalog } from './WorkspaceRecords'
import type { WorkspaceUser } from './WorkLayout'

export default function WorkspaceOverview({ user }: { user: WorkspaceUser }) {
  const placements = useApiData<Catalog>('/api/placements?mine=true')
  const requests = useApiData<AdRequest[]>('/api/ad-requests')
  return <main className="work-page">
    <div className="work-page-heading">
      <div><h1>Обзор</h1><p>Здравствуйте, {user.name}. Здесь сводка по вашим площадкам и заявкам.</p></div>
      <div className="work-page-actions">
        <Link className="button button-outline" to="/catalog/new"><Plus size={17} aria-hidden="true" />Добавить площадку</Link>
        <Link className="button button-red" to="/requests/new"><Plus size={17} aria-hidden="true" />Создать заявку</Link>
      </div>
    </div>

    <nav className="work-page-actions" aria-label="Разделы обзора">
      <Link className="work-text-link" to="/open-requests">Все заявки <ArrowRight size={16} aria-hidden="true" /></Link>
      <Link className="work-text-link" to="/deals">Сделки <ArrowRight size={16} aria-hidden="true" /></Link>
    </nav>

    <section className="work-summary" aria-label="Сводка по записям">
      <DataState query={placements}>{catalog => {
        const published = catalog.items.filter(item => item.isPublished).length
        return <>
          <Metric icon={Eye} label="Опубликованные площадки" value={published} to="/catalog?mine=true" />
          <Metric icon={EyeOff} label="Неопубликованные площадки" value={catalog.items.length - published} to="/catalog?mine=true" />
        </>
      }}</DataState>
      <DataState query={requests}>{items => {
        const active = items.filter(item => !item.isCancelled).length
        return <>
          <Metric icon={ClipboardList} label="Активные заявки" value={active} to="/requests" />
          <Metric icon={CircleX} label="Отменённые заявки" value={items.length - active} to="/requests" />
        </>
      }}</DataState>
    </section>

    {requests.state.status === 'ready' &&
      <RequestList items={requests.state.data.slice(0, 5)} title="Последние мои заявки"
        action={<Link className="work-text-link" to="/requests">Мои заявки <ArrowRight size={16} aria-hidden="true" /></Link>} />
    }
    {placements.state.status === 'ready' && placements.state.data.items.length === 0 &&
      <section className="work-panel work-overview-prompt">
        <span className="work-empty-icon"><PanelsTopLeft size={21} aria-hidden="true" /></span>
        <div><h2>У вас пока нет площадок</h2><p>Опубликуйте первую площадку, чтобы её увидели в каталоге.</p></div>
        <Link className="work-text-link" to="/catalog/new">Добавить площадку <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    }
  </main>
}

function Metric({ icon: Icon, label, value, to }: { icon: typeof Eye; label: string; value: number; to: string }) {
  return <Link to={to} className="work-metric">
    <div className="work-metric-top"><span><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
      <ArrowRight size={17} aria-hidden="true" /></div>
    <strong>{value}</strong>
    <span>{label}</span>
  </Link>
}
