-- Semantic search schema for Notes and Memories (pgvector 768-d)
-- Run in Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Notes embedding column & HNSW index
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS embedding vector(768);

CREATE INDEX IF NOT EXISTS notes_embedding_hnsw_idx
  ON notes
  USING hnsw (embedding vector_cosine_ops);

-- 2. Memories embedding column & HNSW index
ALTER TABLE memories
  ADD COLUMN IF NOT EXISTS embedding vector(768);

CREATE INDEX IF NOT EXISTS memories_embedding_hnsw_idx
  ON memories
  USING hnsw (embedding vector_cosine_ops);

-- 3. Semantic match RPC for notes
CREATE OR REPLACE FUNCTION match_notes(
  query_embedding vector(768),
  match_count int DEFAULT 8
)
RETURNS TABLE (
  id uuid,
  title text,
  summary text,
  body text,
  kind text,
  tags text[],
  pinned boolean,
  updated_at timestamptz,
  similarity float
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    n.id,
    n.title,
    n.summary,
    n.body,
    n.kind,
    n.tags,
    n.pinned,
    n.updated_at,
    1 - (n.embedding <=> query_embedding) AS similarity
  FROM notes n
  WHERE n.deleted_at IS NULL
    AND n.embedding IS NOT NULL
  ORDER BY n.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 4. Semantic match RPC for memories
CREATE OR REPLACE FUNCTION match_memories(
  query_embedding vector(768),
  match_count int DEFAULT 10
)
RETURNS TABLE (
  id uuid,
  key text,
  value text,
  created_at timestamptz,
  similarity float
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.id,
    m.key,
    m.value,
    m.created_at,
    1 - (m.embedding <=> query_embedding) AS similarity
  FROM memories m
  WHERE m.embedding IS NOT NULL
  ORDER BY m.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 5. Service role grants
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE memories TO service_role;
GRANT EXECUTE ON FUNCTION match_notes(vector(768), int) TO service_role;
GRANT EXECUTE ON FUNCTION match_memories(vector(768), int) TO service_role;
