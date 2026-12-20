import { Activity, CircleAlert, CircleCheck, CircleDashed, CircleOff, Plus, RefreshCw, RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { MAX_MONITORS } from '../../supabase/functions/_shared/rules.ts'
import type { Statusly } from '../hooks/useStatusly.ts'
import { formatMs, formatPercent, timeAgo } from '../lib/format.ts'
import { useI18n } from '../lib/i18n.ts'
import { deriveIncidents, inRange, latencyStats, monitorStatus, RANGE_MS, uptimePercent } from '../lib/stats.ts'
import type { RangeKey } from '../lib/types.ts'
import { IncidentList, type NamedIncident } from './IncidentList.tsx'
import { buttonClass, primaryClass } from './Modal.tsx'
import { MonitorCard } from './MonitorCard.tsx'

const RANGES: RangeKey[] = ['1h', '24h', '7d']

export function Dashboard({ data, range, onRange, now, onNew }: { data: Statusly; range: RangeKey; onRange: (r: RangeKey) => void; now: number; onNew: () => void }) {
  const { m } = useI18n()
  const { monitors, checks } = data

  const byMonitor = useMemo(() => {
    const map = new Map<string, typeof checks>()
    for (const monitor of monitors) map.set(monitor.id, [])
    for (const check of checks) map.get(check.monitorId)?.push(check)
    return map
  }, [monitors, checks])

  const statuses = monitors.map((monitor) => monitorStatus(monitor, byMonitor.get(monitor.id) ?? []))
  const down = statuses.filter((s) => s === 'down').length
  const degraded = statuses.filter((s) => s === 'degraded').length
  const active = statuses.filter((s) => s !== 'paused')
  const waiting = active.length > 0 && active.every((s) => s === 'pending')

  const scoped = inRange(checks.filter((c) => byMonitor.has(c.monitorId)), range, now)
  const stats = latencyStats(scoped)

  const incidents: NamedIncident[] = monitors
    .flatMap((monitor) => deriveIncidents(monitor.id, byMonitor.get(monitor.id) ?? []).map((i) => ({ ...i, monitorName: monitor.name })))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
  const incidentsInRange = incidents.filter((i) => i.endedAt === null || Date.parse(i.endedAt) >= now - RANGE_MS[range])

  const banner =
    monitors.length === 0
      ? { text: m.summary.none, tone: 'text-muted', Icon: CircleDashed }
      : down > 0
        ? { text: m.summary.someDown(down), tone: 'text-down', Icon: CircleOff }
        : degraded > 0
          ? { text: m.summary.someDegraded(degraded), tone: 'text-warn', Icon: CircleAlert }
          : waiting
            ? { text: m.summary.waiting, tone: 'text-muted', Icon: CircleDashed }
            : { text: m.summary.allUp, tone: 'text-up', Icon: CircleCheck }

  const full = monitors.length >= MAX_MONITORS

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <section aria-labelledby="overall" className="grid gap-4 rounded-xl border border-line bg-surface p-5">
        <output className="flex flex-wrap items-center gap-3" data-testid="overall">
          <banner.Icon size={26} className={banner.tone} aria-hidden="true" />
          <h2 id="overall" className={`text-xl font-semibold ${banner.tone}`}>{banner.text}</h2>
        </output>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Tile label={m.summary.monitors} value={String(monitors.length)} />
          <Tile label={m.summary.uptime(m.rangeShort[range])} value={formatPercent(uptimePercent(scoped))} />
          <Tile label={m.summary.p95(m.rangeShort[range])} value={formatMs(stats.p95)} />
          <Tile label={m.summary.incidents(m.rangeShort[range])} value={String(incidentsInRange.length)} />
        </dl>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <fieldset className="m-0 inline-flex min-w-0 overflow-hidden rounded-lg border border-line p-0">
          <legend className="sr-only">{m.rangeLabel}</legend>
          {RANGES.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={range === key}
              onClick={() => onRange(key)}
              className={`min-h-10 px-3.5 text-sm font-semibold ${range === key ? 'bg-accent text-accent-ink' : 'bg-raised text-ink hover:bg-surface'}`}
            >
              {m.rangeShort[key]}
            </button>
          ))}
        </fieldset>
        <button type="button" className={primaryClass} onClick={onNew} disabled={full}>
          <Plus size={16} aria-hidden="true" />{m.toolbar.add}
        </button>
        <button type="button" className={buttonClass} onClick={() => data.checkAll.mutate(monitors.filter((x) => !x.paused).map((x) => x.id))} disabled={data.checkAll.isPending || monitors.length === 0}>
          <RefreshCw size={16} aria-hidden="true" className={data.checkAll.isPending ? 'animate-spin' : ''} />{m.toolbar.runAll}
        </button>
        <button type="button" className={buttonClass} onClick={() => data.reset.mutate()} disabled={data.reset.isPending}>
          <RotateCcw size={16} aria-hidden="true" />{m.toolbar.reset}
        </button>
        <p className="ml-auto text-xs text-muted" aria-live="polite">
          {full && <span className="mr-3">{m.toolbar.limit(MAX_MONITORS)}</span>}
          {data.refreshing ? m.toolbar.refreshing : data.updatedAt ? m.toolbar.updated(timeAgo(data.updatedAt, now, m.locale)) : ''}
        </p>
      </div>

      {monitors.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{m.states.empty}</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label={m.summary.monitors}>
          {monitors.map((monitor) => (
            <MonitorCard key={monitor.id} monitor={monitor} checks={byMonitor.get(monitor.id) ?? []} range={range} now={now} />
          ))}
        </ul>
      )}

      <section aria-labelledby="incidents" className="grid gap-3">
        <h2 id="incidents" className="flex items-center gap-2 text-lg font-semibold"><Activity size={18} aria-hidden="true" />{m.incidents.title}</h2>
        <p className="text-sm text-muted">{m.incidents.rule}</p>
        <IncidentList incidents={incidents} now={now} />
      </section>
    </div>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular text-2xl font-semibold">{value}</dd>
    </div>
  )
}
