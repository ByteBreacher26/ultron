-- ULTRON Ask Your Documents Schema & Private Storage Bucket

create extension if not exists "pgcrypto";

-- Private Supabase Storage bucket "documents" (no public access)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  20971520, -- 20 MB
  array[
    'application/pdf',
    'text/plain',
    'text/markdown',
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do nothing;

-- Documents metadata table
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mime text not null,
  size_bytes int not null,
  storage_path text,
  pages int,
  gemini_file_uri text,
  gemini_file_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists documents_created_at_idx on public.documents (created_at desc);

-- Enable Row Level Security and restrict to service_role
alter table public.documents enable row level security;

drop policy if exists "service_role_only_documents" on public.documents;
create policy "service_role_only_documents"
  on public.documents
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

grant all on table public.documents to service_role;
