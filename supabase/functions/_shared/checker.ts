// One availability check. Network access is injected, so the same code runs in the Edge Function,
// in the browser (local mode) and in tests.
import { isPublicAddress, urlProblem, type Method } from './rules.ts'

export type CheckError = 'blocked' | 'dns' | 'timeout' | 'network' | 'unexpected_status'

export interface Target {
  url: string
  method: Method
  expectedStatus: number
  timeoutMs: number
}

export interface CheckOutcome {
  ok: boolean
  status: number | null
  latencyMs: number | null
  error: CheckError | null
}

export interface Deps {
  /** Resolves a host name to its IP addresses (Edge Function only). */
  resolveHost?: (host: string) => Promise<string[]>
  request: (url: string, init: { method: Method; signal: AbortSignal }) => Promise<{ status: number }>
  now: () => number
}

/** Sends the request and judges the answer: right status in time means up. */
export async function performCheck(target: Target, deps: Pick<Deps, 'request' | 'now'>): Promise<CheckOutcome> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), target.timeoutMs)
  const started = deps.now()
  try {
    const response = await deps.request(target.url, { method: target.method, signal: controller.signal })
    const latencyMs = Math.max(0, Math.round(deps.now() - started))
    const ok = response.status === target.expectedStatus
    return { ok, status: response.status, latencyMs, error: ok ? null : 'unexpected_status' }
  } catch {
    return { ok: false, status: null, latencyMs: null, error: controller.signal.aborted ? 'timeout' : 'network' }
  } finally {
    clearTimeout(timer)
  }
}

/** Server-side check: refuses non-public targets before sending anything. */
export async function runCheck(target: Target, deps: Deps): Promise<CheckOutcome> {
  const blocked: CheckOutcome = { ok: false, status: null, latencyMs: null, error: 'blocked' }
  if (urlProblem(target.url)) return blocked
  if (deps.resolveHost) {
    let addresses: string[]
    try {
      addresses = await deps.resolveHost(new URL(target.url).hostname)
    } catch {
      return { ok: false, status: null, latencyMs: null, error: 'dns' }
    }
    if (addresses.length === 0) return { ok: false, status: null, latencyMs: null, error: 'dns' }
    if (!addresses.every(isPublicAddress)) return blocked
  }
  return performCheck(target, deps)
}

/** A monitor is due when its interval has passed since the last check (20 s of slack for scheduler jitter). */
export function isDue(monitor: { paused: boolean; intervalMinutes: number }, lastCheckMs: number | null, nowMs: number): boolean {
  if (monitor.paused) return false
  return lastCheckMs === null || nowMs - lastCheckMs >= monitor.intervalMinutes * 60_000 - 20_000
}
