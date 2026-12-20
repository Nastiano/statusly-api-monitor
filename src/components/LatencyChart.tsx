import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { bucketChecks, latencyStats } from '../lib/stats.ts'
import { useI18n } from '../lib/i18n.ts'
import type { CheckResult, RangeKey } from '../lib/types.ts'

export function LatencyChart({ checks, range, now }: { checks: CheckResult[]; range: RangeKey; now: number }) {
  const { m, lang } = useI18n()
  const points = bucketChecks(checks, range, now)
  const stats = latencyStats(checks)
  const failedBuckets = points.filter((p) => p.failed !== null).length
  const ms = (value: number | null) => (value === null ? m.summary.noData : `${value} ms`)
  const timeFormat = new Intl.DateTimeFormat(m.locale, range === '7d' ? { weekday: 'short', day: 'numeric' } : { hour: '2-digit', minute: '2-digit' })
  const fullFormat = new Intl.DateTimeFormat(m.locale, { dateStyle: 'medium', timeStyle: 'short' })
  const hasData = points.some((p) => p.checks > 0)

  return (
    <figure className="m-0" data-lang={lang}>
      <p className="sr-only">{m.detail.chartLabel(m.ranges[range], ms(stats.p50), ms(stats.p95), failedBuckets)}</p>
      <div aria-hidden="true" className="h-[260px] w-full" data-testid="latency-chart">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 14, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="latency-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t: number) => timeFormat.format(t)} stroke="var(--muted)" tick={{ fontSize: 11 }} minTickGap={36} />
              <YAxis stroke="var(--muted)" tick={{ fontSize: 11 }} width={36} allowDecimals={false} domain={[0, 'auto']} />
              <Tooltip
                contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)', fontSize: 12 }}
                labelFormatter={(t) => fullFormat.format(Number(t))}
                formatter={(value, name) => (name === 'failed' ? [m.detail.failedMark, ''] : [`${value} ms`, m.detail.chart])}
              />
              <Area type="monotone" dataKey="latency" stroke="var(--accent)" strokeWidth={2} fill="url(#latency-fill)" connectNulls={false} isAnimationActive={false} dot={false} />
              <Line type="monotone" dataKey="failed" stroke="none" isAnimationActive={false} dot={{ r: 5, fill: 'var(--down)', stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} legendType="none" />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <p className="grid h-full place-items-center text-sm text-muted">{m.detail.noChecks}</p>
        )}
      </div>
      <figcaption className="mt-2 flex items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-accent" aria-hidden="true" />{m.detail.chart} (ms)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-down" aria-hidden="true" />{m.detail.failedMark}</span>
      </figcaption>
    </figure>
  )
}
