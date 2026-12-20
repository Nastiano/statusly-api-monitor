import { CircleAlert, CircleCheck, CircleDashed, CircleOff, CirclePause } from 'lucide-react'
import { useI18n } from '../lib/i18n.ts'
import type { MonitorStatus } from '../lib/types.ts'

const STYLE: Record<MonitorStatus, { icon: typeof CircleCheck; tone: string }> = {
  up: { icon: CircleCheck, tone: 'text-up border-up' },
  degraded: { icon: CircleAlert, tone: 'text-warn border-warn' },
  down: { icon: CircleOff, tone: 'text-down border-down' },
  paused: { icon: CirclePause, tone: 'text-muted border-line' },
  pending: { icon: CircleDashed, tone: 'text-muted border-line' },
}

/** Status is always icon + word + colour, never colour alone. */
export function StatusPill({ status }: { status: MonitorStatus }) {
  const { m } = useI18n()
  const { icon: Icon, tone } = STYLE[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tone}`} data-status={status}>
      <Icon size={14} aria-hidden="true" className={status === 'up' ? 'beat rounded-full' : ''} />
      {m.status[status]}
    </span>
  )
}
