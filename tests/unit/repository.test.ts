import { beforeEach, describe, expect, it } from 'vitest'
import { fromCheckRow, fromMonitorRow, LimitError, LocalRepository, TooSoonError, type MonitorInput, type Request } from '../../src/lib/repository.ts'

const input: MonitorInput = { name: 'My API', url: 'https://api.example.com/health', method: 'GET', expectedStatus: 200, timeoutMs: 2000, intervalMinutes: 5 }

let clock: number
let status: number
let calls: string[]
let failWith: Error | null
const request: Request = async (url) => {
  calls.push(url)
  if (failWith) throw failWith
  return { status }
}
const repo = () => new LocalRepository(localStorage, request, () => clock)

beforeEach(() => {
  clock = Date.parse('2026-12-20T12:00:00Z')
  status = 200
  calls = []
  failWith = null
})

describe('LocalRepository', () => {
  it('starts with the demo monitors and no history', async () => {
    const r = repo()
    expect((await r.monitors()).map((m) => m.name)).toEqual(['GitHub API', 'GitHub Status', 'JSONPlaceholder', 'Failing on purpose (demo)'])
    expect(await r.checks()).toEqual([])
    expect(calls).toEqual([])
  })

  it('runs every monitor that is due, once, and records real results', async () => {
    const r = repo()
    await r.start()
    await r.runDue()
    expect(calls).toHaveLength(4)
    const checks = await r.checks()
    expect(checks).toHaveLength(4)
    expect(checks.every((c) => c.ok && c.status === 200 && c.latencyMs !== null)).toBe(true)
    calls = []
    await r.runDue()
    expect(calls).toEqual([]) // not due again yet
    clock += 5 * 60_000
    await r.runDue()
    expect(calls).toHaveLength(4)
  })

  it('records an unexpected status as a failed check', async () => {
    const r = repo()
    await r.saveMonitor(input)
    status = 503
    await r.runDue()
    expect((await r.checks()).every((c) => !c.ok && c.status === 503 && c.error === 'unexpected_status')).toBe(true)
  })

  it('records a network failure without latency', async () => {
    const r = repo()
    failWith = new TypeError('Failed to fetch')
    await r.runDue()
    const [first] = await r.checks()
    expect(first).toMatchObject({ ok: false, status: null, latencyMs: null, error: 'network' })
  })

  it('does not run paused monitors, and resumes them', async () => {
    const r = repo()
    for (const m of await r.monitors()) await r.setPaused(m.id, true)
    await r.runDue()
    expect(calls).toEqual([])
    const [first] = await r.monitors()
    await r.setPaused(first.id, false)
    await r.runDue()
    expect(calls).toEqual([first.url])
  })

  it('limits manual checks to one every 30 seconds per monitor', async () => {
    const r = repo()
    const [first] = await r.monitors()
    await r.checkNow(first.id)
    clock += 10_000
    await expect(r.checkNow(first.id)).rejects.toMatchObject({ retryAfterSeconds: 20 })
    await expect(r.checkNow(first.id)).rejects.toBeInstanceOf(TooSoonError)
    clock += 20_000
    await r.checkNow(first.id)
    expect((await r.checks()).filter((c) => c.monitorId === first.id)).toHaveLength(2)
  })

  it('validates monitors and enforces the limit of 8', async () => {
    const r = repo()
    await expect(r.saveMonitor({ ...input, url: 'http://127.0.0.1' })).rejects.toThrow('invalid')
    for (let i = 0; i < 4; i++) await r.saveMonitor({ ...input, name: `Extra ${i}` })
    await expect(r.saveMonitor(input)).rejects.toBeInstanceOf(LimitError)
    expect(await r.monitors()).toHaveLength(8)
  })

  it('edits a monitor and deletes it together with its history', async () => {
    const r = repo()
    const [first] = await r.monitors()
    await r.saveMonitor({ ...input, name: 'Renamed', url: 'https://example.org/a' }, first.id)
    expect((await r.monitors())[0]).toMatchObject({ id: first.id, name: 'Renamed', url: 'https://example.org/a' })
    await r.checkNow(first.id)
    await r.deleteMonitor(first.id)
    expect((await r.monitors()).some((m) => m.id === first.id)).toBe(false)
    expect((await r.checks()).some((c) => c.monitorId === first.id)).toBe(false)
  })

  it('drops history older than 7 days', async () => {
    const r = repo()
    const [first] = await r.monitors()
    await r.checkNow(first.id)
    clock += 8 * 86_400_000
    expect(await r.checks()).toEqual([])
  })

  it('resets to the demo monitors with an empty history', async () => {
    const r = repo()
    await r.saveMonitor(input)
    await r.runDue()
    await r.resetDemo()
    expect(await r.monitors()).toHaveLength(4)
    expect(await r.checks()).toEqual([])
  })
})

describe('row mapping', () => {
  it('maps database rows to the app types', () => {
    expect(fromMonitorRow({ id: 'a', name: 'n', url: 'https://x.io', method: 'HEAD', expected_status: 204, timeout_ms: 3000, interval_minutes: 15, paused: true, created_at: 't' })).toEqual({
      id: 'a', name: 'n', url: 'https://x.io', method: 'HEAD', expectedStatus: 204, timeoutMs: 3000, intervalMinutes: 15, paused: true, createdAt: 't',
    })
    expect(fromCheckRow({ id: 7, monitor_id: 'a', at: 't', ok: false, status: 503, latency_ms: 90, error: 'unexpected_status' })).toEqual({
      id: '7', monitorId: 'a', at: 't', ok: false, status: 503, latencyMs: 90, error: 'unexpected_status',
    })
  })
})
