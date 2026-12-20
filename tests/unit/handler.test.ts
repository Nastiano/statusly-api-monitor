import { describe, expect, it } from 'vitest'
import { handle, safeEqual, type Candidate, type CheckRow, type Context, type MonitorRow, type Store } from '../../supabase/functions/check-monitors/handler.ts'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const SECRET = 'a-long-random-secret-for-tests-1234'
const ALICE = '11111111-1111-1111-1111-111111111111'
const M1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

const monitor = (over: Partial<MonitorRow> = {}): MonitorRow => ({
  id: M1, owner_id: ALICE, url: 'https://api.example.com/health', method: 'GET', expected_status: 200, timeout_ms: 2000, interval_minutes: 5, paused: false, ...over,
})

function setup(candidates: Candidate[], over: Partial<Context['deps']> = {}) {
  const inserted: CheckRow[] = []
  const pruned: string[] = []
  const requested: string[] = []
  const store: Store = {
    activeMonitors: async () => candidates.filter((c) => !c.monitor.paused),
    monitorOfUser: async (userId, id) => candidates.find((c) => c.monitor.owner_id === userId && c.monitor.id === id) ?? null,
    insertChecks: async (rows) => { inserted.push(...rows) },
    pruneBefore: async (iso) => { pruned.push(iso) },
    userIdFromToken: async (token) => (token === 'alice-token' ? ALICE : null),
  }
  const ctx: Context = {
    store,
    cronSecret: SECRET,
    allowedOrigins: ['https://nastiano.github.io'],
    deps: {
      now: () => NOW,
      resolveHost: async () => ['93.184.216.34'],
      request: async (url) => { requested.push(url); return { status: 200 } },
      ...over,
    },
  }
  return { ctx, inserted, pruned, requested }
}

const post = (headers: Record<string, string>, body: unknown = {}) =>
  new Request('https://x.test/functions/v1/check-monitors', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

describe('safeEqual', () => {
  it('compares whole strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abd')).toBe(false)
    expect(safeEqual('abc', 'abcd')).toBe(false)
  })
})

describe('scheduled run', () => {
  it('rejects a wrong or missing secret and a weak configured secret', async () => {
    const { ctx, requested } = setup([{ monitor: monitor(), lastCheckAt: null }])
    expect((await handle(post({ 'x-cron-secret': 'nope' }), ctx)).status).toBe(401)
    expect((await handle(post({ 'x-cron-secret': '' }), ctx)).status).toBe(401)
    expect((await handle(post({ 'x-cron-secret': 'short' }), { ...ctx, cronSecret: 'short' })).status).toBe(401)
    expect(requested).toEqual([])
  })
  it('checks only the monitors that are due and records the results', async () => {
    const due = { monitor: monitor({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' }), lastCheckAt: new Date(NOW - 6 * 60_000).toISOString() }
    const fresh = { monitor: monitor({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' }), lastCheckAt: new Date(NOW - 60_000).toISOString() }
    const never = { monitor: monitor({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003' }), lastCheckAt: null }
    const paused = { monitor: monitor({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000004', paused: true }), lastCheckAt: null }
    const { ctx, inserted, pruned } = setup([due, fresh, never, paused])
    const response = await handle(post({ 'x-cron-secret': SECRET }), ctx)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ checked: 2, failed: 0 })
    expect(inserted.map((r) => r.monitor_id).sort()).toEqual([due.monitor.id, never.monitor.id])
    expect(inserted[0]).toMatchObject({ owner_id: ALICE, ok: true, status: 200, error: null })
    expect(pruned).toEqual([new Date(NOW - 7 * 86_400_000).toISOString()])
  })
  it('records failures, including blocked targets, without sending a request to them', async () => {
    const internal = { monitor: monitor({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000005' }), lastCheckAt: null }
    const { ctx, inserted, requested } = setup([internal], { resolveHost: async () => ['169.254.169.254'] })
    const response = await handle(post({ 'x-cron-secret': SECRET }), ctx)
    expect(await response.json()).toEqual({ checked: 1, failed: 1 })
    expect(inserted[0]).toMatchObject({ ok: false, error: 'blocked', status: null, latency_ms: null })
    expect(requested).toEqual([])
  })
})

describe('check now', () => {
  const candidates = (lastCheckAt: string | null): Candidate[] => [{ monitor: monitor(), lastCheckAt }]
  it('needs a valid session', async () => {
    const { ctx } = setup(candidates(null))
    expect((await handle(post({}, { monitorId: M1 }), ctx)).status).toBe(401)
    expect((await handle(post({ authorization: 'Bearer wrong' }, { monitorId: M1 }), ctx)).status).toBe(401)
  })
  it('validates the body', async () => {
    const { ctx } = setup(candidates(null))
    const auth = { authorization: 'Bearer alice-token' }
    expect((await handle(post(auth, { monitorId: 'x' }), ctx)).status).toBe(400)
    expect((await handle(post(auth, {}), ctx)).status).toBe(400)
    expect((await handle(new Request('https://x.test', { method: 'POST', headers: auth, body: 'not json' }), ctx)).status).toBe(400)
  })
  it("never checks someone else's monitor", async () => {
    const { ctx, requested } = setup([{ monitor: monitor({ owner_id: '22222222-2222-2222-2222-222222222222' }), lastCheckAt: null }])
    expect((await handle(post({ authorization: 'Bearer alice-token' }, { monitorId: M1 }), ctx)).status).toBe(404)
    expect(requested).toEqual([])
  })
  it('runs the check and returns the result', async () => {
    const { ctx, inserted } = setup(candidates(new Date(NOW - 120_000).toISOString()))
    const response = await handle(post({ authorization: 'Bearer alice-token' }, { monitorId: M1 }), ctx)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, status: 200, latencyMs: 0, error: null })
    expect(inserted).toHaveLength(1)
  })
  it('allows one check every 30 seconds per monitor', async () => {
    const { ctx, inserted } = setup(candidates(new Date(NOW - 10_000).toISOString()))
    const response = await handle(post({ authorization: 'Bearer alice-token' }, { monitorId: M1 }), ctx)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('20')
    expect(inserted).toEqual([])
  })
})

describe('transport', () => {
  it('answers preflight only for allowed origins and refuses other methods', async () => {
    const { ctx } = setup([])
    const ok = await handle(new Request('https://x.test', { method: 'OPTIONS', headers: { origin: 'https://nastiano.github.io' } }), ctx)
    expect(ok.status).toBe(204)
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://nastiano.github.io')
    const other = await handle(new Request('https://x.test', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }), ctx)
    expect(other.headers.get('access-control-allow-origin')).toBeNull()
    expect((await handle(new Request('https://x.test', { method: 'GET' }), ctx)).status).toBe(405)
  })
})
