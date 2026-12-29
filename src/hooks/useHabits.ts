import { useCallback } from 'react'
import { HABIT_COLORS } from '../constants/projectColors'
import { fetchHabits, habitToRow, must } from '../lib/db'
import { importLocalHabits } from '../lib/localImport'
import { requireSupabase } from '../lib/supabase'
import type { Habit } from '../types'
import { useCloudState } from './useCloudState'

const EMPTY_HABITS: Habit[] = []

function createId() {
  return crypto.randomUUID()
}

/** "Don't break the chain" habits for one signed-in user, stored in Supabase. */
export function useHabits(userId: string) {
  const loader = useCallback(async () => {
    const remote = await fetchHabits()
    if (!remote.length) return (await importLocalHabits(userId)) ?? remote
    return remote
  }, [userId])

  const { state: habits, stateRef, status, syncError, dismissSyncError, commit, sync, reload } =
    useCloudState<Habit[]>(EMPTY_HABITS, loader)

  const addHabit = useCallback(
    (name: string, labels: string[] = []) => {
      const trimmed = name.trim()
      if (!trimmed) return false

      const current = stateRef.current
      if (current.some((habit) => habit.name.toLowerCase() === trimmed.toLowerCase())) return false

      const habit: Habit = {
        id: createId(),
        name: trimmed,
        color: HABIT_COLORS[current.length % HABIT_COLORS.length],
        createdAt: new Date().toISOString(),
        completedDates: [],
        labels,
      }

      commit([habit, ...current])
      sync(async () => must(await requireSupabase().from('habits').insert(habitToRow(habit, userId))))
      return true
    },
    [stateRef, commit, sync, userId],
  )

  const deleteHabit = useCallback(
    (habitId: string) => {
      commit(stateRef.current.filter((habit) => habit.id !== habitId))
      sync(async () => must(await requireSupabase().from('habits').delete().eq('id', habitId)))
    },
    [stateRef, commit, sync],
  )

  const toggleDate = useCallback(
    (habitId: string, dateKey: string) => {
      const habit = stateRef.current.find((item) => item.id === habitId)
      if (!habit) return

      const completedDates = habit.completedDates.includes(dateKey)
        ? habit.completedDates.filter((date) => date !== dateKey)
        : [...habit.completedDates, dateKey]

      commit(stateRef.current.map((item) => (item.id === habitId ? { ...item, completedDates } : item)))
      sync(async () =>
        must(
          await requireSupabase()
            .from('habits')
            .update({ completed_dates: completedDates })
            .eq('id', habitId),
        ),
      )
    },
    [stateRef, commit, sync],
  )

  const updateHabit = useCallback(
    (habitId: string, updates: Pick<Habit, 'name' | 'color' | 'labels'>) => {
      const trimmed = updates.name.trim()
      if (!trimmed) return false

      const current = stateRef.current
      const duplicate = current.some(
        (habit) => habit.id !== habitId && habit.name.toLowerCase() === trimmed.toLowerCase(),
      )
      if (duplicate) return false

      const changes = { name: trimmed, color: updates.color, labels: updates.labels }
      commit(current.map((habit) => (habit.id === habitId ? { ...habit, ...changes } : habit)))
      sync(async () => must(await requireSupabase().from('habits').update(changes).eq('id', habitId)))
      return true
    },
    [stateRef, commit, sync],
  )

  return {
    status,
    syncError,
    dismissSyncError,
    reload,
    habits,
    addHabit,
    deleteHabit,
    toggleDate,
    updateHabit,
  }
}
