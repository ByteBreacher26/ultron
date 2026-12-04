-- ULTRON Supabase Schema (7 tables, RLS enabled for service_role only)

create extension if not exists "pgcrypto";

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  due_at timestamptz,
  done boolean not null default false,
  source text not null default 'manual'
);

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  tool text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.action_log (
  id uuid primary key default gen_random_uuid(),
  tool text not null,
  input jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  caller text not null,
  started_at timestamptz not null default now(),
  duration_s integer not null default 0,
  summary text,
  intent text,
  raw jsonb not null default '{}'::jsonb
);

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  bot_id text,
  status text not null default 'idle',
  transcript text,
  summary text,
  action_items jsonb not null default '[]'::jsonb
);

create table if not exists public.watchlist (
  id uuid primary key default gen_random_uuid(),
  ticker text not null,
  exchange text not null default 'NSE'
);

-- Enable Row Level Security on all tables
alter table public.memories enable row level security;
alter table public.tasks enable row level security;
alter table public.approvals enable row level security;
alter table public.action_log enable row level security;
alter table public.calls enable row level security;
alter table public.meetings enable row level security;
alter table public.watchlist enable row level security;

-- Restrict access to service_role only (server routes use SUPABASE_SERVICE_ROLE_KEY)
create policy "service_role_only_memories" on public.memories for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "service_role_only_tasks" on public.tasks for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "service_role_only_approvals" on public.approvals for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "service_role_only_action_log" on public.action_log for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "service_role_only_calls" on public.calls for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "service_role_only_meetings" on public.meetings for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "service_role_only_watchlist" on public.watchlist for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
