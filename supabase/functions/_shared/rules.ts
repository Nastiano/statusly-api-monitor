// Monitor rules shared by the web app and the Edge Function, so both apply exactly the same checks.
// Pure TypeScript: no browser or Deno APIs, so it also runs in Vitest.

export const INTERVALS = [5, 15, 30, 60] as const
export const METHODS = ['GET', 'HEAD'] as const
export type Method = (typeof METHODS)[number]

export const MAX_MONITORS = 8
export const RETENTION_DAYS = 7
export const MIN_CHECK_GAP_MS = 30_000

export interface MonitorInput {
  name: string
  url: string
  method: Method
  expectedStatus: number
  timeoutMs: number
  intervalMinutes: number
}

export type MonitorField = keyof MonitorInput
export type MonitorErrorCode =
  | 'nameRequired'
  | 'nameTooLong'
  | 'urlInvalid'
  | 'urlTooLong'
  | 'urlHttps'
  | 'urlCredentials'
  | 'urlPort'
  | 'urlHost'
  | 'methodInvalid'
  | 'statusRange'
  | 'timeoutRange'
  | 'intervalInvalid'
export type MonitorErrors = Partial<Record<MonitorField, MonitorErrorCode>>

const PRIVATE_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.corp', '.intranet', '.private']

/** Why a host name is not acceptable, or null. Only public DNS names are monitored, never IP addresses. */
export function hostProblem(hostname: string): MonitorErrorCode | null {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (!host) return 'urlHost'
  if (host.startsWith('[') || host.includes(':')) return 'urlHost'
  if (/^[\d.]+$/.test(host)) return 'urlHost'
  if (host === 'localhost' || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))) return 'urlHost'
  if (!host.includes('.')) return 'urlHost'
  return null
}

/** URL rules: https only, default port, no credentials, a public DNS name. */
export function urlProblem(raw: string): MonitorErrorCode | null {
  const value = raw.trim()
  if (value.length > 2048) return 'urlTooLong'
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return 'urlInvalid'
  }
  if (url.protocol !== 'https:') return 'urlHttps'
  if (url.username || url.password) return 'urlCredentials'
  if (url.port && url.port !== '443') return 'urlPort'
  return hostProblem(url.hostname)
}

export function validateMonitor(input: MonitorInput): MonitorErrors {
  const errors: MonitorErrors = {}
  const name = input.name.trim()
  if (!name) errors.name = 'nameRequired'
  else if (name.length > 60) errors.name = 'nameTooLong'
  const url = urlProblem(input.url)
  if (url) errors.url = url
  if (!METHODS.includes(input.method)) errors.method = 'methodInvalid'
  if (!Number.isInteger(input.expectedStatus) || input.expectedStatus < 100 || input.expectedStatus > 599) errors.expectedStatus = 'statusRange'
  if (!Number.isInteger(input.timeoutMs) || input.timeoutMs < 1000 || input.timeoutMs > 10_000) errors.timeoutMs = 'timeoutRange'
  if (!(INTERVALS as readonly number[]).includes(input.intervalMinutes)) errors.intervalMinutes = 'intervalInvalid'
  return errors
}

function ipv4Octets(ip: string): number[] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN))
  return octets.every((n) => n >= 0 && n <= 255) ? octets : null
}

function isPublicIPv4(octets: number[]): boolean {
  const [a, b, c] = octets
  if (a === 0 || a === 10 || a === 127) return false
  if (a === 100 && b >= 64 && b <= 127) return false // carrier-grade NAT
  if (a === 169 && b === 254) return false // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 192 && b === 0 && c === 0) return false
  if (a === 192 && b === 0 && c === 2) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  if (a === 198 && b === 51 && c === 100) return false
  if (a === 203 && b === 0 && c === 113) return false
  if (a >= 224) return false // multicast, reserved, broadcast
  return true
}

function expandIPv6(ip: string): number[] | null {
  let text = ip.toLowerCase().split('%')[0]
  const embedded = text.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (embedded) {
    const octets = ipv4Octets(embedded[1])
    if (!octets) return null
    text = text.slice(0, -embedded[1].length) + ((octets[0] << 8) | octets[1]).toString(16) + ':' + ((octets[2] << 8) | octets[3]).toString(16)
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  const numbers = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN))
  return numbers.length === 8 && numbers.every((n) => !Number.isNaN(n)) ? numbers : null
}

/** True only for a globally routable address. Anything unparseable counts as not public. */
export function isPublicAddress(ip: string): boolean {
  const v4 = ipv4Octets(ip)
  if (v4) return isPublicIPv4(v4)
  const g = expandIPv6(ip)
  if (!g) return false
  if (g.every((n) => n === 0)) return false // ::
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return false // ::1
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return isPublicIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]) // IPv4-mapped
  if (g[0] === 0x64 && g[1] === 0xff9b) return false // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return false // unique local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return false // link-local
  if ((g[0] & 0xff00) === 0xff00) return false // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false // documentation
  if (g[0] === 0x2002) return false // 6to4 can wrap private IPv4 addresses
  return true
}
