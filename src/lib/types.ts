import type { CheckError } from '../../supabase/functions/_shared/checker.ts'
import type { Method } from '../../supabase/functions/_shared/rules.ts'

export type { CheckError, Method }

export interface Monitor {
  id: string
  name: string
  url: string
  method: Method
  expectedStatus: number
  timeoutMs: number
  intervalMinutes: number
  paused: boolean
  createdAt: string
}

export interface CheckResult {
  id: string
  monitorId: string
  at: string
  ok: boolean
  status: number | null
  latencyMs: number | null
  error: CheckError | null
}

export interface Incident {
  monitorId: string
  startedAt: string
  /** null while the monitor is still failing. */
  endedAt: string | null
  failedChecks: number
  lastError: CheckError | null
}

export type MonitorStatus = 'up' | 'degraded' | 'down' | 'paused' | 'pending'

export type RangeKey = '1h' | '24h' | '7d'
