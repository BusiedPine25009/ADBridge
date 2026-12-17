export type Availability = 'busy' | 'no_overlap' | 'unknown'

const labels: Record<Availability, string> = {
  busy: 'Занята на эти даты',
  no_overlap: 'Нет пересечения с известными бронированиями',
  unknown: 'Доступность требует уточнения',
}

export function MatchAvailability({ status }: { status: Availability }) {
  return <div className="match-availability">
    <span className={'work-status-pill match-availability-' + status}>{labels[status]}</span>
    {status === 'busy' && <p className="match-explanation">
      Период заявки пересекается с датами согласованной сделки.
    </p>}
  </div>
}
