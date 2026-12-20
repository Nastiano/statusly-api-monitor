import { describe, expect, it } from 'vitest'
import { bucketChecks, deriveIncidents, formatDuration, inRange, latencyStats, monitorStatus, percentile, uptimePercent } from '../../src/lib/stats.ts'
import type { CheckResult } from '../../src/lib/types.ts'

const NOW = Date.parse('2026-12-20T12:00:00Z')
let seq = 0
function check(minutesAgo: number, ok: boolean, latencyMs: number | null = ok ? 100 : null): CheckResult {
  return { id: String(++seq), monitorId: 'm1', at: new Date(NOW - minutesAgo * 60_000).toISOString(), ok, status: ok ? 200 : 503, latencyMs, error: ok ? null : 'unexpected_status' }
}

describe('uptimePercent', () => {
  it('is null without checks', () => expect(uptimePercent([])).toBeNull())
  it('rounds to two decimals', () => {
    expect(uptimePercent([check(3, true), check(2, true), check(1, false)])).toBe(66.67)
    expect(uptimePercent([check(1, true)])).toBe(100)
    expect(uptimePercent([check(1, false)])).toBe(0)
  })
})

describe('percentile and latencyStats', () => {
  it('uses nearest rank', () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
    expect(percentile(values, 50)).toBe(50)
    expect(percentile(values, 95)).toBe(100)
    expect(percentile([], 50)).toBeNull()
    expect(percentile([7], 95)).toBe(7)
  })
  it('ignores checks that have no latency', () => {
    const stats = latencyStats([check(4, true, 100), check(3, true, 300), check(2, false, null), check(1, true, 200)])
    expect(stats).toEqual({ p50: 200, p95: 300, avg: 200, max: 300, samples: 3 })
  })
  it('handles no samples', () => expect(latencyStats([check(1, false, null)])).toEqual({ p50: null, p95: null, avg: null, max: null, samples: 0 }))
})

describe('monitorStatus', () => {
  const live = { paused: false }
  it('is paused first, then pending without checks', () => {
    expect(monitorStatus({ paused: true }, [check(1, true)])).toBe('paused')
    expect(monitorStatus(live, [])).toBe('pending')
  })
  it('is up when the latest check passed, whatever came before', () => {
    expect(monitorStatus(live, [check(3, false), check(2, false), check(1, true)])).toBe('up')
  })
  it('is degraded after one failure and down after two in a row', () => {
    expect(monitorStatus(live, [check(2, true), check(1, false)])).toBe('degraded')
    expect(monitorStatus(live, [check(3, true), check(2, false), check(1, false)])).toBe('down')
  })
  it('does not depend on the order the checks arrive in', () => {
    expect(monitorStatus(live, [check(1, false), check(3, true), check(2, false)])).toBe('down')
  })
})

describe('deriveIncidents', () => {
  it('ignores a single failed check', () => {
    expect(deriveIncidents('m1', [check(3, true), check(2, false), check(1, true)])).toEqual([])
  })
  it('closes an incident at the first passing check', () => {
    const incidents = deriveIncidents('m1', [check(6, true), check(5, false), check(4, false), check(3, false), check(2, true), check(1, true)])
    expect(incidents).toEqual([
      { monitorId: 'm1', startedAt: new Date(NOW - 5 * 60_000).toISOString(), endedAt: new Date(NOW - 2 * 60_000).toISOString(), failedChecks: 3, lastError: 'unexpected_status' },
    ])
  })
  it('keeps an incident open while the monitor is still failing', () => {
    const [incident] = deriveIncidents('m1', [check(3, true), check(2, false), check(1, false)])
    expect(incident.endedAt).toBeNull()
    expect(incident.failedChecks).toBe(2)
  })
  it('lists several incidents newest first', () => {
    const incidents = deriveIncidents('m1', [check(10, false), check(9, false), check(8, true), check(4, false), check(3, false), check(2, true)])
    expect(incidents.map((i) => i.failedChecks)).toEqual([2, 2])
    expect(Date.parse(incidents[0].startedAt)).toBeGreaterThan(Date.parse(incidents[1].startedAt))
  })
})

describe('inRange and bucketChecks', () => {
  it('keeps only checks inside the range', () => {
    const checks = [check(30, true), check(90, true)]
    expect(inRange(checks, '1h', NOW)).toHaveLength(1)
    expect(inRange(checks, '24h', NOW)).toHaveLength(2)
  })
  it('averages latency per bucket and marks buckets with failures', () => {
    const points = bucketChecks([check(55, true, 100), check(54, true, 300), check(10, false, null)], '1h', NOW, 6)
    expect(points).toHaveLength(6)
    expect(points[0]).toMatchObject({ latency: 200, failed: null, checks: 2 })
    expect(points[5]).toMatchObject({ latency: null, failed: 0, checks: 1 })
    expect(points[2]).toMatchObject({ latency: null, failed: null, checks: 0 })
  })
  it('drops checks outside the window', () => {
    const points = bucketChecks([check(500, true)], '1h', NOW, 6)
    expect(points.every((p) => p.checks === 0)).toBe(true)
  })
})

describe('formatDuration', () => {
  it('reads naturally', () => {
    expect(formatDuration(20_000)).toBe('<1 min')
    expect(formatDuration(12 * 60_000)).toBe('12 min')
    expect(formatDuration(95 * 60_000)).toBe('1 h 35 min')
    expect(formatDuration(3 * 3_600_000)).toBe('3 h')
    expect(formatDuration(50 * 3_600_000)).toBe('2 d 2 h')
  })
})
