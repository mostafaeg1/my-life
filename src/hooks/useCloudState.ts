import { useCallback, useEffect, useRef, useState } from 'react'
import { describeDbError } from '../lib/db'

export type LoadStatus = 'loading' | 'ready' | 'error'

/**
 * State that lives in Supabase but is edited optimistically: changes show up at once,
 * and the matching database writes run one after another in the background. If a write
 * fails, the error is shown and the state is reloaded from the server so the screen
 * never claims something was saved when it wasn't.
 */
export function useCloudState<T>(initial: T, loader: () => Promise<T>) {
  const [state, setState] = useState<T>(initial)
  const stateRef = useRef(state)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [syncError, setSyncError] = useState<string | null>(null)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const loadIdRef = useRef(0)

  const commit = useCallback((next: T) => {
    stateRef.current = next
    setState(next)
  }, [])

  const load = useCallback(async () => {
    const loadId = ++loadIdRef.current
    try {
      const next = await loader()
      if (loadId !== loadIdRef.current) return
      commit(next)
      setStatus('ready')
    } catch (error) {
      if (loadId !== loadIdRef.current) return
      setSyncError(describeDbError(error, 'load'))
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'))
    }
  }, [loader, commit])

  useEffect(() => {
    void load()
    return () => {
      // Ignore results from a load that belongs to a previous user.
      loadIdRef.current += 1
    }
  }, [load])

  /** Queue database writes so they reach the server in the order they were made. */
  const sync = useCallback(
    (task: () => Promise<unknown>) => {
      queueRef.current = queueRef.current
        .then(async () => {
          await task()
        })
        .catch(async (error: unknown) => {
          setSyncError(describeDbError(error, 'save'))
          await load()
        })
    },
    [load],
  )

  const reload = useCallback(() => {
    setSyncError(null)
    setStatus((current) => (current === 'error' ? 'loading' : current))
    queueRef.current = queueRef.current.then(load)
  }, [load])

  const dismissSyncError = useCallback(() => setSyncError(null), [])

  return { state, stateRef, status, syncError, dismissSyncError, commit, sync, reload }
}
