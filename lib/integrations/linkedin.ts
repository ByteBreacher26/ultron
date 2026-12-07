import "server-only";
import { createClient } from "@supabase/supabase-js";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { createGeminiClient, getGeminiModel } from "@/lib/integrations/gemini";
import { getNotesAdapter } from "@/lib/integrations/notes";

export interface LinkedInTokenPayload {
  accessToken: string;
  sub: string;
  name: string;
  expiresAt: number;
}

export interface LinkedInStatus {
  connected: boolean;
  mode: "live" | "demo";
  name?: string;
  sub?: string;
  expiresAt?: number;
}

const memoryStore = new Map<string, string>();

function getTokenKey(): string {
  const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase() || "demo";
  return `linkedin:${allowed}`;
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export function isLinkedInConfigured(): boolean {
  return Boolean(
    process.env.LINKEDIN_CLIENT_ID?.trim() &&
      process.env.LINKEDIN_CLIENT_SECRET?.trim(),
  );
}

export function getLinkedInRedirectUri(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") || "http://localhost:3000";
  return `${base}/api/linkedin/callback`;
}

export async function saveLinkedInToken(payload: LinkedInTokenPayload): Promise<void> {
  const key = getTokenKey();
  const encrypted = encryptToken(JSON.stringify(payload));
  const supabase = getSupabaseAdmin();

  if (supabase) {
    const { error } = await supabase.from("auth_tokens").upsert(
      {
        email: key,
        encrypted_refresh_token: encrypted,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "email" },
    );
    if (!error) return;
  }

  memoryStore.set(key, encrypted);
}

export async function getLinkedInToken(): Promise<LinkedInTokenPayload | null> {
  const key = getTokenKey();
  let encrypted: string | undefined;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("auth_tokens")
        .select("encrypted_refresh_token")
        .eq("email", key)
        .maybeSingle();
      if (!error && data?.encrypted_refresh_token) {
        encrypted = data.encrypted_refresh_token;
      }
    } catch {
      // Fall back to memoryStore
    }
  }

  if (!encrypted) {
    encrypted = memoryStore.get(key);
  }
  if (!encrypted) return null;

  const decrypted = decryptToken(encrypted);
  if (!decrypted) return null;

  try {
    const parsed = JSON.parse(decrypted) as LinkedInTokenPayload;
    if (!parsed.accessToken || !parsed.sub) return null;
    if (parsed.expiresAt && Date.now() >= parsed.expiresAt) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function deleteLinkedInToken(): Promise<void> {
  const key = getTokenKey();
  memoryStore.delete(key);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      await supabase.from("auth_tokens").delete().eq("email", key);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function getLinkedInStatus(): Promise<LinkedInStatus> {
  const mode = isLinkedInConfigured() ? "live" : "demo";
  const token = await getLinkedInToken();
  if (!token) {
    return { connected: false, mode };
  }
  return {
    connected: true,
    mode,
    name: token.name,
    sub: token.sub,
    expiresAt: token.expiresAt,
  };
}

export async function draftLinkedInPost(
  topic: string,
  noteId?: string,
): Promise<{ mode: "live" | "demo"; draft: string; noteTitle?: string }> {
  let noteContext = "";
  let noteTitle: string | undefined;

  if (noteId) {
    try {
      const notes = getNotesAdapter();
      const allNotes = await notes.listNotes();
      const note = allNotes.find((n) => n.id === noteId);
      if (note) {
        noteTitle = note.title;
        noteContext = `\n\nReference Smart Note ("${note.title}"):\n${note.body}`;
      }
    } catch {
      // Ignore note lookup failures
    }
  }

  const ai = createGeminiClient();
  if (!ai) {
    const demoDraft = [
      `${topic}`,
      noteTitle ? `\nKey takeaway from "${noteTitle}":` : "",
      "\nHere are 3 practical lessons I've been thinking about lately:",
      "1. Start with clarity before scaling execution.",
      "2. Build systems that compound over time.",
      "3. Share the process, not just the outcome.",
      "\nWhat's your take on this?",
      "\n#CreatorEconomy #BuildInPublic #Productivity",
    ]
      .filter(Boolean)
      .join("\n");

    return { mode: "demo", draft: demoDraft, noteTitle };
  }

  const prompt = [
    "Write a high-engagement, ready-to-post LinkedIn post.",
    `Topic: ${topic}`,
    noteContext,
    "",
    "Guidelines:",
    "- Strong 1-2 line hook at the top",
    "- Short, scannable paragraphs or bullet points",
    "- Authentic creator voice, no fluff or corporate jargon",
    "- End with a concise question to spark comments",
    "- Include 3-5 relevant hashtags at the bottom",
    "- Return ONLY the post text, ready to publish.",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await ai.models.generateContent({
    model: getGeminiModel(),
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  });

  const draft = res.text?.trim() || `Thoughts on ${topic} — what's your perspective?`;
  return { mode: "live", draft, noteTitle };
}

export async function publishLinkedInPost(text: string): Promise<{
  mode: "live" | "demo";
  published: boolean;
  postId?: string;
  message: string;
}> {
  if (!isLinkedInConfigured()) {
    return {
      mode: "demo",
      published: true,
      postId: `demo-urn:li:share:${Date.now()}`,
      message: "Demo mode: LinkedIn post simulated (add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET for live publishing).",
    };
  }

  const token = await getLinkedInToken();
  if (!token) {
    return {
      mode: "demo",
      published: false,
      message: "LinkedIn is not connected. Connect your LinkedIn account in Settings first.",
    };
  }

  const res = await fetch("https://api.linkedin.com/v2/ugcPosts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: `urn:li:person:${token.sub}`,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text },
          shareMediaCategory: "NONE",
        },
      },
      visibility: {
        "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LinkedIn publish failed (${res.status}): ${errText || res.statusText}`);
  }

  const postId = res.headers.get("x-restli-id") ?? undefined;
  return {
    mode: "live",
    published: true,
    postId,
    message: "Published to LinkedIn.",
  };
}
