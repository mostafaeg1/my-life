import { useCallback } from 'react'
import { PROJECT_COLORS } from '../constants/projectColors'
import { activeSessionToRow, fetchTrackerState, must, projectToRow, sessionToRow } from '../lib/db'
import { importLocalTracker } from '../lib/localImport'
import { requireSupabase } from '../lib/supabase'
import type { AppState, Project, ProjectUpdates, SessionRecord } from '../types'
import { useCloudState } from './useCloudState'

const EMPTY_STATE: AppState = { projects: [], activeSession: null, sessions: [] }

function createId() {
  return crypto.randomUUID()
}

/** Projects, sessions and the running timer for one signed-in user, stored in Supabase. */
export function useTimeTracker(userId: string) {
  const loader = useCallback(async () => {
    const remote = await fetchTrackerState()
    const isEmpty = !remote.projects.length && !remote.sessions.length && !remote.activeSession
    if (isEmpty) return (await importLocalTracker(userId)) ?? remote
    return remote
  }, [userId])

  const { state, stateRef, status, syncError, dismissSyncError, commit, sync, reload } =
    useCloudState<AppState>(EMPTY_STATE, loader)

  const addProject = useCallback(
    (name: string, labels: string[] = []) => {
      const trimmed = name.trim()
      if (!trimmed) return false

      const current = stateRef.current
      const exists = current.projects.some(
        (project) => project.name.toLowerCase() === trimmed.toLowerCase(),
      )
      if (exists) return false

      const project: Project = {
        id: createId(),
        name: trimmed,
        color: PROJECT_COLORS[current.projects.length % PROJECT_COLORS.length],
        totalSeconds: 0,
        createdAt: new Date().toISOString(),
        labels,
      }

      commit({ ...current, projects: [project, ...current.projects] })
      sync(async () => must(await requireSupabase().from('projects').insert(projectToRow(project, userId))))
      return true
    },
    [stateRef, commit, sync, userId],
  )

  const deleteProject = useCallback(
    (projectId: string) => {
      const current = stateRef.current
      commit({
        projects: current.projects.filter((project) => project.id !== projectId),
        activeSession:
          current.activeSession?.projectId === projectId ? null : current.activeSession,
        sessions: current.sessions.filter((session) => session.projectId !== projectId),
      })
      // Its sessions and running timer are removed by the database's cascade.
      sync(async () => must(await requireSupabase().from('projects').delete().eq('id', projectId)))
    },
    [stateRef, commit, sync],
  )

  const updateProject = useCallback(
    (projectId: string, updates: ProjectUpdates) => {
      const trimmed = updates.name.trim()
      if (!trimmed) return false

      const current = stateRef.current
      const project = current.projects.find((item) => item.id === projectId)
      if (!project) return false

      const duplicate = current.projects.some(
        (item) => item.id !== projectId && item.name.toLowerCase() === trimmed.toLowerCase(),
      )
      if (duplicate) return false

      const newTotal = Math.max(0, Math.floor(updates.totalSeconds))
      const delta = newTotal - project.totalSeconds
      let sessions = current.sessions
      let addedSession: SessionRecord | null = null
      const removedIds: string[] = []
      const shortened: SessionRecord[] = []

      // Keep the dashboard (built from session records) in sync with the edited total.
      if (delta > 0) {
        const endedAt = new Date()
        addedSession = {
          id: createId(),
          projectId,
          startedAt: new Date(endedAt.getTime() - delta * 1000).toISOString(),
          endedAt: endedAt.toISOString(),
          seconds: delta,
        }
        sessions = [...sessions, addedSession]
      } else if (delta < 0) {
        // Remove time from the most recent sessions first.
        let remaining = -delta
        const kept: SessionRecord[] = []
        for (const session of [...sessions].reverse()) {
          if (session.projectId !== projectId || remaining <= 0) {
            kept.push(session)
            continue
          }
          if (session.seconds <= remaining) {
            remaining -= session.seconds
            removedIds.push(session.id)
            continue
          }
          const updated = { ...session, seconds: session.seconds - remaining }
          kept.push(updated)
          shortened.push(updated)
          remaining = 0
        }
        sessions = kept.reverse()
      }

      const updatedProject: Project = {
        ...project,
        name: trimmed,
        color: updates.color,
        labels: updates.labels,
        totalSeconds: newTotal,
      }

      commit({
        ...current,
        sessions,
        projects: current.projects.map((item) => (item.id === projectId ? updatedProject : item)),
      })

      sync(async () => {
        const client = requireSupabase()
        must(
          await client
            .from('projects')
            .update({
              name: updatedProject.name,
              color: updatedProject.color,
              labels: updatedProject.labels,
              total_seconds: updatedProject.totalSeconds,
            })
            .eq('id', projectId),
        )
        if (addedSession) must(await client.from('sessions').insert(sessionToRow(addedSession, userId)))
        if (removedIds.length) must(await client.from('sessions').delete().in('id', removedIds))
        for (const session of shortened) {
          must(await client.from('sessions').update({ seconds: session.seconds }).eq('id', session.id))
        }
      })

      return true
    },
    [stateRef, commit, sync, userId],
  )

  const startSession = useCallback(
    (projectId: string) => {
      const current = stateRef.current
      if (!current.projects.some((item) => item.id === projectId)) return

      const activeSession = { projectId, startedAt: new Date().toISOString() }
      commit({ ...current, activeSession })
      sync(async () =>
        must(
          await requireSupabase()
            .from('active_sessions')
            .upsert(activeSessionToRow(activeSession, userId), { onConflict: 'user_id' }),
        ),
      )
    },
    [stateRef, commit, sync, userId],
  )

  const stopSession = useCallback(() => {
    const current = stateRef.current
    if (!current.activeSession) return

    const { projectId, startedAt } = current.activeSession
    const endedAt = new Date().toISOString()
    const elapsed = Math.max(
      0,
      Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000),
    )
    const project = current.projects.find((item) => item.id === projectId)
    const newTotal = (project?.totalSeconds ?? 0) + elapsed
    const record: SessionRecord | null =
      elapsed > 0 ? { id: createId(), projectId, startedAt, endedAt, seconds: elapsed } : null

    commit({
      activeSession: null,
      projects: current.projects.map((item) =>
        item.id === projectId ? { ...item, totalSeconds: newTotal } : item,
      ),
      sessions: record ? [...current.sessions, record] : current.sessions,
    })

    sync(async () => {
      const client = requireSupabase()
      if (record) {
        must(await client.from('sessions').insert(sessionToRow(record, userId)))
        must(await client.from('projects').update({ total_seconds: newTotal }).eq('id', projectId))
      }
      must(await client.from('active_sessions').delete().eq('user_id', userId))
    })
  }, [stateRef, commit, sync, userId])

  /** Ends the running session without recording any of its time. */
  const cancelSession = useCallback(() => {
    const current = stateRef.current
    if (!current.activeSession) return

    commit({ ...current, activeSession: null })
    sync(async () => must(await requireSupabase().from('active_sessions').delete().eq('user_id', userId)))
  }, [stateRef, commit, sync, userId])

  const getProject = useCallback(
    (projectId: string) => state.projects.find((project) => project.id === projectId),
    [state.projects],
  )

  return {
    status,
    syncError,
    dismissSyncError,
    reload,
    projects: state.projects,
    activeSession: state.activeSession,
    sessions: state.sessions,
    addProject,
    deleteProject,
    updateProject,
    startSession,
    stopSession,
    cancelSession,
    getProject,
  }
}
