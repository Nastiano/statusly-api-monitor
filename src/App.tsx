import { useState } from 'react'
import { Route, Routes, useNavigate } from 'react-router'
import { Dashboard } from './components/Dashboard.tsx'
import { FrameBar } from './components/FrameBar.tsx'
import { buttonClass } from './components/Modal.tsx'
import { MonitorDetail } from './components/MonitorDetail.tsx'
import { MonitorDialog } from './components/MonitorDialog.tsx'
import { ThemeToggle } from './components/ThemeToggle.tsx'
import { useNow, useStatusly } from './hooks/useStatusly.ts'
import { useI18n } from './lib/i18n.ts'
import { LimitError, type Repository } from './lib/repository.ts'
import type { RangeKey } from './lib/types.ts'

export function App({ repo }: { repo: Repository }) {
  const { m } = useI18n()
  const data = useStatusly(repo)
  const now = useNow()
  const navigate = useNavigate()
  const [range, setRange] = useState<RangeKey>('24h')
  const [dialog, setDialog] = useState<{ open: boolean; editing: string | null }>({ open: false, editing: null })
  const editing = data.monitors.find((x) => x.id === dialog.editing) ?? null
  const close = () => setDialog({ open: false, editing: null })

  return (
    <>
      <FrameBar />
      <div className="mx-auto grid max-w-[1280px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{m.title}</h1>
            <p className="mt-1 max-w-[60ch] text-muted">{m.tagline}</p>
          </div>
          <ThemeToggle />
        </header>

        <p className="rounded-lg border border-line bg-raised px-3 py-2 text-sm text-muted" data-testid="mode">{repo.mode === 'supabase' ? m.mode.supabase : m.mode.local}</p>

        {data.loading ? (
          <output className="block py-16 text-center text-muted">{m.states.loading}</output>
        ) : data.error ? (
          <div className="grid justify-items-center gap-3 py-16 text-center" role="alert">
            <p>{m.states.error}</p>
            <button type="button" className={buttonClass} onClick={() => data.retry()}>{m.states.retry}</button>
          </div>
        ) : (
          <Routes>
            <Route path="/" element={<Dashboard data={data} range={range} onRange={setRange} now={now} onNew={() => setDialog({ open: true, editing: null })} />} />
            <Route path="/m/:id" element={<MonitorDetail data={data} mode={repo.mode} range={range} onRange={setRange} now={now} onEdit={(id) => setDialog({ open: true, editing: id })} />} />
            <Route path="*" element={<Dashboard data={data} range={range} onRange={setRange} now={now} onNew={() => setDialog({ open: true, editing: null })} />} />
          </Routes>
        )}
      </div>

      <MonitorDialog
        open={dialog.open}
        monitor={editing}
        onClose={close}
        saving={data.save.isPending}
        failed={data.save.isError && !(data.save.error instanceof LimitError)}
        onSave={(input) =>
          data.save.mutate({ input, id: dialog.editing ?? undefined }, { onSuccess: () => { close(); if (!dialog.editing) navigate('/') } })
        }
      />
    </>
  )
}
