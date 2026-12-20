import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { TooSoonError, type MonitorInput, type Repository } from '../lib/repository.ts'

const TICK_MS = 30_000

/** Re-renders on an interval so "last check" and range windows stay current without new data. */
export function useNow(ms = TICK_MS): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export function useStatusly(repo: Repository) {
  const client = useQueryClient()
  const session = useQuery({ queryKey: ['session'], queryFn: () => repo.start().then(() => true), staleTime: Infinity })
  const monitors = useQuery({ queryKey: ['data', 'monitors'], queryFn: () => repo.monitors(), enabled: session.isSuccess })
  const checks = useQuery({ queryKey: ['data', 'checks'], queryFn: () => repo.checks(), enabled: session.isSuccess })
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: ['data'] }), [client])

  // Local mode runs due checks from here; live mode just re-reads what the server recorded.
  useEffect(() => {
    if (!session.isSuccess) return
    let stopped = false
    const tick = async () => {
      await repo.runDue().catch(() => {})
      if (!stopped) await refresh()
    }
    void tick()
    const id = setInterval(tick, TICK_MS)
    return () => {
      stopped = true
      clearInterval(id)
    }
  }, [session.isSuccess, repo, refresh])

  return {
    loading: session.isPending || monitors.isPending || checks.isPending,
    error: session.error ?? monitors.error ?? checks.error,
    retry: () => (session.isError ? session.refetch() : refresh()),
    refreshing: monitors.isFetching || checks.isFetching,
    updatedAt: Math.max(monitors.dataUpdatedAt, checks.dataUpdatedAt),
    monitors: monitors.data ?? [],
    checks: checks.data ?? [],
    save: useMutation({ mutationFn: ({ input, id }: { input: MonitorInput; id?: string }) => repo.saveMonitor(input, id), onSuccess: refresh }),
    setPaused: useMutation({ mutationFn: ({ id, paused }: { id: string; paused: boolean }) => repo.setPaused(id, paused), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: string) => repo.deleteMonitor(id), onSuccess: refresh }),
    checkNow: useMutation({ mutationFn: (id: string) => repo.checkNow(id), onSettled: refresh }),
    checkAll: useMutation({
      mutationFn: async (ids: string[]) => {
        // A monitor checked in the last 30 seconds is skipped, not an error.
        await Promise.all(ids.map((id) => repo.checkNow(id).catch((e) => { if (!(e instanceof TooSoonError)) throw e })))
      },
      onSettled: refresh,
    }),
    reset: useMutation({ mutationFn: () => repo.resetDemo(), onSuccess: refresh }),
  }
}

export type Statusly = ReturnType<typeof useStatusly>
