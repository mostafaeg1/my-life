import { useCallback, useEffect, useState } from 'react'
import type { AuthError, User } from '@supabase/supabase-js'
import { requireSupabase, setRememberMe, supabase } from '../lib/supabase'

export interface Account {
  id: string
  name: string
  email: string
}

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in'

export interface AuthResult {
  error: string | null
  /** Supabase's error code, e.g. 'email_not_confirmed'. */
  code?: string
}

export interface SignUpResult extends AuthResult {
  /** True when Supabase wants the user to click the link in their inbox before signing in. */
  needsConfirmation: boolean
}

function toAccount(user: User): Account {
  const metadata = user.user_metadata ?? {}
  const email = user.email ?? ''
  const name = String(metadata.name ?? metadata.full_name ?? '').trim() || email.split('@')[0]
  return { id: user.id, name, email }
}

/** Where Supabase sends people back to after email links and Google sign-in. */
function redirectUrl() {
  return window.location.origin
}

export function friendlyAuthError(error: AuthError | Error | null | undefined): string | null {
  if (!error) return null
  const code = 'code' in error ? error.code : undefined

  switch (code) {
    case 'invalid_credentials':
      return 'Wrong email or password.'
    case 'email_not_confirmed':
      return 'Confirm your email first. Check your inbox for the link we sent.'
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Sign in instead.'
    case 'weak_password':
      return 'Choose a stronger password.'
    case 'email_address_invalid':
      return 'Enter a valid email address.'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many attempts. Wait a minute and try again.'
    case 'same_password':
      return 'Your new password must be different from the old one.'
    default:
      break
  }

  if (/fetch|network/i.test(error.message)) {
    return "Can't reach the server. Check your connection and try again."
  }
  return error.message || 'Something went wrong. Try again.'
}

export function useAuth() {
  const [status, setStatus] = useState<AuthStatus>(supabase ? 'loading' : 'signed-out')
  const [account, setAccount] = useState<Account | null>(null)
  const [isRecovery, setIsRecovery] = useState(false)

  useEffect(() => {
    if (!supabase) return

    let ignore = false

    supabase.auth.getSession().then(({ data }) => {
      if (ignore) return
      const user = data.session?.user
      setAccount(user ? toAccount(user) : null)
      setStatus(user ? 'signed-in' : 'signed-out')
    })

    // Supabase warns against awaiting its own calls inside this callback, so only set state here.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setIsRecovery(true)
      if (event === 'SIGNED_OUT') setIsRecovery(false)
      const user = session?.user
      setAccount(user ? toAccount(user) : null)
      setStatus(user ? 'signed-in' : 'signed-out')
    })

    return () => {
      ignore = true
      data.subscription.unsubscribe()
    }
  }, [])

  const signUp = useCallback(
    async (name: string, email: string, password: string): Promise<SignUpResult> => {
      setRememberMe(true)
      const { data, error } = await requireSupabase().auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() }, emailRedirectTo: redirectUrl() },
      })

      if (error) return { error: friendlyAuthError(error), needsConfirmation: false }

      // With email confirmation on, Supabase hides whether an email is taken by returning a
      // user with no identities instead of an error.
      if (data.user && data.user.identities?.length === 0) {
        return {
          error: 'An account with this email already exists. Sign in instead.',
          needsConfirmation: false,
        }
      }

      return { error: null, needsConfirmation: !data.session }
    },
    [],
  )

  const signIn = useCallback(
    async (email: string, password: string, remember: boolean): Promise<AuthResult> => {
      setRememberMe(remember)
      const { error } = await requireSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      return { error: friendlyAuthError(error), code: error?.code }
    },
    [],
  )

  const resendConfirmation = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await requireSupabase().auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: redirectUrl() },
    })
    return { error: friendlyAuthError(error) }
  }, [])

  const sendPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectUrl(),
    })
    return { error: friendlyAuthError(error) }
  }, [])

  const updatePassword = useCallback(async (password: string): Promise<AuthResult> => {
    const { error } = await requireSupabase().auth.updateUser({ password })
    if (!error) setIsRecovery(false)
    return { error: friendlyAuthError(error) }
  }, [])

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    setRememberMe(true)
    const { error } = await requireSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectUrl() },
    })
    return { error: friendlyAuthError(error) }
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await requireSupabase().auth.signOut()
    // Even if the server call fails (e.g. offline), drop the local session.
    if (error) await requireSupabase().auth.signOut({ scope: 'local' })
  }, [])

  return {
    status,
    account,
    isRecovery,
    signUp,
    signIn,
    resendConfirmation,
    sendPasswordReset,
    updatePassword,
    signInWithGoogle,
    signOut,
  }
}
