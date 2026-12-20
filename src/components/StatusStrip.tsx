import type { CheckResult } from '../lib/types.ts'

const SLOTS = 40

/** The last checks as small bars, oldest to newest. Decorative: the same facts are in the text next to it. */
export function StatusStrip({ checks }: { checks: CheckResult[] }) {
  const recent = [...checks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-SLOTS)
  const empty = SLOTS - recent.length
  return (
    <div className="flex h-6 min-w-0 items-end gap-[2px] overflow-hidden" aria-hidden="true">
      {Array.from({ length: empty }, (_, i) => (
        <span key={`e${i}`} className="h-2 flex-1 rounded-[2px] bg-line opacity-50" />
      ))}
      {recent.map((c) => (
        <span key={c.id} className={`flex-1 rounded-[2px] ${c.ok ? 'h-5 bg-up' : 'h-6 bg-down'}`} />
      ))}
    </div>
  )
}
