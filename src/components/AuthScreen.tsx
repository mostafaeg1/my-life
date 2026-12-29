import { useState, type FormEvent, type ReactNode } from 'react'
import type { AuthResult, SignUpResult } from '../hooks/useAuth'
import { isGoogleSignInEnabled } from '../lib/supabase'
import { Logo } from './Logo'

export type AuthMode = 'sign-in' | 'sign-up' | 'check-email' | 'forgot' | 'reset-sent' | 'new-password'

export interface AuthActions {
  onSignIn: (email: string, password: string, remember: boolean) => Promise<AuthResult>
  onSignUp: (name: string, email: string, password: string) => Promise<SignUpResult>
  onResendConfirmation: (email: string) => Promise<AuthResult>
  onSendPasswordReset: (email: string) => Promise<AuthResult>
  onUpdatePassword: (password: string) => Promise<AuthResult>
  onGoogle: () => Promise<AuthResult>
}

interface AuthScreenProps extends AuthActions {
  initialMode: AuthMode
}

interface FormProps extends AuthActions {
  email: string
  onEmailChange: (email: string) => void
  onModeChange: (mode: AuthMode) => void
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8
const MONTH_LABEL = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

function PasswordField({
  id,
  value,
  placeholder,
  autoComplete,
  invalid,
  describedBy,
  onChange,
}: {
  id: string
  value: string
  placeholder: string
  autoComplete: string
  invalid: boolean
  describedBy?: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="auth-password">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        className="auth-input"
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="auth-password-toggle"
        aria-pressed={visible}
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}

function GoogleButton({ onGoogle, onError }: { onGoogle: AuthActions['onGoogle']; onError: (message: string) => void }) {
  const [pending, setPending] = useState(false)

  if (!isGoogleSignInEnabled) {
    return (
      <button type="button" className="auth-button auth-button-secondary" disabled title="Google sign-in is coming soon">
        Continue with Google
        <span className="auth-soon">Soon</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      className="auth-button auth-button-secondary"
      disabled={pending}
      onClick={async () => {
        setPending(true)
        const { error } = await onGoogle()
        // On success the browser leaves for Google, so only failures come back here.
        if (error) {
          onError(error)
          setPending(false)
        }
      }}
    >
      {pending ? 'Opening Google…' : 'Continue with Google'}
    </button>
  )
}

function Divider() {
  return (
    <div className="auth-divider" aria-hidden="true">
      <span />
      or
      <span />
    </div>
  )
}

function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p className="auth-error" role="alert">
      {children}
    </p>
  )
}

function EmailField({
  id = 'auth-email',
  label = 'Email',
  value,
  placeholder = 'you@example.com',
  invalid,
  describedBy,
  onChange,
  children,
}: {
  id?: string
  label?: string
  value: string
  placeholder?: string
  invalid?: boolean
  describedBy?: string
  onChange: (value: string) => void
  children?: ReactNode
}) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="email"
        className="auth-input"
        placeholder={placeholder}
        autoComplete="email"
        value={value}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {children}
    </div>
  )
}

function SignInForm({ email, onEmailChange, onModeChange, onSignIn, onResendConfirmation, onGoogle }: FormProps) {
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const [resent, setResent] = useState(false)
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return

    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter the email you signed up with.')
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }

    setPending(true)
    const result = await onSignIn(email, password, remember)
    // On success the app replaces this screen, so only failures need handling.
    if (result.error) {
      setError(result.error)
      setNeedsConfirmation(result.code === 'email_not_confirmed')
      setResent(false)
      setPending(false)
    }
  }

  async function handleResend() {
    const { error: resendError } = await onResendConfirmation(email)
    if (resendError) setError(resendError)
    else setResent(true)
  }

  function clearError() {
    setError('')
    setNeedsConfirmation(false)
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <div className="auth-heading">
        <h1>Welcome back</h1>
        <p>Sign in to pick up where you left off.</p>
      </div>

      <div className="auth-fields">
        <EmailField
          value={email}
          onChange={(value) => {
            onEmailChange(value)
            clearError()
          }}
        />
        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <PasswordField
            id="auth-password"
            value={password}
            placeholder="Your password"
            autoComplete="current-password"
            invalid={false}
            onChange={(value) => {
              setPassword(value)
              clearError()
            }}
          />
        </div>
        <div className="auth-row">
          <label className="auth-checkbox">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            Remember me
          </label>
          <button type="button" className="auth-link" onClick={() => onModeChange('forgot')}>
            Forgot password?
          </button>
        </div>
      </div>

      {error ? (
        <ErrorMessage>
          {error}{' '}
          {needsConfirmation ? (
            resent ? (
              <span className="auth-inline-success">Sent again. Check your inbox.</span>
            ) : (
              <button type="button" className="auth-link" onClick={handleResend}>
                Resend the link
              </button>
            )
          ) : null}
        </ErrorMessage>
      ) : null}

      <div className="auth-actions">
        <button type="submit" className="auth-button auth-button-primary" disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'}
        </button>
        <Divider />
        <GoogleButton onGoogle={onGoogle} onError={setError} />
        <p className="auth-switch">
          New here?{' '}
          <button type="button" className="auth-link" onClick={() => onModeChange('sign-up')}>
            Create an account
          </button>
        </p>
      </div>
    </form>
  )
}

function SignUpForm({ email, onEmailChange, onModeChange, onSignUp, onGoogle }: FormProps) {
  const [name, setName] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const passwordTooShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH
  const emailsMatch = confirmEmail.trim().toLowerCase() === email.trim().toLowerCase()
  const showEmailMatch = confirmEmail.trim().length > 0

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return

    if (!name.trim()) {
      setError('Enter your name.')
      return
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    if (!confirmEmail.trim()) {
      setError('Type your email again to confirm it.')
      return
    }
    if (!emailsMatch) {
      setError("The two emails don't match. Check them for typos.")
      return
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`)
      return
    }

    setPending(true)
    const result = await onSignUp(name, email, password)
    if (result.error) {
      setError(result.error)
      setPending(false)
    } else if (result.needsConfirmation) {
      onModeChange('check-email')
    }
    // Otherwise Supabase signed the user straight in and the app replaces this screen.
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <div className="auth-heading">
        <h1>Create your account</h1>
        <p>Start tracking your time and building habits.</p>
      </div>

      <div className="auth-fields">
        <div className="auth-field">
          <label htmlFor="auth-name">Your name</label>
          <input
            id="auth-name"
            type="text"
            dir="auto"
            className="auth-input"
            placeholder="First name"
            autoComplete="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setError('')
            }}
          />
        </div>
        <EmailField
          value={email}
          onChange={(value) => {
            onEmailChange(value)
            setError('')
          }}
        />
        <EmailField
            id="auth-confirm-email"
            label="Confirm email"
            placeholder="Type your email again"
            value={confirmEmail}
            invalid={showEmailMatch && !emailsMatch}
            describedBy={showEmailMatch ? 'auth-confirm-email-status' : undefined}
            onChange={(value) => {
              setConfirmEmail(value)
              setError('')
            }}
          >
          {showEmailMatch ? (
            <span
              id="auth-confirm-email-status"
              className={`auth-hint ${emailsMatch ? 'is-success' : 'is-warning'}`}
              aria-live="polite"
            >
              {emailsMatch ? '✓ Emails match' : "Emails don't match"}
            </span>
          ) : null}
        </EmailField>
        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <PasswordField
            id="auth-password"
            value={password}
            placeholder="Create a password"
            autoComplete="new-password"
            invalid={passwordTooShort}
            describedBy="auth-password-hint"
            onChange={(value) => {
              setPassword(value)
              setError('')
            }}
          />
          <span id="auth-password-hint" className={`auth-hint ${passwordTooShort ? 'is-warning' : ''}`}>
            Use at least {MIN_PASSWORD_LENGTH} characters.
          </span>
        </div>
      </div>

      {error ? <ErrorMessage>{error}</ErrorMessage> : null}

      <div className="auth-actions">
        <button type="submit" className="auth-button auth-button-primary" disabled={pending}>
          {pending ? 'Creating account…' : 'Create account'}
        </button>
        <Divider />
        <GoogleButton onGoogle={onGoogle} onError={setError} />
        <p className="auth-switch">
          Already have an account?{' '}
          <button type="button" className="auth-link" onClick={() => onModeChange('sign-in')}>
            Sign in
          </button>
        </p>
      </div>
    </form>
  )
}

/** Shown after sign-up (confirmation link) and after asking for a password reset. */
function CheckEmail({
  email,
  kind,
  onModeChange,
  onResend,
}: {
  email: string
  kind: 'confirm' | 'reset'
  onModeChange: (mode: AuthMode) => void
  onResend: (email: string) => Promise<AuthResult>
}) {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function handleResend() {
    setStatus('sending')
    setError('')
    const result = await onResend(email)
    if (result.error) {
      setError(result.error)
      setStatus('idle')
    } else {
      setStatus('sent')
    }
  }

  return (
    <div className="auth-form">
      <div className="auth-heading">
        <span className="auth-mail-icon" aria-hidden="true">
          ✉
        </span>
        <h1>Check your inbox</h1>
        <p>
          {kind === 'confirm' ? 'We sent a confirmation link to ' : 'We sent a password reset link to '}
          <strong className="auth-email-highlight">{email.trim()}</strong>.{' '}
          {kind === 'confirm'
            ? 'Click it to finish creating your account.'
            : 'Click it to choose a new password.'}
        </p>
      </div>

      <p className="auth-note">Can't find it? Check your spam folder, or send it again.</p>

      {error ? <ErrorMessage>{error}</ErrorMessage> : null}

      <div className="auth-actions">
        <button
          type="button"
          className="auth-button auth-button-secondary"
          disabled={status !== 'idle'}
          onClick={handleResend}
        >
          {status === 'sending' ? 'Sending…' : status === 'sent' ? '✓ Sent again' : 'Resend email'}
        </button>
        <p className="auth-switch">
          {kind === 'confirm' ? 'Wrong email? ' : 'Remembered it? '}
          <button
            type="button"
            className="auth-link"
            onClick={() => onModeChange(kind === 'confirm' ? 'sign-up' : 'sign-in')}
          >
            {kind === 'confirm' ? 'Go back' : 'Back to sign in'}
          </button>
        </p>
      </div>
    </div>
  )
}

function ForgotPasswordForm({ email, onEmailChange, onModeChange, onSendPasswordReset }: FormProps) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return

    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter the email you signed up with.')
      return
    }

    setPending(true)
    const result = await onSendPasswordReset(email)
    setPending(false)
    if (result.error) setError(result.error)
    else onModeChange('reset-sent')
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <div className="auth-heading">
        <h1>Reset your password</h1>
        <p>Enter your email and we'll send you a link to choose a new one.</p>
      </div>

      <div className="auth-fields">
        <EmailField
          value={email}
          onChange={(value) => {
            onEmailChange(value)
            setError('')
          }}
        />
      </div>

      {error ? <ErrorMessage>{error}</ErrorMessage> : null}

      <div className="auth-actions">
        <button type="submit" className="auth-button auth-button-primary" disabled={pending}>
          {pending ? 'Sending…' : 'Send reset link'}
        </button>
        <p className="auth-switch">
          Remembered it?{' '}
          <button type="button" className="auth-link" onClick={() => onModeChange('sign-in')}>
            Back to sign in
          </button>
        </p>
      </div>
    </form>
  )
}

function NewPasswordForm({ onUpdatePassword }: Pick<AuthActions, 'onUpdatePassword'>) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const passwordTooShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`)
      return
    }
    if (password !== confirm) {
      setError("The two passwords don't match.")
      return
    }

    setPending(true)
    const result = await onUpdatePassword(password)
    // On success the app opens, so only failures come back here.
    if (result.error) {
      setError(result.error)
      setPending(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <div className="auth-heading">
        <h1>Choose a new password</h1>
        <p>You'll use it the next time you sign in.</p>
      </div>

      <div className="auth-fields">
        <div className="auth-field">
          <label htmlFor="auth-new-password">New password</label>
          <PasswordField
            id="auth-new-password"
            value={password}
            placeholder="Create a password"
            autoComplete="new-password"
            invalid={passwordTooShort}
            describedBy="auth-new-password-hint"
            onChange={(value) => {
              setPassword(value)
              setError('')
            }}
          />
          <span id="auth-new-password-hint" className={`auth-hint ${passwordTooShort ? 'is-warning' : ''}`}>
            Use at least {MIN_PASSWORD_LENGTH} characters.
          </span>
        </div>
        <div className="auth-field">
          <label htmlFor="auth-confirm-password">Confirm new password</label>
          <PasswordField
            id="auth-confirm-password"
            value={confirm}
            placeholder="Type it again"
            autoComplete="new-password"
            invalid={confirm.length > 0 && confirm !== password}
            onChange={(value) => {
              setConfirm(value)
              setError('')
            }}
          />
        </div>
      </div>

      {error ? <ErrorMessage>{error}</ErrorMessage> : null}

      <div className="auth-actions">
        <button type="submit" className="auth-button auth-button-primary" disabled={pending}>
          {pending ? 'Saving…' : 'Save new password'}
        </button>
      </div>
    </form>
  )
}

/** Decorative streak calendar for the current month (sample data, not the user's). */
function ChainShowcase() {
  const today = new Date()
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  const missed = new Set([1, 5, 8])

  return (
    <div className="auth-showcase-calendar" aria-hidden="true">
      <span className="auth-showcase-caption">{MONTH_LABEL.format(today)}</span>
      <div className="auth-showcase-grid">
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1
          const state =
            day === today.getDate() ? 'today' : day < today.getDate() && !missed.has(day) ? 'done' : 'open'
          return (
            <span key={day} className={`auth-showcase-day is-${state}`}>
              {day}
            </span>
          )
        })}
      </div>
    </div>
  )
}

const SAMPLE_BARS = [
  { day: 'M', height: 36 },
  { day: 'T', height: 56 },
  { day: 'W', height: 28 },
  { day: 'T', height: 72 },
  { day: 'F', height: 48 },
  { day: 'S', height: 16 },
  { day: 'S', height: 24 },
]

/** Decorative focus-session card (sample data, not the user's). */
function FocusShowcase() {
  return (
    <div className="auth-showcase-card" aria-hidden="true">
      <div className="auth-showcase-card-top">
        <span className="auth-showcase-eyebrow">Focusing now</span>
        <span className="auth-showcase-project">
          <span className="auth-showcase-dot" />
          reading
        </span>
        <span className="auth-showcase-timer">00:18:42</span>
      </div>
      <div className="auth-showcase-bars">
        {SAMPLE_BARS.map((bar, index) => (
          <div key={index} className="auth-showcase-bar">
            <div
              className={index === SAMPLE_BARS.length - 1 ? 'is-today' : undefined}
              style={{ height: bar.height }}
            />
            <span>{bar.day}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Shown instead of the sign-in screens until the Supabase keys are set. */
export function SetupScreen() {
  return (
    <div className="auth-shell auth-shell-single">
      <main className="auth-main">
        <Logo />
        <div className="auth-center">
          <div className="auth-form">
            <div className="auth-heading">
              <h1>Connect Supabase</h1>
              <p>Accounts and your data are stored in Supabase. Add your project's keys to get started.</p>
            </div>
            <ol className="auth-steps">
              <li>
                Copy <code>.env.example</code> to <code>.env.local</code>.
              </li>
              <li>
                Fill in <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> from your Supabase
                project's API settings.
              </li>
              <li>
                Run <code>supabase/schema.sql</code> in the Supabase SQL editor.
              </li>
              <li>Restart the dev server.</li>
            </ol>
          </div>
        </div>
      </main>
    </div>
  )
}

export function AuthScreen({ initialMode, ...actions }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState('')
  const formProps: FormProps = { ...actions, email, onEmailChange: setEmail, onModeChange: setMode }
  const showsFocusPanel = mode === 'sign-up' || mode === 'check-email'

  let content: ReactNode
  switch (mode) {
    case 'sign-up':
      content = <SignUpForm key="sign-up" {...formProps} />
      break
    case 'check-email':
      content = (
        <CheckEmail
          key="check-email"
          email={email}
          kind="confirm"
          onModeChange={setMode}
          onResend={actions.onResendConfirmation}
        />
      )
      break
    case 'forgot':
      content = <ForgotPasswordForm key="forgot" {...formProps} />
      break
    case 'reset-sent':
      content = (
        <CheckEmail
          key="reset-sent"
          email={email}
          kind="reset"
          onModeChange={setMode}
          onResend={actions.onSendPasswordReset}
        />
      )
      break
    case 'new-password':
      content = <NewPasswordForm key="new-password" onUpdatePassword={actions.onUpdatePassword} />
      break
    default:
      content = <SignInForm key="sign-in" {...formProps} />
  }

  return (
    <div className="auth-shell">
      <main className="auth-main">
        <Logo />
        <div className="auth-center">{content}</div>
      </main>

      <aside className="auth-aside">
        <div className="auth-aside-copy">
          <p className="auth-aside-eyebrow">{showsFocusPanel ? 'Tracker' : 'Tracker · Habits'}</p>
          <h2>{showsFocusPanel ? 'One focus session at a time.' : "Don't break the chain."}</h2>
          <p>
            {showsFocusPanel
              ? 'Track time on anything: homework, reading, side projects.'
              : 'Mark each day you show up and watch your streak grow.'}
          </p>
        </div>
        {showsFocusPanel ? <FocusShowcase /> : <ChainShowcase />}
      </aside>
    </div>
  )
}
