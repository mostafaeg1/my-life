-- My Life: database schema for Supabase.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- Every table is protected by row level security, so each signed-in user can only
-- read and change their own rows.

-- ---------- Projects ----------

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  color text not null,
  total_seconds integer not null default 0 check (total_seconds >= 0),
  labels text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists projects_user_id_idx on public.projects (user_id);

-- ---------- Finished focus sessions (what the dashboard is built from) ----------

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  seconds integer not null check (seconds >= 0)
);

create index if not exists sessions_user_id_idx on public.sessions (user_id);
create index if not exists sessions_project_id_idx on public.sessions (project_id);

-- ---------- The running session (at most one per user) ----------

create table if not exists public.active_sessions (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  started_at timestamptz not null
);

create index if not exists active_sessions_project_id_idx on public.active_sessions (project_id);

-- ---------- Habits ----------

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  color text not null,
  labels text[] not null default '{}',
  completed_dates date[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists habits_user_id_idx on public.habits (user_id);

-- ---------- Row level security ----------

alter table public.projects enable row level security;
alter table public.sessions enable row level security;
alter table public.active_sessions enable row level security;
alter table public.habits enable row level security;

drop policy if exists "Users manage their own projects" on public.projects;
create policy "Users manage their own projects" on public.projects
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Sessions must also point at one of the user's own projects.
drop policy if exists "Users manage their own sessions" on public.sessions;
create policy "Users manage their own sessions" on public.sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users manage their own running session" on public.active_sessions;
create policy "Users manage their own running session" on public.active_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users manage their own habits" on public.habits;
create policy "Users manage their own habits" on public.habits
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
