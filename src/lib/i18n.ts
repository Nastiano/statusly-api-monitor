import { createContext, useContext } from 'react'
import type { MonitorErrorCode } from '../../supabase/functions/_shared/rules.ts'
import type { CheckError, MonitorStatus, RangeKey } from './types.ts'

const en = {
  locale: 'en-US',
  frame: { project: '11 / Statusly', back: 'Portfolio', demo: 'Demo', language: 'Language' },
  title: 'Statusly',
  tagline: 'Is your API up, and how fast? Scheduled checks, uptime, latency and incident history.',
  mode: {
    supabase: 'Live database (Supabase): checks run on a server every few minutes',
    local: 'Local mode: checks run from this browser while the tab is open, and only for APIs that allow browser requests (CORS). Saved in this browser.',
  },
  theme: { label: 'Theme', light: 'Light', dark: 'Dark', system: 'System' },
  summary: {
    allUp: 'All systems operational',
    someDown: (n: number) => (n === 1 ? '1 monitor is down' : `${n} monitors are down`),
    someDegraded: (n: number) => (n === 1 ? '1 monitor had a failed check' : `${n} monitors had a failed check`),
    waiting: 'Waiting for the first checks',
    none: 'No monitors yet',
    monitors: 'Monitors',
    uptime: (range: string) => `Uptime, ${range}`,
    p95: (range: string) => `Slowest 5% (p95), ${range}`,
    incidents: (range: string) => `Incidents, ${range}`,
    noData: 'No data yet',
  },
  ranges: { '1h': 'last hour', '24h': 'last 24 hours', '7d': 'last 7 days' } satisfies Record<RangeKey, string>,
  rangeShort: { '1h': '1 h', '24h': '24 h', '7d': '7 days' } satisfies Record<RangeKey, string>,
  rangeLabel: 'Time range',
  toolbar: {
    add: 'New monitor', runAll: 'Check all now', reset: 'Reset demo', limit: (n: number) => `Limit reached: ${n} monitors.`,
    updated: (time: string) => `Updated ${time}`, refreshing: 'Updating…',
  },
  status: {
    up: 'Up', degraded: 'Failed check', down: 'Down', paused: 'Paused', pending: 'Waiting',
  } satisfies Record<MonitorStatus, string>,
  monitor: {
    every: (n: number) => (n === 60 ? 'every hour' : `every ${n} min`),
    uptime: 'Uptime', median: 'Median', p95: 'p95', open: 'Open', lastCheck: 'Last check',
    expects: (status: number) => `expects ${status}`,
    noChecks: 'No checks yet',
    recent: 'Recent checks',
  },
  detail: {
    back: 'All monitors', checkNow: 'Check now', pause: 'Pause', resume: 'Resume', edit: 'Edit', delete: 'Delete',
    stats: { uptime: 'Uptime', median: 'Median latency', p95: 'p95 latency', average: 'Average', max: 'Slowest', checks: 'Checks' },
    chart: 'Response time',
    chartLabel: (range: string, median: string, p95: string, failed: number) =>
      `Response time over the ${range}: median ${median}, p95 ${p95}, ${failed} buckets with failed checks.`,
    failedMark: 'Failed check',
    checksTable: 'Latest checks', time: 'Time', result: 'Result', latency: 'Latency', noChecks: 'No checks in this range yet.',
    notFound: 'This monitor does not exist (it may have been deleted).',
    checking: 'Checking…',
    checked: 'Check recorded.',
    tooSoon: (s: number) => `Wait ${s} seconds before checking this monitor again.`,
  },
  incidents: {
    title: 'Incidents',
    ongoing: 'Ongoing', resolved: 'Resolved',
    started: 'Started', duration: 'Duration', failedChecks: (n: number) => `${n} failed checks in a row`,
    rule: 'An incident opens after 2 failed checks in a row and closes with the next successful check.',
    empty: 'No incidents in the last 7 days.',
    monitor: 'Monitor',
  },
  result: {
    ok: 'OK',
    error: {
      blocked: 'Blocked: not a public API address',
      dns: 'Host name did not resolve',
      timeout: 'No answer before the timeout',
      network: 'Could not connect',
      unexpected_status: (status: number | null, expected: number) => `Answered ${status ?? '?'}, expected ${expected}`,
    },
    browserNetwork: 'Could not reach it from this browser (offline, blocked by CORS, or down)',
  },
  form: {
    newTitle: 'New monitor', editTitle: 'Edit monitor', name: 'Name', url: 'URL', urlHint: 'A public https address. IP addresses and internal hosts are not allowed.',
    method: 'Method', expectedStatus: 'Expected status', timeout: 'Timeout (seconds)', interval: 'Check every',
    minutes: (n: number) => (n === 60 ? '1 hour' : `${n} minutes`),
    save: 'Save monitor', cancel: 'Cancel',
    confirmDelete: (name: string) => `Delete ${name} and its history?`, confirm: 'Delete',
    errors: {
      nameRequired: 'Enter a name.', nameTooLong: 'Use 60 characters or fewer.',
      urlInvalid: 'Enter a full address, like https://api.example.com/health.', urlTooLong: 'The address is too long.',
      urlHttps: 'Only https addresses can be monitored.', urlCredentials: 'Remove the user name and password from the address.',
      urlPort: 'Only the default https port is allowed.', urlHost: 'Use a public host name, not an IP address or an internal host.',
      methodInvalid: 'Choose GET or HEAD.', statusRange: 'Enter a status code from 100 to 599.',
      timeoutRange: 'Enter a time from 1 to 10 seconds.', intervalInvalid: 'Choose how often to check.',
    } satisfies Record<MonitorErrorCode, string>,
    limit: (n: number) => `You can have up to ${n} monitors.`,
    saveFailed: 'The monitor could not be saved. Try again.',
  },
  states: {
    loading: 'Loading monitors…', error: 'Something went wrong while loading.', retry: 'Try again',
    empty: 'No monitors yet. Add the first API you want to watch.',
  },
}

export type Messages = typeof en

const es: Messages = {
  locale: 'es-CL',
  frame: { project: '11 / Statusly', back: 'Portafolio', demo: 'Demo', language: 'Idioma' },
  title: 'Statusly',
  tagline: '¿Tu API está arriba y qué tan rápida es? Chequeos programados, disponibilidad, latencia e historial de incidentes.',
  mode: {
    supabase: 'Base de datos real (Supabase): los chequeos corren en un servidor cada pocos minutos',
    local: 'Modo local: los chequeos corren desde este navegador mientras la pestaña está abierta, y solo para APIs que permiten solicitudes desde el navegador (CORS). Se guarda en este navegador.',
  },
  theme: { label: 'Tema', light: 'Claro', dark: 'Oscuro', system: 'Sistema' },
  summary: {
    allUp: 'Todos los sistemas operativos',
    someDown: (n) => (n === 1 ? '1 monitor caído' : `${n} monitores caídos`),
    someDegraded: (n) => (n === 1 ? '1 monitor tuvo un chequeo fallido' : `${n} monitores tuvieron un chequeo fallido`),
    waiting: 'Esperando los primeros chequeos',
    none: 'Aún no hay monitores',
    monitors: 'Monitores',
    uptime: (range) => `Disponibilidad, ${range}`,
    p95: (range) => `5 % más lento (p95), ${range}`,
    incidents: (range) => `Incidentes, ${range}`,
    noData: 'Sin datos aún',
  },
  ranges: { '1h': 'última hora', '24h': 'últimas 24 horas', '7d': 'últimos 7 días' },
  rangeShort: { '1h': '1 h', '24h': '24 h', '7d': '7 días' },
  rangeLabel: 'Rango de tiempo',
  toolbar: {
    add: 'Nuevo monitor', runAll: 'Chequear todos ahora', reset: 'Restablecer demo', limit: (n) => `Límite alcanzado: ${n} monitores.`,
    updated: (time) => `Actualizado ${time}`, refreshing: 'Actualizando…',
  },
  status: { up: 'Activo', degraded: 'Chequeo fallido', down: 'Caído', paused: 'En pausa', pending: 'Esperando' },
  monitor: {
    every: (n) => (n === 60 ? 'cada hora' : `cada ${n} min`),
    uptime: 'Disponibilidad', median: 'Mediana', p95: 'p95', open: 'Abrir', lastCheck: 'Último chequeo',
    expects: (status) => `espera ${status}`,
    noChecks: 'Sin chequeos aún',
    recent: 'Chequeos recientes',
  },
  detail: {
    back: 'Todos los monitores', checkNow: 'Chequear ahora', pause: 'Pausar', resume: 'Reanudar', edit: 'Editar', delete: 'Eliminar',
    stats: { uptime: 'Disponibilidad', median: 'Latencia mediana', p95: 'Latencia p95', average: 'Promedio', max: 'Más lento', checks: 'Chequeos' },
    chart: 'Tiempo de respuesta',
    chartLabel: (range, median, p95, failed) =>
      `Tiempo de respuesta en ${range}: mediana ${median}, p95 ${p95}, ${failed} intervalos con chequeos fallidos.`,
    failedMark: 'Chequeo fallido',
    checksTable: 'Últimos chequeos', time: 'Hora', result: 'Resultado', latency: 'Latencia', noChecks: 'Aún no hay chequeos en este rango.',
    notFound: 'Este monitor no existe (puede haberse eliminado).',
    checking: 'Chequeando…',
    checked: 'Chequeo registrado.',
    tooSoon: (s) => `Espera ${s} segundos antes de chequear este monitor otra vez.`,
  },
  incidents: {
    title: 'Incidentes',
    ongoing: 'En curso', resolved: 'Resuelto',
    started: 'Inicio', duration: 'Duración', failedChecks: (n) => `${n} chequeos fallidos seguidos`,
    rule: 'Un incidente se abre tras 2 chequeos fallidos seguidos y se cierra con el siguiente chequeo exitoso.',
    empty: 'No hay incidentes en los últimos 7 días.',
    monitor: 'Monitor',
  },
  result: {
    ok: 'OK',
    error: {
      blocked: 'Bloqueado: no es una dirección pública de API',
      dns: 'El nombre del host no se resolvió',
      timeout: 'Sin respuesta antes del tiempo límite',
      network: 'No se pudo conectar',
      unexpected_status: (status, expected) => `Respondió ${status ?? '?'}, se esperaba ${expected}`,
    },
    browserNetwork: 'No se pudo alcanzar desde este navegador (sin conexión, bloqueado por CORS o caído)',
  },
  form: {
    newTitle: 'Nuevo monitor', editTitle: 'Editar monitor', name: 'Nombre', url: 'URL', urlHint: 'Una dirección https pública. No se permiten direcciones IP ni hosts internos.',
    method: 'Método', expectedStatus: 'Estado esperado', timeout: 'Tiempo límite (segundos)', interval: 'Chequear cada',
    minutes: (n) => (n === 60 ? '1 hora' : `${n} minutos`),
    save: 'Guardar monitor', cancel: 'Cancelar',
    confirmDelete: (name) => `¿Eliminar ${name} y su historial?`, confirm: 'Eliminar',
    errors: {
      nameRequired: 'Escribe un nombre.', nameTooLong: 'Usa 60 caracteres o menos.',
      urlInvalid: 'Escribe una dirección completa, como https://api.ejemplo.com/health.', urlTooLong: 'La dirección es demasiado larga.',
      urlHttps: 'Solo se pueden monitorear direcciones https.', urlCredentials: 'Quita el usuario y la contraseña de la dirección.',
      urlPort: 'Solo se permite el puerto https por defecto.', urlHost: 'Usa un nombre de host público, no una IP ni un host interno.',
      methodInvalid: 'Elige GET o HEAD.', statusRange: 'Escribe un código de estado de 100 a 599.',
      timeoutRange: 'Escribe un tiempo de 1 a 10 segundos.', intervalInvalid: 'Elige cada cuánto chequear.',
    },
    limit: (n) => `Puedes tener hasta ${n} monitores.`,
    saveFailed: 'No se pudo guardar el monitor. Inténtalo de nuevo.',
  },
  states: {
    loading: 'Cargando monitores…', error: 'Algo salió mal al cargar.', retry: 'Reintentar',
    empty: 'Aún no hay monitores. Agrega la primera API que quieras vigilar.',
  },
}

export const messages = { en, es }
export type Lang = keyof typeof messages

export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('statusly.lang')
    if (saved === 'en' || saved === 'es') return saved
  } catch {
    // Storage unavailable: fall back to the browser language.
  }
  return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en'
}

export const I18nContext = createContext<{ lang: Lang; m: Messages; setLang: (lang: Lang) => void }>({ lang: 'en', m: en, setLang: () => {} })
export const useI18n = () => useContext(I18nContext)

/** Plain-language text for a failed check. */
export function checkErrorText(m: Messages, error: CheckError, status: number | null, expected: number, mode: 'local' | 'supabase'): string {
  if (error === 'unexpected_status') return m.result.error.unexpected_status(status, expected)
  if (error === 'network' && mode === 'local') return m.result.browserNetwork
  return m.result.error[error]
}
