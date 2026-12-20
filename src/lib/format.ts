export function timeAgo(ms: number, now: number, locale: string): string {
  const seconds = Math.round((ms - now) / 1000)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const abs = Math.abs(seconds)
  if (abs < 45) return formatter.format(0, 'second')
  if (abs < 3600) return formatter.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return formatter.format(Math.round(seconds / 3600), 'hour')
  return formatter.format(Math.round(seconds / 86_400), 'day')
}

/** "api.github.com/zen": the address without the scheme, for compact display. */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname === '/' ? '' : u.pathname
    return u.host + path + u.search
  } catch {
    return url
  }
}

export const formatMs = (value: number | null): string => (value === null ? '–' : `${value} ms`)
export const formatPercent = (value: number | null): string => (value === null ? '–' : `${value}%`)
