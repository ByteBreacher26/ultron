import "server-only";
import type { ChatApprovalItem } from "@/lib/chat-engine";
import { hasEnv } from "./status";
import type { IntegrationMode } from "@/lib/types";

export interface TelegramSettings {
  telegramPushEnabled: boolean;
  telegramVoiceReplies: boolean;
  paused: boolean;
}

export interface PendingTelegramApproval extends ChatApprovalItem {
  id: string;
  chatId: string;
  createdAt: number;
}

const DEFAULT_SETTINGS: TelegramSettings = {
  telegramPushEnabled: true,
  telegramVoiceReplies: false,
  paused: false,
};

let settingsState: TelegramSettings = { ...DEFAULT_SETTINGS };
const pendingApprovals = new Map<string, PendingTelegramApproval>();
const editingApprovalByChat = new Map<string, string>();
const chatHistories = new Map<string, Array<{ role: "you" | "ultron"; text: string }>>();

export function telegramMode(): IntegrationMode {
  return hasEnv("TELEGRAM_BOT_TOKEN", "TELEGRAM_ALLOWED_CHAT_ID", "TELEGRAM_WEBHOOK_SECRET")
    ? "live"
    : "demo";
}

export function getTelegramConfig() {
  return {
    botToken: process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "",
    allowedChatId: process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim() ?? "",
    webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "",
  };
}

export function getTelegramSettings(): TelegramSettings {
  return { ...settingsState };
}

export function updateTelegramSettings(patch: Partial<TelegramSettings>): TelegramSettings {
  settingsState = { ...settingsState, ...patch };
  return { ...settingsState };
}

export function toggleTelegramPaused(): boolean {
  settingsState.paused = !settingsState.paused;
  return settingsState.paused;
}

export function getTelegramHistory(chatId: string) {
  return chatHistories.get(chatId) ?? [];
}

export function appendTelegramHistory(chatId: string, role: "you" | "ultron", text: string) {
  const list = chatHistories.get(chatId) ?? [];
  list.push({ role, text });
  chatHistories.set(chatId, list.slice(-16));
}

export function storePendingTelegramApproval(chatId: string, approval: ChatApprovalItem): string {
  const id = Math.random().toString(36).slice(2, 10);
  pendingApprovals.set(id, {
    ...approval,
    id,
    chatId,
    createdAt: Date.now(),
  });
  return id;
}

export function getPendingTelegramApproval(id: string): PendingTelegramApproval | undefined {
  return pendingApprovals.get(id);
}

export function deletePendingTelegramApproval(id: string) {
  pendingApprovals.delete(id);
}

export function setEditingTelegramApproval(chatId: string, approvalId: string | null) {
  if (approvalId) {
    editingApprovalByChat.set(chatId, approvalId);
  } else {
    editingApprovalByChat.delete(chatId);
  }
}

export function getEditingTelegramApproval(chatId: string): string | undefined {
  return editingApprovalByChat.get(chatId);
}

export function escapeTelegramMarkdownV2(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

export function splitTelegramMessage(text: string, maxLen = 3500): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf("\n", maxLen);
    if (splitIdx < maxLen * 0.5) {
      splitIdx = remaining.lastIndexOf(" ", maxLen);
    }
    if (splitIdx < maxLen * 0.3) {
      splitIdx = maxLen;
    }
    chunks.push(remaining.slice(0, splitIdx).trimEnd());
    remaining = remaining.slice(splitIdx).trimStart();
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

async function callTelegramApi<T = Record<string, unknown>>(
  method: string,
  body: Record<string, unknown> | FormData,
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const { botToken } = getTelegramConfig();
  if (!botToken) {
    return { ok: false, description: "TELEGRAM_BOT_TOKEN missing" };
  }
  const isForm = body instanceof FormData;
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
  });
  return (await res.json()) as { ok: boolean; result?: T; description?: string };
}

export async function sendTelegramChatAction(chatId: string, action: "typing" = "typing") {
  return callTelegramApi("sendChatAction", { chat_id: chatId, action });
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  options?: {
    replyMarkup?: Record<string, unknown>;
    useMarkdown?: boolean;
  },
) {
  const chunks = splitTelegramMessage(text, 3500);
  const results = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const isLast = i === chunks.length - 1;
    const replyMarkup = isLast ? options?.replyMarkup : undefined;

    if (options?.useMarkdown !== false) {
      const mdRes = await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: escapeTelegramMarkdownV2(chunk),
        parse_mode: "MarkdownV2",
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      if (mdRes.ok) {
        results.push(mdRes);
        continue;
      }
    }

    const plainRes = await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: chunk,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    results.push(plainRes);
  }
  return results[results.length - 1] ?? { ok: false };
}

export async function sendTelegramVoice(chatId: string, audioBuffer: ArrayBuffer, filename = "reply.mp3") {
  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("voice", new Blob([audioBuffer], { type: "audio/mpeg" }), filename);
  const res = await callTelegramApi("sendVoice", form);
  if (res.ok) return res;

  // Fallback to sendAudio if sendVoice rejects MP3
  const audioForm = new FormData();
  audioForm.append("chat_id", chatId);
  audioForm.append("audio", new Blob([audioBuffer], { type: "audio/mpeg" }), filename);
  return callTelegramApi("sendAudio", audioForm);
}

export async function answerTelegramCallbackQuery(callbackQueryId: string, text?: string) {
  return callTelegramApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

export async function editTelegramMessageReplyMarkup(
  chatId: string,
  messageId: number,
  replyMarkup?: Record<string, unknown>,
) {
  return callTelegramApi("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: replyMarkup ?? { inline_keyboard: [] },
  });
}

export async function getTelegramFile(fileId: string): Promise<{ filePath: string; fileSize?: number } | null> {
  const res = await callTelegramApi<{ file_path?: string; file_size?: number }>("getFile", {
    file_id: fileId,
  });
  if (!res.ok || !res.result?.file_path) return null;
  return { filePath: res.result.file_path, fileSize: res.result.file_size };
}

export async function downloadTelegramFile(filePath: string): Promise<Buffer | null> {
  const { botToken } = getTelegramConfig();
  if (!botToken) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

export async function sendTelegramPush(title: string, body: string): Promise<boolean> {
  const { allowedChatId } = getTelegramConfig();
  if (telegramMode() !== "live" || !allowedChatId) return false;
  if (!settingsState.telegramPushEnabled) return false;
  const res = await sendTelegramMessage(allowedChatId, `${title}\n\n${body}`);
  return Boolean(res.ok);
}
