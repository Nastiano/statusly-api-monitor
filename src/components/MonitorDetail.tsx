import { ArrowLeft, Pencil, Pause, Play, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Statusly } from '../hooks/useStatusly.ts'
import { formatMs, formatPercent, shortUrl } from '../lib/format.ts'
import { checkErrorText, useI18n } from '../lib/i18n.ts'
import { TooSoonError } from '../lib/repository.ts'
import { deriveIncidents, inRange, latencyStats, monitorStatus, uptimePercent } from '../lib/stats.ts'
import type { RangeKey } from '../lib/types.ts'
import { IncidentList } from './IncidentList.tsx'
import { LatencyChart } from './LatencyChart.tsx'
import { buttonClass, dangerClass, Modal } from './Modal.tsx'
import { StatusPill } from './StatusPill.tsx'

const RANGES: RangeKey[] = ['1h', '24h', '7d']

export function MonitorDetail({ data, mode, range, onRange, now, onEdit }: { data: Statusly; mode: 'local' | 'supabase'; range: RangeKey; onRange: (r: RangeKey) => void; now: number; onEdit: (id: string) => void }) {
  const { m } = useI18n()
  const { id } = useParams()
  const [confirming, setConfirming] = useState(false)
  const monitor = data.monitors.find((x) => x.id === id)
  if (!monitor) {
    return (
      <div className="grid gap-4">
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold hover:text-accent"><ArrowLeft size={16} aria-hidden="true" />{m.detail.back}</Link>
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{m.detail.notFound}</p>
      </div>
    )
  }

  const all = data.checks.filter((c) => c.monitorId === monitor.id)
  const scoped = inRange(all, range, now)
  const stats = latencyStats(scoped)
  const status = monitorStatus(monitor, all)
  const incidents = deriveIncidents(monitor.id, all).map((i) => ({ ...i, monitorName: monitor.name }))
  const latest = [...scoped].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 15)
  const timeFormat = new Intl.DateTimeFormat(m.locale, { dateStyle: 'short', timeStyle: 'medium' })

  const checkError = data.checkNow.error
  const feedback = data.checkNow.isPending
    ? m.detail.checking
    : checkError instanceof TooSoonError
      ? m.detail.tooSoon(checkError.retryAfterSeconds)
      : checkError
        ? m.states.error
        : data.checkNow.isSuccess
          ? m.detail.checked
          : ''

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Link to="/" className="inline-flex w-fit items-center gap-2 text-sm font-semibold hover:text-accent"><ArrowLeft size={16} aria-hidden="true" />{m.detail.back}</Link>

      <header className="grid gap-3 rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-semibold">{monitor.name}</h2>
          <StatusPill status={status} />
        </div>
        <p className="break-all font-mono text-sm text-muted">{monitor.method} {shortUrl(monitor.url)} · {m.monitor.every(monitor.intervalMinutes)} · {m.monitor.expects(monitor.expectedStatus)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} onClick={() => data.checkNow.mutate(monitor.id)} disabled={data.checkNow.isPending}>
            <RefreshCw size={16} aria-hidden="true" className={data.checkNow.isPending ? 'animate-spin' : ''} />{m.detail.checkNow}
          </button>
          <button type="button" className={buttonClass} onClick={() => data.setPaused.mutate({ id: monitor.id, paused: !monitor.paused })}>
            {monitor.paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            {monitor.paused ? m.detail.resume : m.detail.pause}
          </button>
          <button type="button" className={buttonClass} onClick={() => onEdit(monitor.id)}><Pencil size={16} aria-hidden="true" />{m.detail.edit}</button>
          <button type="button" className={dangerClass} onClick={() => setConfirming(true)}><Trash2 size={16} aria-hidden="true" />{m.detail.delete}</button>
          <output className="text-sm text-muted" aria-live="polite">{feedback}</output>
        </div>
      </header>

      <fieldset className="m-0 inline-flex w-fit min-w-0 overflow-hidden rounded-lg border border-line p-0">
        <legend className="sr-only">{m.rangeLabel}</legend>
        {RANGES.map((key) => (
          <button key={key} type="button" aria-pressed={range === key} onClick={() => onRange(key)} className={`min-h-10 px-3.5 text-sm font-semibold ${range === key ? 'bg-accent text-accent-ink' : 'bg-raised hover:bg-surface'}`}>
            {m.rangeShort[key]}
          </button>
        ))}
      </fieldset>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          [m.detail.stats.uptime, formatPercent(uptimePercent(scoped))],
          [m.detail.stats.median, formatMs(stats.p50)],
          [m.detail.stats.p95, formatMs(stats.p95)],
          [m.detail.stats.average, formatMs(stats.avg)],
          [m.detail.stats.max, formatMs(stats.max)],
          [m.detail.stats.checks, String(scoped.length)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-surface p-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="tabular text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="chart-title" className="grid gap-2 rounded-xl border border-line bg-surface p-4">
        <h3 id="chart-title" className="text-base font-semibold">{m.detail.chart}</h3>
        <LatencyChart checks={scoped} range={range} now={now} />
      </section>

      <section aria-labelledby="incidents-title" className="grid gap-3">
        <h3 id="incidents-title" className="text-base font-semibold">{m.incidents.title}</h3>
        <IncidentList incidents={incidents} now={now} showMonitor={false} />
      </section>

      <section aria-labelledby="checks-title" className="grid gap-3">
        <h3 id="checks-title" className="text-base font-semibold">{m.detail.checksTable}</h3>
        {latest.length === 0 ? (
          <p className="text-sm text-muted">{m.detail.noChecks}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-sm" data-testid="checks">
              <thead className="text-xs text-muted">
                <tr><th className="p-3 font-semibold">{m.detail.time}</th><th className="p-3 font-semibold">{m.detail.result}</th><th className="p-3 text-right font-semibold">{m.detail.latency}</th></tr>
              </thead>
              <tbody>
                {latest.map((check) => (
                  <tr key={check.id} className="border-t border-line">
                    <td className="tabular p-3 whitespace-nowrap">{timeFormat.format(Date.parse(check.at))}</td>
                    <td className={`p-3 ${check.ok ? 'text-up' : 'text-down'}`}>
                      {check.ok ? `${m.result.ok} · ${check.status}` : checkErrorText(m, check.error ?? 'network', check.status, monitor.expectedStatus, mode)}
                    </td>
                    <td className="tabular p-3 text-right">{formatMs(check.latencyMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={confirming} title={m.form.confirmDelete(monitor.name)} onClose={() => setConfirming(false)}>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass} onClick={() => setConfirming(false)}>{m.form.cancel}</button>
          <button type="button" className={dangerClass} onClick={() => { data.remove.mutate(monitor.id); setConfirming(false) }}>{m.form.confirm}</button>
        </div>
      </Modal>
    </div>
  )
}
