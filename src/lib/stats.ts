import type { CheckResult, Incident, Monitor, MonitorStatus, RangeKey } from './types.ts'

export const RANGE_MS: Record<RangeKey, number> = { '1h': 3_600_000, '24h': 86_400_000, '7d': 604_800_000 }

/** Failed checks in a row before a monitor counts as down and an incident opens. */
export const DOWN_AFTER = 2

const byTime = (a: CheckResult, b: CheckResult) => Date.parse(a.at) - Date.parse(b.at)

export function inRange(checks: CheckResult[], range: RangeKey, nowMs: number): CheckResult[] {
  const from = nowMs - RANGE_MS[range]
  return checks.filter((c) => Date.parse(c.at) >= from)
}

/** Share of successful checks, 0-100 with two decimals. null when there are no checks. */
export function uptimePercent(checks: CheckResult[]): number | null {
  if (checks.length === 0) return null
  return Math.round((checks.filter((c) => c.ok).length / checks.length) * 10_000) / 100
}

/** Nearest-rank percentile of a list of numbers. null for an empty list. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.ceil((p / 100) * sorted.length)
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]
}

export interface LatencyStats {
  p50: number | null
  p95: number | null
  avg: number | null
  max: number | null
  samples: number
}

/** Latency of answered checks only; checks that timed out have no latency. */
export function latencyStats(checks: CheckResult[]): LatencyStats {
  const values = checks.flatMap((c) => (c.latencyMs === null ? [] : [c.latencyMs]))
  return {
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    avg: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null,
    max: values.length ? Math.max(...values) : null,
    samples: values.length,
  }
}

function trailingFailures(sorted: CheckResult[]): number {
  let count = 0
  for (let i = sorted.length - 1; i >= 0 && !sorted[i].ok; i--) count++
  return count
}

export function monitorStatus(monitor: Pick<Monitor, 'paused'>, checks: CheckResult[]): MonitorStatus {
  if (monitor.paused) return 'paused'
  if (checks.length === 0) return 'pending'
  const failures = trailingFailures([...checks].sort(byTime))
  if (failures === 0) return 'up'
  return failures >= DOWN_AFTER ? 'down' : 'degraded'
}

/** Incidents: runs of at least DOWN_AFTER failed checks. A run that is still going has no end. */
export function deriveIncidents(monitorId: string, checks: CheckResult[]): Incident[] {
  const sorted = [...checks].sort(byTime)
  const incidents: Incident[] = []
  let run: CheckResult[] = []
  const close = (end: string | null) => {
    if (run.length >= DOWN_AFTER) {
      incidents.push({ monitorId, startedAt: run[0].at, endedAt: end, failedChecks: run.length, lastError: run[run.length - 1].error })
    }
    run = []
  }
  for (const check of sorted) {
    if (check.ok) close(check.at)
    else run.push(check)
  }
  close(null)
  return incidents.reverse()
}

export interface ChartPoint {
  /** Start of the bucket, ms since epoch. */
  t: number
  /** Average latency of the answered checks in the bucket. */
  latency: number | null
  /** Marks a bucket with at least one failed check (value 0, drawn on the baseline). */
  failed: 0 | null
  checks: number
}

/** Groups checks into equal time buckets so a week of checks stays readable. */
export function bucketChecks(checks: CheckResult[], range: RangeKey, nowMs: number, buckets = 48): ChartPoint[] {
  const span = RANGE_MS[range]
  const size = span / buckets
  const start = nowMs - span
  const groups: CheckResult[][] = Array.from({ length: buckets }, () => [])
  for (const check of checks) {
    const index = Math.floor((Date.parse(check.at) - start) / size)
    if (index >= 0 && index < buckets) groups[index].push(check)
  }
  return groups.map((group, i) => {
    const answered = group.flatMap((c) => (c.latencyMs === null ? [] : [c.latencyMs]))
    return {
      t: Math.round(start + i * size),
      latency: answered.length ? Math.round(answered.reduce((a, b) => a + b, 0) / answered.length) : null,
      failed: group.some((c) => !c.ok) ? 0 : null,
      checks: group.length,
    }
  })
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 1) return '<1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours < 24) return rest ? `${hours} h ${rest} min` : `${hours} h`
  const days = Math.floor(hours / 24)
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`
}
