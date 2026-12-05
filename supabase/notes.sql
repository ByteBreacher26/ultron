-- ULTRON Smart Notes Schema (RLS enabled for service_role, 'simple' FTS for English + Hindi/Hinglish)

create extension if not exists "pgcrypto";

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled note',
  body text not null default '',
  summary text not null default '',
  kind text not null default 'idea',
  tags text[] not null default '{}',
  action_items jsonb not null default '[]'::jsonb,
  pinned boolean not null default false,
  source text not null default 'manual',
  source_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- GIN full-text index using 'simple' dictionary so Hindi/Hinglish words are preserved and searchable
create index if not exists notes_fts_idx
  on public.notes
  using gin (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(body, '')));

create index if not exists notes_deleted_at_idx on public.notes (deleted_at);
create index if not exists notes_updated_at_idx on public.notes (updated_at desc);

-- Auto-update updated_at on row modification
create or replace function public.set_notes_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_notes_updated_at on public.notes;
create trigger trg_notes_updated_at
  before update on public.notes
  for each row
  execute function public.set_notes_updated_at();

-- Enable Row Level Security and restrict to service_role
alter table public.notes enable row level security;

drop policy if exists "service_role_only_notes" on public.notes;
create policy "service_role_only_notes"
  on public.notes
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

grant all on table public.notes to service_role;
