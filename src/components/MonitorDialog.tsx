import { useState, type FormEvent } from 'react'
import { INTERVALS, METHODS, validateMonitor, type MonitorInput } from '../../supabase/functions/_shared/rules.ts'
import { useI18n } from '../lib/i18n.ts'
import type { Monitor } from '../lib/types.ts'
import { buttonClass, errorClass, fieldClass, labelClass, Modal, primaryClass } from './Modal.tsx'

interface Draft {
  name: string
  url: string
  method: string
  expectedStatus: string
  timeoutSeconds: string
  intervalMinutes: string
}

const blank: Draft = { name: '', url: 'https://', method: 'GET', expectedStatus: '200', timeoutSeconds: '8', intervalMinutes: '5' }

const fromMonitor = (m: Monitor): Draft => ({
  name: m.name, url: m.url, method: m.method, expectedStatus: String(m.expectedStatus), timeoutSeconds: String(m.timeoutMs / 1000), intervalMinutes: String(m.intervalMinutes),
})

function toInput(d: Draft): MonitorInput {
  return {
    name: d.name,
    url: d.url,
    method: d.method as MonitorInput['method'],
    expectedStatus: d.expectedStatus.trim() === '' ? NaN : Number(d.expectedStatus),
    timeoutMs: d.timeoutSeconds.trim() === '' ? NaN : Math.round(Number(d.timeoutSeconds) * 1000),
    intervalMinutes: Number(d.intervalMinutes),
  }
}

export function MonitorDialog({
  open, monitor, onClose, onSave, saving, failed,
}: {
  open: boolean
  monitor: Monitor | null
  onClose: () => void
  onSave: (input: MonitorInput) => void
  saving: boolean
  failed: boolean
}) {
  const { m } = useI18n()
  return (
    <Modal open={open} title={monitor ? m.form.editTitle : m.form.newTitle} onClose={onClose}>
      <Form key={monitor?.id ?? 'new'} monitor={monitor} onClose={onClose} onSave={onSave} saving={saving} failed={failed} />
    </Modal>
  )
}

function Form({ monitor, onClose, onSave, saving, failed }: { monitor: Monitor | null; onClose: () => void; onSave: (input: MonitorInput) => void; saving: boolean; failed: boolean }) {
  const { m } = useI18n()
  const [draft, setDraft] = useState<Draft>(monitor ? fromMonitor(monitor) : blank)
  const [submitted, setSubmitted] = useState(false)
  const errors = validateMonitor(toInput(draft))
  const show = submitted ? errors : {}
  const set = (key: keyof Draft) => (event: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: event.target.value }))

  function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (Object.keys(errors).length === 0) onSave(toInput(draft))
  }

  const message = (key: keyof typeof show) => (show[key] ? <span className={errorClass} role="alert">{m.form.errors[show[key]!]}</span> : null)

  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      <label className={labelClass}>
        {m.form.name}
        <input className={fieldClass} value={draft.name} onChange={set('name')} maxLength={80} autoComplete="off" aria-invalid={!!show.name} />
        {message('name')}
      </label>
      <label className={labelClass}>
        {m.form.url}
        <input className={fieldClass} value={draft.url} onChange={set('url')} inputMode="url" autoComplete="off" spellCheck={false} aria-invalid={!!show.url} aria-describedby="url-hint" />
        <span id="url-hint" className="text-xs font-normal text-muted">{m.form.urlHint}</span>
        {message('url')}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          {m.form.method}
          <select className={fieldClass} value={draft.method} onChange={set('method')}>
            {METHODS.map((method) => <option key={method}>{method}</option>)}
          </select>
          {message('method')}
        </label>
        <label className={labelClass}>
          {m.form.expectedStatus}
          <input className={fieldClass} value={draft.expectedStatus} onChange={set('expectedStatus')} inputMode="numeric" aria-invalid={!!show.expectedStatus} />
          {message('expectedStatus')}
        </label>
        <label className={labelClass}>
          {m.form.timeout}
          <input className={fieldClass} value={draft.timeoutSeconds} onChange={set('timeoutSeconds')} inputMode="decimal" aria-invalid={!!show.timeoutMs} />
          {message('timeoutMs')}
        </label>
        <label className={labelClass}>
          {m.form.interval}
          <select className={fieldClass} value={draft.intervalMinutes} onChange={set('intervalMinutes')}>
            {INTERVALS.map((n) => <option key={n} value={n}>{m.form.minutes(n)}</option>)}
          </select>
          {message('intervalMinutes')}
        </label>
      </div>
      {failed && <p className={errorClass} role="alert">{m.form.saveFailed}</p>}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" className={buttonClass} onClick={onClose}>{m.form.cancel}</button>
        <button type="submit" className={primaryClass} disabled={saving}>{m.form.save}</button>
      </div>
    </form>
  )
}
