import { Link } from 'react-router'
import { formatMs, formatPercent, shortUrl, timeAgo } from '../lib/format.ts'
import { useI18n } from '../lib/i18n.ts'
import { inRange, latencyStats, monitorStatus, uptimePercent } from '../lib/stats.ts'
import type { CheckResult, Monitor, RangeKey } from '../lib/types.ts'
import { StatusPill } from './StatusPill.tsx'
import { StatusStrip } from './StatusStrip.tsx'

export function MonitorCard({ monitor, checks, range, now }: { monitor: Monitor; checks: CheckResult[]; range: RangeKey; now: number }) {
  const { m } = useI18n()
  const status = monitorStatus(monitor, checks)
  const scoped = inRange(checks, range, now)
  const stats = latencyStats(scoped)
  const last = checks.length ? Math.max(...checks.map((c) => Date.parse(c.at))) : null
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-line bg-surface p-4" data-testid="monitor" data-status={status}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold">
            <Link to={`/m/${monitor.id}`} className="hover:text-accent hover:underline">{monitor.name}</Link>
          </h3>
          <p className="truncate font-mono text-xs text-muted" title={monitor.url}>{monitor.method} {shortUrl(monitor.url)}</p>
        </div>
        <StatusPill status={status} />
      </div>
      <StatusStrip checks={checks} />
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted">{m.monitor.uptime}</dt>
          <dd className="tabular text-sm font-semibold">{formatPercent(uptimePercent(scoped))}</dd>
        </div>
        <div>
          <dt className="text-muted">{m.monitor.p95}</dt>
          <dd className="tabular text-sm font-semibold">{formatMs(stats.p95)}</dd>
        </div>
        <div>
          <dt className="text-muted">{m.monitor.lastCheck}</dt>
          <dd className="text-sm font-semibold">{last === null ? m.monitor.noChecks : timeAgo(last, now, m.locale)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted">{m.monitor.every(monitor.intervalMinutes)} · {m.monitor.expects(monitor.expectedStatus)}</p>
    </li>
  )
}
