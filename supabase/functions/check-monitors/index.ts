// Supabase Edge Function entry point (Deno). Deploy with:
//   supabase functions deploy check-monitors --no-verify-jwt
// Secrets: CRON_SECRET (set with `supabase secrets set`), plus the SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY that Supabase injects automatically. None of them is stored in this repository.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { handle, type Candidate, type CheckRow, type MonitorRow, type Store } from './handler.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const COLUMNS = 'id, owner_id, url, method, expected_status, timeout_ms, interval_minutes, paused'

async function withLastCheck(monitors: MonitorRow[]): Promise<Candidate[]> {
  if (monitors.length === 0) return []
  const { data, error } = await db.from('statusly_last_check').select('monitor_id, at').in('monitor_id', monitors.map((m) => m.id))
  if (error) throw new Error(error.message)
  const last = new Map((data ?? []).map((row: { monitor_id: string; at: string }) => [row.monitor_id, row.at]))
  return monitors.map((monitor) => ({ monitor, lastCheckAt: last.get(monitor.id) ?? null }))
}

const store: Store = {
  async activeMonitors(limit) {
    const { data, error } = await db.from('statusly_monitors').select(COLUMNS).eq('paused', false).limit(limit)
    if (error) throw new Error(error.message)
    return withLastCheck((data ?? []) as MonitorRow[])
  },
  async monitorOfUser(userId, monitorId) {
    const { data, error } = await db.from('statusly_monitors').select(COLUMNS).eq('id', monitorId).eq('owner_id', userId).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? (await withLastCheck([data as MonitorRow]))[0] : null
  },
  async insertChecks(rows: CheckRow[]) {
    const { error } = await db.from('statusly_checks').insert(rows)
    if (error) throw new Error(error.message)
  },
  async pruneBefore(iso) {
    const { error } = await db.from('statusly_checks').delete().lt('at', iso)
    if (error) throw new Error(error.message)
  },
  async userIdFromToken(token) {
    const { data, error } = await db.auth.getUser(token)
    return error ? null : (data.user?.id ?? null)
  },
}

const context = {
  store,
  cronSecret: Deno.env.get('CRON_SECRET') ?? '',
  allowedOrigins: (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://nastiano.github.io,http://localhost:5173,http://127.0.0.1:4184').split(',').map((o) => o.trim()),
  deps: {
    now: () => Date.now(),
    async resolveHost(host: string) {
      const [v4, v6] = await Promise.all([
        Deno.resolveDns(host, 'A').catch(() => [] as string[]),
        Deno.resolveDns(host, 'AAAA').catch(() => [] as string[]),
      ])
      return [...v4, ...v6]
    },
    async request(url: string, init: { method: 'GET' | 'HEAD'; signal: AbortSignal }) {
      // Redirects are not followed: a redirect to a private address could not be checked first.
      const response = await fetch(url, {
        method: init.method,
        signal: init.signal,
        redirect: 'manual',
        headers: { 'user-agent': 'Statusly/1.0 (+https://nastiano.github.io/statusly-api-monitor/)' },
      })
      await response.body?.cancel()
      return { status: response.status }
    },
  },
}

Deno.serve((req: Request) =>
  handle(req, context).catch((error) => {
    console.error('check-monitors failed:', error instanceof Error ? error.message : error)
    return new Response(JSON.stringify({ error: 'internal_error' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }),
)
