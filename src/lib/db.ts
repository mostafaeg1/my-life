import type { ActiveSession, AppState, Habit, Project, SessionRecord } from '../types'
import { requireSupabase } from './supabase'

// ---------- Row shapes (see supabase/schema.sql) ----------

export interface ProjectRow {
  id: string
  user_id: string
  name: string
  color: string
  total_seconds: number
  labels: string[]
  created_at: string
}

export interface SessionRow {
  id: string
  user_id: string
  project_id: string
  started_at: string
  ended_at: string
  seconds: number
}

export interface ActiveSessionRow {
  user_id: string
  project_id: string
  started_at: string
}

export interface HabitRow {
  id: string
  user_id: string
  name: string
  color: string
  labels: string[]
  completed_dates: string[]
  created_at: string
}

// ---------- Mapping ----------

export function projectFromRow(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    totalSeconds: row.total_seconds,
    createdAt: row.created_at,
    labels: row.labels ?? [],
  }
}

export function projectToRow(project: Project, userId: string): ProjectRow {
  return {
    id: project.id,
    user_id: userId,
    name: project.name,
    color: project.color,
    total_seconds: Math.max(0, Math.floor(project.totalSeconds)),
    labels: project.labels,
    created_at: project.createdAt,
  }
}

export function sessionFromRow(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    seconds: row.seconds,
  }
}

export function sessionToRow(session: SessionRecord, userId: string): SessionRow {
  return {
    id: session.id,
    user_id: userId,
    project_id: session.projectId,
    started_at: session.startedAt,
    ended_at: session.endedAt,
    seconds: Math.max(0, Math.floor(session.seconds)),
  }
}

export function activeSessionToRow(session: ActiveSession, userId: string): ActiveSessionRow {
  return { user_id: userId, project_id: session.projectId, started_at: session.startedAt }
}

export function habitFromRow(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
    completedDates: row.completed_dates ?? [],
    labels: row.labels ?? [],
  }
}

export function habitToRow(habit: Habit, userId: string): HabitRow {
  return {
    id: habit.id,
    user_id: userId,
    name: habit.name,
    color: habit.color,
    labels: habit.labels,
    completed_dates: habit.completedDates,
    created_at: habit.createdAt,
  }
}

// ---------- Errors ----------

/** Throws a Supabase error so queued writes can fail as one unit. */
export function must<T extends { error: { message: string; code?: string } | null }>(result: T): T {
  if (result.error) throw result.error
  return result
}

export function describeDbError(error: unknown, context: 'load' | 'save'): string {
  const message =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error)
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''

  if (code === 'PGRST205' || code === '42P01' || /could not find the table/i.test(message)) {
    return "The database tables don't exist yet. Run supabase/schema.sql in your Supabase SQL editor."
  }
  if (/fetch|network/i.test(message)) {
    return context === 'load'
      ? "Can't reach the server to load your data. Check your connection."
      : "Can't reach the server, so your last change wasn't saved. Check your connection."
  }
  return context === 'load'
    ? `Couldn't load your data: ${message}`
    : `Your last change couldn't be saved: ${message}`
}

// ---------- Loading ----------

const PAGE_SIZE = 1000

/** Supabase returns at most 1000 rows per request, so page through big tables. */
async function selectAll<Row>(table: string, orderBy: string, ascending: boolean): Promise<Row[]> {
  const client = requireSupabase()
  const rows: Row[] = []

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .order(orderBy, { ascending })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as Row[]))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

export async function fetchTrackerState(): Promise<AppState> {
  const [projectRows, sessionRows, activeResult] = await Promise.all([
    selectAll<ProjectRow>('projects', 'created_at', false),
    selectAll<SessionRow>('sessions', 'started_at', true),
    requireSupabase().from('active_sessions').select('*').maybeSingle<ActiveSessionRow>(),
  ])
  if (activeResult.error) throw activeResult.error

  const active = activeResult.data
  return {
    projects: projectRows.map(projectFromRow),
    sessions: sessionRows.map(sessionFromRow),
    activeSession: active ? { projectId: active.project_id, startedAt: active.started_at } : null,
  }
}

export async function fetchHabits(): Promise<Habit[]> {
  const rows = await selectAll<HabitRow>('habits', 'created_at', false)
  return rows.map(habitFromRow)
}
