import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anonKey)
export const isGoogleSignInEnabled = import.meta.env.VITE_ENABLE_GOOGLE_SIGNIN === 'true'

const REMEMBER_KEY = 'project-time-tracker-remember'

/** "Remember me" decides whether the sign-in survives closing the browser. */
export function setRememberMe(remember: boolean) {
  try {
    localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0')
  } catch {
    // Storage unavailable; Supabase falls back to its in-memory session.
  }
}

/** True once someone has signed in or signed up in this browser, to open on Sign in. */
export function hasSignedInBefore() {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== null
  } catch {
    return false
  }
}

function shouldRemember() {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * Keeps Supabase's session in localStorage when "Remember me" is on, otherwise in
 * sessionStorage so it ends with the tab.
 */
const authStorage = {
  getItem(key: string) {
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem(key: string, value: string) {
    try {
      if (shouldRemember()) {
        localStorage.setItem(key, value)
        sessionStorage.removeItem(key)
      } else {
        sessionStorage.setItem(key, value)
        localStorage.removeItem(key)
      }
    } catch {
      // Ignore; the session still lives in memory for this tab.
    }
  },
  removeItem(key: string) {
    try {
      localStorage.removeItem(key)
      sessionStorage.removeItem(key)
    } catch {
      // Nothing to remove.
    }
  },
}

/** Null when the Supabase keys are missing, so the app can explain what to set up. */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        storage: authStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}
