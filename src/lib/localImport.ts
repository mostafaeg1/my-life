/**
 * One-time move of data saved by the old, browser-only version of the app into the
 * signed-in user's Supabase account. It only runs when that account is still empty,
 * and only once per browser, so the same local data never lands in two accounts.
 * The local copy is deleted once the upload succeeds, so Supabase is the only copy.
 */
import { HABIT_COLORS, PROJECT_COLORS } from '../constants/projectColors'
import type { AppState, Habit } from '../types'
import { activeSessionToRow, habitToRow, must, projectToRow, sessionToRow } from './db'
import { requireSupabase } from './supabase'

const LOCAL_TRACKER_KEY = 'project-time-tracker'
const LOCAL_HABITS_KEY = 'project-time-tracker-habits'
const IMPORTED_TRACKER_KEY = 'project-time-tracker-imported-tracker'
const IMPORTED_HABITS_KEY = 'project-time-tracker-imported-habits'

// Left over from the local-profile sign-in that Supabase replaced.
const LEGACY_KEYS = ['project-time-tracker-account', 'project-time-tracker-session']

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function wasImported(key: string) {
  try {
    return localStorage.getItem(key) !== null
  } catch {
    return true
  }
}

function markImported(key: string, userId: string) {
  try {
    localStorage.setItem(key, userId)
    for (const legacy of LEGACY_KEYS) {
      localStorage.removeItem(legacy)
      sessionStorage.removeItem(legacy)
    }
  } catch {
    // If storage is unavailable there was nothing to import anyway.
  }
}

function removeLocal(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing to remove.
  }
}

function validDate(value: unknown, fallback = new Date().toISOString()) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback
}

/** Older data may have ids that aren't UUIDs; give those new ones. */
function idMapper() {
  const map = new Map<string, string>()
  return (id: unknown) => {
    const key = String(id)
    if (UUID_PATTERN.test(key)) return key
    if (!map.has(key)) map.set(key, crypto.randomUUID())
    return map.get(key)!
  }
}

function toHabitColor(color: string): string {
  const index = PROJECT_COLORS.indexOf(color)
  return index >= 0 ? HABIT_COLORS[index] : color
}

export async function importLocalTracker(userId: string): Promise<AppState | null> {
  if (wasImported(IMPORTED_TRACKER_KEY)) return null

  const local = readJson<Partial<AppState>>(LOCAL_TRACKER_KEY)
  const hasData = Boolean(local?.projects?.length || local?.sessions?.length)
  if (!local || !hasData) {
    markImported(IMPORTED_TRACKER_KEY, userId)
    return null
  }

  const mapId = idMapper()
  const projects = (local.projects ?? [])
    .filter((project) => project && typeof project.name === 'string' && project.name.trim())
    .map((project) => ({
      id: mapId(project.id),
      name: project.name.trim().slice(0, 200),
      color: project.color || PROJECT_COLORS[0],
      totalSeconds: Math.max(0, Math.floor(Number(project.totalSeconds) || 0)),
      createdAt: validDate(project.createdAt),
      labels: Array.isArray(project.labels) ? project.labels.map(String) : [],
    }))
  const projectIds = new Set(projects.map((project) => project.id))

  const sessions = (local.sessions ?? [])
    .map((session) => ({
      id: mapId(session.id),
      projectId: mapId(session.projectId),
      startedAt: validDate(session.startedAt),
      endedAt: validDate(session.endedAt),
      seconds: Math.max(0, Math.floor(Number(session.seconds) || 0)),
    }))
    .filter((session) => projectIds.has(session.projectId))

  const localActive = local.activeSession
  const activeSession =
    localActive && projectIds.has(mapId(localActive.projectId))
      ? { projectId: mapId(localActive.projectId), startedAt: validDate(localActive.startedAt) }
      : null

  const client = requireSupabase()
  // Upserts keep this safe to run twice (React's dev mode mounts effects twice).
  if (projects.length) {
    must(await client.from('projects').upsert(projects.map((project) => projectToRow(project, userId))))
  }
  for (let index = 0; index < sessions.length; index += 500) {
    const chunk = sessions.slice(index, index + 500).map((session) => sessionToRow(session, userId))
    must(await client.from('sessions').upsert(chunk))
  }
  if (activeSession) {
    must(await client.from('active_sessions').upsert(activeSessionToRow(activeSession, userId)))
  }

  markImported(IMPORTED_TRACKER_KEY, userId)
  removeLocal(LOCAL_TRACKER_KEY)
  return { projects, sessions, activeSession }
}

export async function importLocalHabits(userId: string): Promise<Habit[] | null> {
  if (wasImported(IMPORTED_HABITS_KEY)) return null

  const local = readJson<{ habits?: Partial<Habit>[] }>(LOCAL_HABITS_KEY)
  if (!local?.habits?.length) {
    markImported(IMPORTED_HABITS_KEY, userId)
    return null
  }

  const mapId = idMapper()
  const habits: Habit[] = local.habits
    .filter((habit) => habit && typeof habit.name === 'string' && habit.name.trim())
    .map((habit) => ({
      id: mapId(habit.id),
      name: habit.name!.trim().slice(0, 200),
      color: toHabitColor(habit.color || HABIT_COLORS[0]),
      createdAt: validDate(habit.createdAt),
      completedDates: Array.isArray(habit.completedDates)
        ? [...new Set(habit.completedDates.filter((date) => DATE_KEY_PATTERN.test(String(date))))]
        : [],
      labels: Array.isArray(habit.labels) ? habit.labels.map(String) : [],
    }))

  if (habits.length) {
    must(await requireSupabase().from('habits').upsert(habits.map((habit) => habitToRow(habit, userId))))
  }

  markImported(IMPORTED_HABITS_KEY, userId)
  removeLocal(LOCAL_HABITS_KEY)
  return habits
}
