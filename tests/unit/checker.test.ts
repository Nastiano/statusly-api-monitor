import { describe, expect, it } from 'vitest'
import { isDue, performCheck, runCheck, type Deps, type Target } from '../../supabase/functions/_shared/checker.ts'

const target: Target = { url: 'https://api.example.com/health', method: 'GET', expectedStatus: 200, timeoutMs: 1000 }

function deps(overrides: Partial<Deps> = {}): Deps & { calls: string[] } {
  let clock = 1000
  const calls: string[] = []
  return {
    calls,
    resolveHost: async () => ['93.184.216.34'],
    request: async (url) => {
      calls.push(url)
      clock += 120
      return { status: 200 }
    },
    now: () => clock,
    ...overrides,
  }
}

describe('performCheck', () => {
  it('is up when the expected status comes back, with the measured latency', async () => {
    expect(await performCheck(target, deps())).toEqual({ ok: true, status: 200, latencyMs: 120, error: null })
  })
  it('fails with unexpected_status but keeps the status and latency', async () => {
    const result = await performCheck(target, deps({ request: async () => ({ status: 503 }) }))
    expect(result).toMatchObject({ ok: false, status: 503, error: 'unexpected_status' })
    expect(result.latencyMs).not.toBeNull()
  })
  it('honours a custom expected status', async () => {
    const result = await performCheck({ ...target, expectedStatus: 204 }, deps({ request: async () => ({ status: 204 }) }))
    expect(result.ok).toBe(true)
  })
  it('reports a network failure without latency', async () => {
    const result = await performCheck(target, deps({ request: async () => { throw new TypeError('fetch failed') } }))
    expect(result).toEqual({ ok: false, status: null, latencyMs: null, error: 'network' })
  })
  it('aborts a slow request at the timeout and reports timeout', async () => {
    const slow: Deps['request'] = (_url, init) =>
      new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    const result = await performCheck({ ...target, timeoutMs: 30 }, deps({ request: slow }))
    expect(result).toEqual({ ok: false, status: null, latencyMs: null, error: 'timeout' })
  })
})

describe('runCheck (server side)', () => {
  it('checks a target that resolves to public addresses', async () => {
    const d = deps()
    expect((await runCheck(target, d)).ok).toBe(true)
    expect(d.calls).toEqual([target.url])
  })
  it('never sends a request when any resolved address is private', async () => {
    for (const addresses of [['10.0.0.8'], ['93.184.216.34', '169.254.169.254'], ['::1'], ['::ffff:127.0.0.1']]) {
      const d = deps({ resolveHost: async () => addresses })
      expect(await runCheck(target, d)).toEqual({ ok: false, status: null, latencyMs: null, error: 'blocked' })
      expect(d.calls).toEqual([])
    }
  })
  it('blocks URLs that break the rules before resolving anything', async () => {
    const d = deps({ resolveHost: async () => { throw new Error('must not resolve') } })
    for (const url of ['http://api.example.com', 'https://127.0.0.1/', 'https://localhost/']) {
      expect((await runCheck({ ...target, url }, d)).error).toBe('blocked')
    }
    expect(d.calls).toEqual([])
  })
  it('reports dns when the name does not resolve', async () => {
    expect((await runCheck(target, deps({ resolveHost: async () => { throw new Error('NXDOMAIN') } }))).error).toBe('dns')
    expect((await runCheck(target, deps({ resolveHost: async () => [] }))).error).toBe('dns')
  })
})

describe('isDue', () => {
  const monitor = { paused: false, intervalMinutes: 5 }
  const now = 10_000_000
  it('is due when never checked', () => expect(isDue(monitor, null, now)).toBe(true))
  it('waits for the interval, with slack for scheduler jitter', () => {
    expect(isDue(monitor, now - 60_000, now)).toBe(false)
    expect(isDue(monitor, now - 290_000, now)).toBe(true)
    expect(isDue(monitor, now - 300_000, now)).toBe(true)
  })
  it('respects longer intervals', () => expect(isDue({ ...monitor, intervalMinutes: 60 }, now - 600_000, now)).toBe(false))
  it('never runs a paused monitor', () => expect(isDue({ ...monitor, paused: true }, null, now)).toBe(false))
})
