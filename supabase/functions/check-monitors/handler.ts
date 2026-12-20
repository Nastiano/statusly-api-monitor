// Request handling for the check-monitors Edge Function, free of Deno and Supabase imports so it can be tested.
import { isDue, runCheck, type CheckOutcome, type Deps } from '../_shared/checker.ts'
import { MIN_CHECK_GAP_MS, RETENTION_DAYS, type Method } from '../_shared/rules.ts'

export interface MonitorRow {
  id: string
  owner_id: string
  url: string
  method: Method
  expected_status: number
  timeout_ms: number
  interval_minutes: number
  paused: boolean
}

export interface Candidate {
  monitor: MonitorRow
  /** ISO time of the newest check, or null if the monitor has none. */
  lastCheckAt: string | null
}

export interface CheckRow {
  monitor_id: string
  owner_id: string
  at: string
  ok: boolean
  status: number | null
  latency_ms: number | null
  error: CheckOutcome['error']
}

export interface Store {
  activeMonitors(limit: number): Promise<Candidate[]>
  monitorOfUser(userId: string, monitorId: string): Promise<Candidate | null>
  insertChecks(rows: CheckRow[]): Promise<void>
  pruneBefore(iso: string): Promise<void>
  userIdFromToken(token: string): Promise<string | null>
}

export interface Context {
  store: Store
  deps: Deps
  cronSecret: string
  allowedOrigins: string[]
}

export const MAX_PER_RUN = 100
const CONCURRENCY = 8
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

/** Compares two strings in time that does not depend on where they differ. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++
        results[index] = await work(items[index])
      }
    }),
  )
  return results
}

async function checkRow(monitor: MonitorRow, ctx: Context): Promise<CheckRow> {
  const outcome = await runCheck(
    { url: monitor.url, method: monitor.method, expectedStatus: monitor.expected_status, timeoutMs: monitor.timeout_ms },
    ctx.deps,
  )
  return {
    monitor_id: monitor.id,
    owner_id: monitor.owner_id,
    at: new Date(ctx.deps.now()).toISOString(),
    ok: outcome.ok,
    status: outcome.status,
    latency_ms: outcome.latencyMs,
    error: outcome.error,
  }
}

export async function handle(req: Request, ctx: Context): Promise<Response> {
  const cors = corsHeaders(req.headers.get('origin'), ctx.allowedOrigins)
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, ...extra, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const secret = req.headers.get('x-cron-secret')
  if (secret !== null) {
    // Scheduled run: check every monitor that is due.
    if (ctx.cronSecret.length < 16 || !safeEqual(secret, ctx.cronSecret)) return json({ error: 'unauthorized' }, 401)
    const now = ctx.deps.now()
    const due = (await ctx.store.activeMonitors(500))
      .filter((c) => isDue(c.monitor.paused ? { paused: true, intervalMinutes: 0 } : { paused: false, intervalMinutes: c.monitor.interval_minutes }, c.lastCheckAt ? Date.parse(c.lastCheckAt) : null, now))
      .slice(0, MAX_PER_RUN)
    const rows = await pool(due, CONCURRENCY, (c) => checkRow(c.monitor, ctx))
    if (rows.length) await ctx.store.insertChecks(rows)
    await ctx.store.pruneBefore(new Date(now - RETENTION_DAYS * 86_400_000).toISOString())
    return json({ checked: rows.length, failed: rows.filter((r) => !r.ok).length })
  }

  // "Check now" from the web app: the visitor's own monitor, at most once every 30 seconds.
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  const userId = token ? await ctx.store.userIdFromToken(token) : null
  if (!userId) return json({ error: 'unauthorized' }, 401)
  let monitorId: unknown
  try {
    monitorId = ((await req.json()) as { monitorId?: unknown }).monitorId
  } catch {
    return json({ error: 'invalid_body' }, 400)
  }
  if (typeof monitorId !== 'string' || !UUID.test(monitorId)) return json({ error: 'invalid_body' }, 400)
  const found = await ctx.store.monitorOfUser(userId, monitorId)
  if (!found) return json({ error: 'not_found' }, 404)
  const sinceLast = found.lastCheckAt ? ctx.deps.now() - Date.parse(found.lastCheckAt) : Infinity
  if (sinceLast < MIN_CHECK_GAP_MS) {
    const wait = Math.ceil((MIN_CHECK_GAP_MS - sinceLast) / 1000)
    return json({ error: 'too_soon', retryAfterSeconds: wait }, 429, { 'Retry-After': String(wait) })
  }
  const row = await checkRow(found.monitor, ctx)
  await ctx.store.insertChecks([row])
  return json({ ok: row.ok, status: row.status, latencyMs: row.latency_ms, error: row.error })
}
