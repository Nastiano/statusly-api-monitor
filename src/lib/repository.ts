import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isDue, performCheck, type CheckOutcome } from '../../supabase/functions/_shared/checker.ts'
import { MAX_MONITORS, MIN_CHECK_GAP_MS, RETENTION_DAYS, validateMonitor, type MonitorInput } from '../../supabase/functions/_shared/rules.ts'
import { DEMO_MONITORS } from './seed.ts'
import type { CheckResult, Method, Monitor } from './types.ts'

export type { MonitorInput }

export interface Repository {
  readonly mode: 'supabase' | 'local'
  start(): Promise<void>
  monitors(): Promise<Monitor[]>
  /** Every check of the last 7 days, oldest first. */
  checks(): Promise<CheckResult[]>
  saveMonitor(input: MonitorInput, id?: string): Promise<void>
  setPaused(id: string, paused: boolean): Promise<void>
  deleteMonitor(id: string): Promise<void>
  /** Runs one check now. Rejects with TooSoonError when the monitor was checked less than 30 seconds ago. */
  checkNow(id: string): Promise<void>
  /** Local mode: runs the checks that are due. Live mode: nothing to do, a server schedules them. */
  runDue(): Promise<void>
  resetDemo(): Promise<void>
}

export class TooSoonError extends Error {
  readonly retryAfterSeconds: number
  constructor(retryAfterSeconds: number) {
    super('too_soon')
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export class LimitError extends Error {
  constructor() {
    super('limit')
  }
}

export type Request = (url: string, init: { method: Method; signal: AbortSignal }) => Promise<{ status: number }>

/** Browser request. Redirects are followed: here the request leaves the visitor's own browser, not a server. */
const browserRequest: Request = async (url, init) => {
  const response = await fetch(url, { method: init.method, signal: init.signal, mode: 'cors', cache: 'no-store', credentials: 'omit' })
  return { status: response.status }
}

const KEY = 'statusly.data.v1'
const MAX_CHECKS_PER_MONITOR = 2100 // 7 days at one check every 5 minutes, plus a few manual ones

interface Stored {
  monitors: Monitor[]
  checks: CheckResult[]
}

function normalise(input: MonitorInput): MonitorInput {
  return { ...input, name: input.name.trim(), url: input.url.trim() }
}

/** Local mode: data in this browser; checks are real requests made by this browser while the tab is open. */
export class LocalRepository implements Repository {
  readonly mode = 'local' as const
  private readonly storage: Storage
  private readonly request: Request
  private readonly now: () => number
  private readonly running = new Set<string>()

  constructor(storage: Storage = window.localStorage, request: Request = browserRequest, now: () => number = Date.now) {
    this.storage = storage
    this.request = request
    this.now = now
  }

  private read(): Stored {
    try {
      const raw = this.storage.getItem(KEY)
      if (raw) return JSON.parse(raw) as Stored
    } catch {
      // Corrupt storage: start again from the demo monitors.
    }
    return this.seed()
  }

  private write(data: Stored) {
    this.storage.setItem(KEY, JSON.stringify(data))
  }

  private seed(): Stored {
    const createdAt = new Date(this.now()).toISOString()
    const data: Stored = {
      monitors: DEMO_MONITORS.map((m) => ({ id: crypto.randomUUID(), ...m, paused: false, createdAt })),
      checks: [],
    }
    this.write(data)
    return data
  }

  async start() {
    this.read()
  }
  async monitors() {
    return this.read().monitors
  }
  async checks() {
    const from = this.now() - RETENTION_DAYS * 86_400_000
    return this.read().checks.filter((c) => Date.parse(c.at) >= from)
  }

  async saveMonitor(input: MonitorInput, id?: string) {
    const clean = normalise(input)
    if (Object.keys(validateMonitor(clean)).length) throw new Error('invalid')
    const data = this.read()
    if (id) {
      const monitor = data.monitors.find((m) => m.id === id)
      if (!monitor) throw new Error('not_found')
      Object.assign(monitor, clean)
    } else {
      if (data.monitors.length >= MAX_MONITORS) throw new LimitError()
      data.monitors.push({ id: crypto.randomUUID(), ...clean, paused: false, createdAt: new Date(this.now()).toISOString() })
    }
    this.write(data)
  }

  async setPaused(id: string, paused: boolean) {
    const data = this.read()
    const monitor = data.monitors.find((m) => m.id === id)
    if (monitor) monitor.paused = paused
    this.write(data)
  }

  async deleteMonitor(id: string) {
    const data = this.read()
    data.monitors = data.monitors.filter((m) => m.id !== id)
    data.checks = data.checks.filter((c) => c.monitorId !== id)
    this.write(data)
  }

  private async measure(monitor: Monitor): Promise<void> {
    if (this.running.has(monitor.id)) return
    this.running.add(monitor.id)
    try {
      const outcome: CheckOutcome = await performCheck(
        { url: monitor.url, method: monitor.method, expectedStatus: monitor.expectedStatus, timeoutMs: monitor.timeoutMs },
        { request: this.request, now: () => performance.now() },
      )
      // Re-read: the monitor may have been deleted or edited while the request was in flight.
      const data = this.read()
      if (!data.monitors.some((m) => m.id === monitor.id)) return
      data.checks.push({ id: crypto.randomUUID(), monitorId: monitor.id, at: new Date(this.now()).toISOString(), ok: outcome.ok, status: outcome.status, latencyMs: outcome.latencyMs, error: outcome.error })
      const from = this.now() - RETENTION_DAYS * 86_400_000
      const mine = data.checks.filter((c) => c.monitorId === monitor.id)
      const drop = new Set(mine.slice(0, Math.max(0, mine.length - MAX_CHECKS_PER_MONITOR)).map((c) => c.id))
      data.checks = data.checks.filter((c) => Date.parse(c.at) >= from && !drop.has(c.id))
      this.write(data)
    } finally {
      this.running.delete(monitor.id)
    }
  }

  private lastCheck(data: Stored, monitorId: string): number | null {
    let last: number | null = null
    for (const c of data.checks) if (c.monitorId === monitorId) last = Math.max(last ?? 0, Date.parse(c.at))
    return last
  }

  async checkNow(id: string) {
    const data = this.read()
    const monitor = data.monitors.find((m) => m.id === id)
    if (!monitor) throw new Error('not_found')
    const last = this.lastCheck(data, id)
    if (last !== null && this.now() - last < MIN_CHECK_GAP_MS) throw new TooSoonError(Math.ceil((MIN_CHECK_GAP_MS - (this.now() - last)) / 1000))
    await this.measure(monitor)
  }

  async runDue() {
    const data = this.read()
    const due = data.monitors.filter((m) => isDue(m, this.lastCheck(data, m.id), this.now()))
    await Promise.all(due.map((m) => this.measure(m)))
  }

  async resetDemo() {
    this.seed()
  }
}

// ---------- Live mode (Supabase) ----------

export interface MonitorRow {
  id: string
  name: string
  url: string
  method: Method
  expected_status: number
  timeout_ms: number
  interval_minutes: number
  paused: boolean
  created_at: string
}

export interface CheckRowData {
  id: number
  monitor_id: string
  at: string
  ok: boolean
  status: number | null
  latency_ms: number | null
  error: CheckResult['error']
}

export const fromMonitorRow = (r: MonitorRow): Monitor => ({
  id: r.id, name: r.name, url: r.url, method: r.method, expectedStatus: r.expected_status, timeoutMs: r.timeout_ms,
  intervalMinutes: r.interval_minutes, paused: r.paused, createdAt: r.created_at,
})

export const fromCheckRow = (r: CheckRowData): CheckResult => ({
  id: String(r.id), monitorId: r.monitor_id, at: r.at, ok: r.ok, status: r.status, latencyMs: r.latency_ms, error: r.error,
})

const toMonitorRow = (input: MonitorInput) => ({
  name: input.name.trim(), url: input.url.trim(), method: input.method, expected_status: input.expectedStatus,
  timeout_ms: input.timeoutMs, interval_minutes: input.intervalMinutes,
})

function check<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) {
    if (result.error.code === '54000') throw new LimitError()
    throw new Error(result.error.message)
  }
  return result.data
}

const PAGE = 1000

/** Live mode: Supabase, one anonymous workspace per visitor, isolated by Row Level Security. */
export class SupabaseRepository implements Repository {
  readonly mode = 'supabase' as const
  private readonly db: SupabaseClient
  constructor(db: SupabaseClient) {
    this.db = db
  }
  async start() {
    if ((await this.db.auth.getSession()).data.session) return
    check(await this.db.auth.signInAnonymously())
    check(await this.db.rpc('statusly_seed_demo'))
  }
  async monitors() {
    const rows = check(await this.db.from('statusly_monitors').select('id, name, url, method, expected_status, timeout_ms, interval_minutes, paused, created_at').order('created_at')) as MonitorRow[]
    return rows.map(fromMonitorRow)
  }
  async checks() {
    const since = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString()
    const all: CheckRowData[] = []
    // PostgREST returns at most 1000 rows per request: read page by page.
    for (let page = 0; page < 15; page++) {
      const rows = check(
        await this.db.from('statusly_checks').select('id, monitor_id, at, ok, status, latency_ms, error').gte('at', since).order('at').range(page * PAGE, page * PAGE + PAGE - 1),
      ) as CheckRowData[]
      all.push(...rows)
      if (rows.length < PAGE) break
    }
    return all.map(fromCheckRow)
  }
  async saveMonitor(input: MonitorInput, id?: string) {
    const row = toMonitorRow(input)
    check(id ? await this.db.from('statusly_monitors').update(row).eq('id', id) : await this.db.from('statusly_monitors').insert(row))
  }
  async setPaused(id: string, paused: boolean) {
    check(await this.db.from('statusly_monitors').update({ paused }).eq('id', id))
  }
  async deleteMonitor(id: string) {
    check(await this.db.from('statusly_monitors').delete().eq('id', id))
  }
  async checkNow(id: string) {
    const { error, response } = await this.db.functions.invoke('check-monitors', { body: { monitorId: id } })
    if (error) {
      const status = (response as Response | undefined)?.status
      if (status === 429) {
        const body = (await (response as Response).json().catch(() => ({}))) as { retryAfterSeconds?: number }
        throw new TooSoonError(body.retryAfterSeconds ?? 30)
      }
      throw new Error(error.message)
    }
  }
  async runDue() {
    // A server schedules the checks; the app only re-reads them.
  }
  async resetDemo() {
    check(await this.db.rpc('statusly_seed_demo'))
  }
}

export function createRepository(): Repository {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  return url && key
    ? new SupabaseRepository(createClient(url, key, { auth: { persistSession: true, storageKey: 'statusly.auth' } }))
    : new LocalRepository()
}
