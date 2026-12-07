import "server-only";
import { google } from "googleapis";
import { createGoogleOAuthClient } from "@/lib/auth-guard";
import type { IntegrationMode } from "@/lib/types";
import {
  DEMO_THREADS,
  demoClassify,
  type MailMessage,
  type MailThreadDetail,
  type MailThreadSummary,
} from "./mocks/gmail";

export const GMAIL_NOT_CONNECTED_MSG = "Connect Gmail in Settings";

export interface DraftResult {
  ok: boolean;
  mode: IntegrationMode;
  draftId?: string;
  threadId: string;
  to: string;
  subject: string;
  body: string;
  gmailUrl: string;
  error?: string;
}

export interface GmailAdapter {
  mode: IntegrationMode;
  listUnread(opts?: { since?: string; max?: number }): Promise<MailThreadSummary[]>;
  searchMail(query: string, max?: number): Promise<MailThreadSummary[]>;
  getThread(threadId: string): Promise<MailThreadDetail | null>;
  createDraft(input: {
    threadId: string;
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
    references?: string;
  }): Promise<DraftResult>;
  createNewDraft(input: {
    to: string;
    subject: string;
    body: string;
  }): Promise<DraftResult>;
}

/**
 * Strip HTML tags, images, tracking links, quoted replies, and common signatures.
 */
export function cleanEmailBody(raw: string): string {
  let text = raw
    // Remove style/script blocks
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    // Remove images and tracking pixels
    .replace(/<img[^>]*>/gi, "")
    // Replace links with just their visible text (stripping tracking URLs)
    .replace(/<a\b[^>]*>(.*?)<\/a>/gi, "$1")
    // Convert block breaks to newlines
    .replace(/<(br|p|div|li|tr)[^>]*>/gi, "\n")
    // Strip remaining HTML tags
    .replace(/<[^>]+>/g, "")
    // Decode common entities
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"');

  // Remove bare tracking URLs
  text = text.replace(/https?:\/\/\S*(?:utm_|trk|click|track|pixel)\S*/gi, "[link]");

  // Remove quoted reply blocks ("On ... wrote:" or lines starting with ">")
  const lines = text.split(/\r?\n/);
  const cleaned: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^On .+ wrote:$/i.test(trimmed)) break;
    if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(trimmed)) break;
    if (trimmed === "--" || trimmed === "—") break; // signature delimiter
    if (trimmed.startsWith(">")) continue;
    cleaned.push(line);
  }

  return cleaned
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeBase64Url(data?: string | null): string {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
}

function extractBodyFromPayload(payload: {
  mimeType?: string | null;
  body?: { data?: string | null } | null;
  parts?: Array<{
    mimeType?: string | null;
    body?: { data?: string | null } | null;
    parts?: unknown[];
  }> | null;
}): string {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.parts && Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === "text/plain" && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractBodyFromPayload(part as typeof payload);
      if (nested) return nested;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  return "";
}

function getHeader(headers: Array<{ name?: string | null; value?: string | null }> | undefined, name: string): string {
  if (!headers) return "";
  const found = headers.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return found?.value ?? "";
}

const mock: GmailAdapter = {
  mode: "demo",
  async listUnread({ max = 20 } = {}) {
    return DEMO_THREADS.slice(0, max).map((t) => {
      const last = t.messages[t.messages.length - 1];
      return {
        threadId: t.threadId,
        subject: t.subject,
        from: last.from,
        date: last.date,
        snippet: last.snippet,
        unread: last.unread,
        messageCount: t.messages.length,
        category: demoClassify(t.subject, last.from),
      };
    });
  },
  async searchMail(query, max = 10) {
    const q = query.toLowerCase();
    return DEMO_THREADS.filter((t) => {
      const last = t.messages[t.messages.length - 1];
      return (
        t.subject.toLowerCase().includes(q) ||
        last.from.toLowerCase().includes(q) ||
        last.snippet.toLowerCase().includes(q) ||
        last.body.toLowerCase().includes(q)
      );
    })
      .slice(0, max)
      .map((t) => {
        const last = t.messages[t.messages.length - 1];
        return {
          threadId: t.threadId,
          subject: t.subject,
          from: last.from,
          date: last.date,
          snippet: last.snippet,
          unread: last.unread,
          messageCount: t.messages.length,
          category: demoClassify(t.subject, last.from),
        };
      });
  },
  async getThread(threadId) {
    const found = DEMO_THREADS.find((t) => t.threadId === threadId);
    if (!found) return null;
    return {
      ...found,
      messages: found.messages.slice(-6).map((m) => ({
        ...m,
        body: cleanEmailBody(m.body),
      })),
    };
  },
  async createDraft({ threadId, to, subject, body }) {
    const draftId = `demo-draft-${Date.now()}`;
    return {
      ok: true,
      mode: "demo",
      draftId,
      threadId,
      to,
      subject: subject.startsWith("Re:") ? subject : `Re: ${subject}`,
      body,
      gmailUrl: `https://mail.google.com/mail/u/0/#drafts`,
    };
  },
  async createNewDraft({ to, subject, body }) {
    const draftId = `demo-draft-${Date.now()}`;
    return {
      ok: true,
      mode: "demo",
      draftId,
      threadId: "",
      to,
      subject,
      body,
      gmailUrl: `https://mail.google.com/mail/u/0/#drafts`,
    };
  },
};

export function isGmailScopeError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: number })?.code;
  return (
    code === 403 ||
    code === 401 ||
    /insufficient|permission|scope|unauthorized|invalid_grant/i.test(msg)
  );
}

export function getGmail(accessToken?: string, refreshToken?: string): GmailAdapter {
  if (!accessToken && !refreshToken) return mock;

  const auth = createGoogleOAuthClient(accessToken, refreshToken);
  const gmail = google.gmail({ version: "v1", auth });

  async function hydrateSummaries(threadIds: string[]): Promise<MailThreadSummary[]> {
    const results = await Promise.all(
      threadIds.map(async (id) => {
        const res = await gmail.users.threads.get({
          userId: "me",
          id,
          format: "metadata",
          metadataHeaders: ["From", "Subject", "Date"],
        });
        const msgs = res.data.messages ?? [];
        const last = msgs[msgs.length - 1];
        const headers = last?.payload?.headers;
        const subject = getHeader(headers, "Subject") || "(No subject)";
        const from = getHeader(headers, "From") || "Unknown";
        const date = getHeader(headers, "Date") || new Date().toISOString();
        const unread = msgs.some((m) => m.labelIds?.includes("UNREAD"));
        return {
          threadId: id,
          subject,
          from,
          date,
          snippet: last?.snippet ?? "",
          unread,
          messageCount: msgs.length,
          category: demoClassify(subject, from),
        } satisfies MailThreadSummary;
      }),
    );
    return results;
  }

  return {
    mode: "live",
    async listUnread({ since, max = 20 } = {}) {
      const qParts = ["is:unread"];
      if (since) qParts.push(`after:${since}`);
      const res = await gmail.users.threads.list({
        userId: "me",
        q: qParts.join(" "),
        maxResults: Math.min(max, 25),
      });
      const ids = (res.data.threads ?? []).map((t) => t.id).filter((id): id is string => Boolean(id));
      if (ids.length === 0) return [];
      return hydrateSummaries(ids);
    },
    async searchMail(query, max = 10) {
      const res = await gmail.users.threads.list({
        userId: "me",
        q: query,
        maxResults: Math.min(max, 10),
      });
      const ids = (res.data.threads ?? []).map((t) => t.id).filter((id): id is string => Boolean(id));
      if (ids.length === 0) return [];
      return hydrateSummaries(ids);
    },
    async getThread(threadId) {
      const res = await gmail.users.threads.get({
        userId: "me",
        id: threadId,
        format: "full",
      });
      const rawMsgs = (res.data.messages ?? []).slice(-6);
      if (rawMsgs.length === 0) return null;

      const messages: MailMessage[] = rawMsgs.map((m) => {
        const headers = m.payload?.headers;
        const rawBody = extractBodyFromPayload(m.payload ?? {});
        return {
          id: m.id ?? "",
          threadId,
          from: getHeader(headers, "From"),
          to: getHeader(headers, "To"),
          subject: getHeader(headers, "Subject") || "(No subject)",
          date: getHeader(headers, "Date"),
          snippet: m.snippet ?? "",
          body: cleanEmailBody(rawBody || m.snippet || ""),
          messageIdHeader: getHeader(headers, "Message-ID") || undefined,
          referencesHeader: getHeader(headers, "References") || undefined,
          unread: Boolean(m.labelIds?.includes("UNREAD")),
        };
      });

      return {
        threadId,
        subject: messages[0]?.subject ?? "(No subject)",
        messages,
      };
    },
    async createDraft({ threadId, to, subject, body, inReplyTo, references }) {
      const replySubject = subject.startsWith("Re:") ? subject : `Re: ${subject}`;
      const headerLines = [
        `To: ${to}`,
        `Subject: ${replySubject}`,
        "Content-Type: text/plain; charset=utf-8",
        "MIME-Version: 1.0",
      ];
      if (inReplyTo) headerLines.push(`In-Reply-To: ${inReplyTo}`);
      if (references) headerLines.push(`References: ${references}`);

      const rawMessage = `${headerLines.join("\r\n")}\r\n\r\n${body}`;
      const encoded = Buffer.from(rawMessage, "utf-8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

      const res = await gmail.users.drafts.create({
        userId: "me",
        requestBody: {
          message: {
            threadId,
            raw: encoded,
          },
        },
      });

      const draftId = res.data.id ?? undefined;
      return {
        ok: true,
        mode: "live",
        draftId,
        threadId,
        to,
        subject: replySubject,
        body,
        gmailUrl: `https://mail.google.com/mail/u/0/#drafts/${threadId}`,
      };
    },
    async createNewDraft({ to, subject, body }) {
      const headerLines = [
        `To: ${to}`,
        `Subject: ${subject}`,
        "Content-Type: text/plain; charset=utf-8",
        "MIME-Version: 1.0",
      ];

      const rawMessage = `${headerLines.join("\r\n")}\r\n\r\n${body}`;
      const encoded = Buffer.from(rawMessage, "utf-8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

      const res = await gmail.users.drafts.create({
        userId: "me",
        requestBody: {
          message: {
            raw: encoded,
          },
        },
      });

      const draftId = res.data.id ?? undefined;
      const threadId = res.data.message?.threadId ?? "";
      return {
        ok: true,
        mode: "live",
        draftId,
        threadId,
        to,
        subject,
        body,
        gmailUrl: `https://mail.google.com/mail/u/0/#drafts`,
      };
    },
  };
}
