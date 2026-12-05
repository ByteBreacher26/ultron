import "server-only";
import { createClient } from "@supabase/supabase-js";
import { google } from "googleapis";
import { NextResponse } from "next/server";
import { auth, isGoogleAuthConfigured } from "@/auth";
import { decryptToken } from "@/lib/crypto";

export interface SessionInfo {
  mode: "live" | "demo";
  email?: string;
  accessToken?: string;
  refreshToken?: string;
}

/**
 * Enforces ALLOWED_EMAIL session when Google OAuth is configured.
 * When OAuth env vars are missing, cleanly allows DEMO mode.
 */
export async function requireSessionOrDemo(): Promise<
  { ok: true; session: SessionInfo } | { ok: false; response: NextResponse }
> {
  if (!isGoogleAuthConfigured()) {
    return { ok: true, session: { mode: "demo" } };
  }

  const session = (await auth()) as
    | { user?: { email?: string | null }; accessToken?: string; encryptedRefreshToken?: string }
    | null;

  const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
  const email = session?.user?.email?.toLowerCase();

  if (!session || (allowed && email !== allowed)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized — please sign in with ALLOWED_EMAIL." }, { status: 401 }),
    };
  }

  return {
    ok: true,
    session: {
      mode: "live",
      email: email ?? undefined,
      accessToken: session.accessToken,
      refreshToken: session.encryptedRefreshToken ? decryptToken(session.encryptedRefreshToken) ?? undefined : undefined,
    },
  };
}

export function createGoogleOAuthClient(accessToken?: string, refreshToken?: string) {
  const oauth2 = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
  );
  oauth2.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  return oauth2;
}

/**
 * Reads and decrypts the stored Google OAuth refresh token for ALLOWED_EMAIL
 * from `public.auth_tokens` for background jobs (Telegram, cron).
 */
export async function getStoredGoogleRefreshToken(): Promise<string | undefined> {
  const allowedEmail = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!allowedEmail || !supabaseUrl || !supabaseKey) {
    return undefined;
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });
    const { data, error } = await supabase
      .from("auth_tokens")
      .select("encrypted_refresh_token")
      .eq("email", allowedEmail)
      .maybeSingle();

    if (error || !data?.encrypted_refresh_token) {
      return undefined;
    }

    return decryptToken(data.encrypted_refresh_token) ?? undefined;
  } catch {
    return undefined;
  }
}
