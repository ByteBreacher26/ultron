import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { createClient } from "@supabase/supabase-js";
import { recordFailedSignIn } from "@/lib/backup";
import { encryptToken } from "@/lib/crypto";

export const BASE_GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/calendar.events",
];

export const UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";

export function isGoogleAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.AUTH_SECRET?.trim(),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET || "ultron-dev-secret-change-me",
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID || "demo-client-id",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "demo-client-secret",
      authorization: {
        params: {
          access_type: "offline",
          prompt: "consent",
          scope: BASE_GOOGLE_SCOPES.join(" "),
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ user }) {
      const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
      if (!allowed) return true;
      const ok = user.email?.toLowerCase() === allowed;
      if (!ok) {
        await recordFailedSignIn();
      }
      return ok;
    },
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token;
        token.expiresAt = account.expires_at;
        if (account.refresh_token) {
          const encrypted = encryptToken(account.refresh_token);
          token.encryptedRefreshToken = encrypted;

          const allowedEmail = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
          const supabaseUrl = process.env.SUPABASE_URL?.trim();
          const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
          if (allowedEmail && supabaseUrl && supabaseKey) {
            try {
              const supabase = createClient(supabaseUrl, supabaseKey, {
                auth: { persistSession: false },
              });
              await supabase.from("auth_tokens").upsert(
                {
                  email: allowedEmail,
                  encrypted_refresh_token: encrypted,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: "email" },
              );
            } catch {
              // Non-fatal: session still holds the encrypted token.
            }
          }
        }
      }
      return token;
    },
    async session({ session, token }) {
      return {
        ...session,
        accessToken: typeof token.accessToken === "string" ? token.accessToken : undefined,
        encryptedRefreshToken:
          typeof token.encryptedRefreshToken === "string" ? token.encryptedRefreshToken : undefined,
      };
    },
  },
});
