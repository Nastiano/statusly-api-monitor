import { Link } from 'react-router'
import { useI18n } from '../lib/i18n.ts'
import { formatDuration } from '../lib/stats.ts'
import type { Incident } from '../lib/types.ts'

export interface NamedIncident extends Incident {
  monitorName: string
}

export function IncidentList({ incidents, now, showMonitor = true }: { incidents: NamedIncident[]; now: number; showMonitor?: boolean }) {
  const { m } = useI18n()
  const date = new Intl.DateTimeFormat(m.locale, { dateStyle: 'medium', timeStyle: 'short' })
  if (incidents.length === 0) return <p className="text-sm text-muted">{m.incidents.empty}</p>
  return (
    <ul className="grid gap-2" data-testid="incidents">
      {incidents.map((incident) => {
        const ongoing = incident.endedAt === null
        const end = incident.endedAt ? Date.parse(incident.endedAt) : now
        return (
          <li key={incident.monitorId + incident.startedAt} className="grid gap-1 rounded-lg border border-line bg-surface p-3 text-sm sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-4" data-ongoing={ongoing}>
            <span className={`w-fit rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ongoing ? 'border-down text-down' : 'border-up text-up'}`}>
              {ongoing ? m.incidents.ongoing : m.incidents.resolved}
            </span>
            <span className="min-w-0">
              {showMonitor && (
                <Link to={`/m/${incident.monitorId}`} className="font-semibold hover:text-accent hover:underline">{incident.monitorName}</Link>
              )}
              {showMonitor && ' · '}
              <span className="text-muted">{m.incidents.failedChecks(incident.failedChecks)}</span>
            </span>
            <span className="tabular text-xs text-muted">
              {date.format(Date.parse(incident.startedAt))} · {formatDuration(end - Date.parse(incident.startedAt))}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
