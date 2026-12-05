-- Encrypted Google OAuth refresh tokens for background/Telegram/cron access.
-- Only accessible via service_role (RLS enabled with no public policies).

CREATE TABLE IF NOT EXISTS public.auth_tokens (
  email text PRIMARY KEY,
  encrypted_refresh_token text NOT NULL,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.auth_tokens ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.auth_tokens TO service_role;
