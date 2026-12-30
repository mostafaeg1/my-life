# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # start Vite dev server (http://localhost:5173)
npm run build     # type-check (tsc -b) then production build via Vite
npm run lint      # run oxlint
npm run preview   # preview the production build
```

There is no test suite configured in this project. CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs `npm run lint` and `npm run build` on every pull request and every push to `main`; Netlify deploys `main` automatically and builds a preview for each PR.

## Supabase setup

Accounts and data live in Supabase. Copy `.env.example` to `.env.local` (git-ignored) and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; without them the app shows a setup screen instead of signing in. The database schema, including row level security policies, is in [supabase/schema.sql](supabase/schema.sql); run it in the Supabase SQL editor. Add the dev URL (`http://localhost:5173`) to Supabase's Auth → URL Configuration so confirmation and password-reset links come back to the app. Set `VITE_ENABLE_GOOGLE_SIGNIN=true` only after enabling the Google provider in Supabase.

## Architecture

This is a React + TypeScript app (Vite) with Supabase as its backend for auth and storage. State is split across two independent hooks rather than one global store — each owns a distinct feature area and its own tables.

- [src/hooks/useAuth.ts](src/hooks/useAuth.ts) wraps Supabase Auth (email/password sign-up with email confirmation, sign-in, password reset, optional Google). [src/lib/supabase.ts](src/lib/supabase.ts) creates the client with a storage adapter that keeps the session in `localStorage` when "Remember me" is on and in `sessionStorage` otherwise. [src/App.tsx](src/App.tsx) shows [AuthScreen](src/components/AuthScreen.tsx) until there is a session, and the new-password form while `isRecovery` is set by a reset link.
- Both data hooks are built on [src/hooks/useCloudState.ts](src/hooks/useCloudState.ts): they load once per user, apply every mutation optimistically to local state, and queue the matching Supabase writes so they run in order. A failed write shows an error banner and reloads from the server, so the UI never pretends something was saved. Row mapping and paged loading (Supabase caps responses at 1000 rows) live in [src/lib/db.ts](src/lib/db.ts).
- On a user's first load, if their account is empty, [src/lib/localImport.ts](src/lib/localImport.ts) uploads data saved by the old browser-only version (`project-time-tracker` and `project-time-tracker-habits` localStorage keys), once per browser, and deletes those keys after the upload succeeds.
- [src/hooks/useTimeTracker.ts](src/hooks/useTimeTracker.ts) is the source of truth for time-tracking state (`projects`, `sessions`, `active_sessions` tables). It owns `AppState` (`projects` + `activeSession` + `sessions`) and exposes all mutations (`addProject`, `deleteProject`, `updateProject`, `startSession`, `stopSession`, `cancelSession`, `getProject`). `stopSession` both increments the project's `totalSeconds` and appends a `SessionRecord` (project id, start/end, duration) to `sessions` — the latter is what the dashboard charts are built from; a running total alone can't answer "how much time over the last week/month/year."
- [src/hooks/useHabits.ts](src/hooks/useHabits.ts) is the source of truth for the "don't break the chain" habit tracker (`habits` table, with `completed_dates` as a `date[]` column). It owns `Habit[]` (name, color, labels, `completedDates: string[]` of `YYYY-MM-DD` keys) and exposes `addHabit`, `deleteHabit`, `toggleDate`, `updateHabit`. Completion is stored as a flat list of date keys rather than a nested per-day structure — streaks are derived from it on read via [src/utils/habitDates.ts](src/utils/habitDates.ts) (`getCurrentStreak`, `getLongestStreak`, `buildChainWeeks`), not stored.
- [src/App.tsx](src/App.tsx) is the sole consumer of both data hooks (in `MainApp`, keyed by user id) and switches between pages (`tracker` / `habits`) via local `view` state — there is no router; it's a single-page app with in-memory view switching. It also owns transient UI-only state that isn't persisted: `selectedProjectId`, `editingProjectId`, and a `setInterval`-driven `liveElapsedSeconds` ticker used to render the live timer for the running session.
- Timers are not persisted as ticking state — a session only records elapsed time when `stopSession` is called, computed from the difference between `Date.now()` and `activeSession.startedAt` (an ISO string). The live-updating display during an active session is purely derived UI state in `App.tsx`, recomputed every second via `elapsedSecondsSince` in [src/utils/time.ts](src/utils/time.ts).
- Only one project can have an active session at a time (`AppState.activeSession` is a single nullable object, stored as one `active_sessions` row per user), so a running timer carries over between devices.
- New projects and new habits are both auto-assigned a color from the same fixed palette in [src/constants/projectColors.ts](src/constants/projectColors.ts), cycling by current item count within their own list.
- [src/components/Dashboard.tsx](src/components/Dashboard.tsx) buckets `sessions` by day (week/month range) or month (year range) via [src/utils/dashboardData.ts](src/utils/dashboardData.ts), then folds all but the top 7 projects by time into an "Other" series before handing data to [src/components/DashboardChart.tsx](src/components/DashboardChart.tsx) — a hand-rolled SVG stacked bar chart (no charting dependency). Segment colors reuse each project's own `color` rather than a generated palette, so identity stays consistent with the sidebar/project list.
- [src/components/HabitChain.tsx](src/components/HabitChain.tsx) renders the GitHub-contributions-style calendar grid (26 weeks, Sun–Sat columns) used for the "don't break the chain" view; clicking any non-future day toggles that date directly through `useHabits`' `toggleDate`.
