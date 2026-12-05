import { NextResponse } from "next/server";
import { executeApprovalDecision } from "@/lib/approvals";
import { getStoredGoogleRefreshToken } from "@/lib/auth-guard";
import { generateDailyBriefing } from "@/lib/briefings";
import { runChatTurn, friendlyGeminiError } from "@/lib/chat-engine";
import { askDocumentWithGemini } from "@/lib/documents-ai";
import { getDocumentsAdapter, normalizeDocumentMime } from "@/lib/integrations/documents";
import { elevenLabsMode, synthesizeSpeech, transcribeAudio } from "@/lib/integrations/elevenlabs";
import { listMemories, listTasks } from "@/lib/integrations/memory";
import { getNotesAdapter } from "@/lib/integrations/notes";
import {
  answerTelegramCallbackQuery,
  appendTelegramHistory,
  deletePendingTelegramApproval,
  downloadTelegramFile,
  editTelegramMessageReplyMarkup,
  getEditingTelegramApproval,
  getPendingTelegramApproval,
  getTelegramConfig,
  getTelegramFile,
  getTelegramHistory,
  getTelegramSettings,
  sendTelegramChatAction,
  sendTelegramMessage,
  sendTelegramVoice,
  setEditingTelegramApproval,
  storePendingTelegramApproval,
  toggleTelegramPaused,
} from "@/lib/integrations/telegram";

interface TelegramUser {
  id: number;
}

interface TelegramChat {
  id: number;
}

interface TelegramPhotoSize {
  file_id: string;
  file_size?: number;
}

interface TelegramDocument {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

interface TelegramVoice {
  file_id: string;
  mime_type?: string;
  duration?: number;
}

interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
  caption?: string;
  voice?: TelegramVoice;
  photo?: TelegramPhotoSize[];
  document?: TelegramDocument;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

function isAllowedChat(chatId: number | string | undefined, allowedChatId: string): boolean {
  if (!allowedChatId || chatId === undefined) return false;
  return String(chatId) === allowedChatId;
}

async function replyWithTextAndOptionalVoice(chatId: string, text: string) {
  await sendTelegramMessage(chatId, text);
  const settings = getTelegramSettings();
  if (settings.telegramVoiceReplies && elevenLabsMode() === "live") {
    try {
      const ttsRes = await synthesizeSpeech(text.slice(0, 1500));
      if (ttsRes.ok) {
        const buf = await ttsRes.arrayBuffer();
        await sendTelegramVoice(chatId, buf);
      }
    } catch (err) {
      console.error("[telegram TTS error]", err);
    }
  }
}

async function runAndReplyChatTurn(chatId: string, userText: string) {
  const settings = getTelegramSettings();
  const [memRes, taskRes, refreshToken] = await Promise.all([
    listMemories(),
    listTasks(),
    getStoredGoogleRefreshToken(),
  ]);
  const history = getTelegramHistory(chatId);

  const outcome = await runChatTurn({
    message: userText,
    history,
    memories: memRes.items,
    tasks: taskRes.items,
    refreshToken,
    paused: settings.paused,
    longTermMemory: true,
  });

  appendTelegramHistory(chatId, "you", userText);
  appendTelegramHistory(chatId, "ultron", outcome.text);

  await replyWithTextAndOptionalVoice(chatId, outcome.text);

  for (const approval of outcome.approvals) {
    const approvalId = storePendingTelegramApproval(chatId, approval);
    await sendTelegramMessage(chatId, `Approval required: ${approval.summary}`, {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: "✅ Approve", callback_data: `approve:${approvalId}` },
            { text: "✏️ Edit", callback_data: `edit:${approvalId}` },
            { text: "❌ Cancel", callback_data: `cancel:${approvalId}` },
          ],
        ],
      },
    });
  }
}

async function handleShortcut(chatId: string, text: string): Promise<boolean> {
  const trimmed = text.trim();

  if (trimmed.startsWith("/note ")) {
    const noteText = trimmed.slice(6).trim();
    if (!noteText) {
      await sendTelegramMessage(chatId, "Usage: /note <text>");
      return true;
    }
    const notes = getNotesAdapter();
    const firstLine = noteText.split("\n")[0].slice(0, 80);
    await notes.createNote({
      title: firstLine || "Telegram Note",
      body: noteText,
      kind: "general",
      tags: ["telegram"],
    });
    await sendTelegramMessage(chatId, `Saved note: "${firstLine}"`);
    return true;
  }

  if (trimmed === "/tasks") {
    const { items } = await listTasks();
    const open = items.filter((t) => !t.done);
    if (open.length === 0) {
      await sendTelegramMessage(chatId, "No open tasks right now.");
      return true;
    }
    const lines = open.slice(0, 15).map((t, i) => `${i + 1}. ${t.title}${t.dueAt ? ` (due ${t.dueAt})` : ""}`);
    await sendTelegramMessage(chatId, `Open tasks:\n${lines.join("\n")}`);
    return true;
  }

  if (trimmed === "/briefing") {
    const refreshToken = await getStoredGoogleRefreshToken();
    const briefing = await generateDailyBriefing({ refreshToken });
    await sendTelegramMessage(chatId, briefing.note.body);
    return true;
  }

  if (trimmed === "/pause") {
    const paused = toggleTelegramPaused();
    await sendTelegramMessage(
      chatId,
      paused ? "Ultron is now PAUSED." : "Ultron is now ACTIVE.",
    );
    return true;
  }

  return false;
}

async function handleCallbackQuery(query: TelegramCallbackQuery, allowedChatId: string) {
  const chatId = query.message?.chat.id;
  if (!isAllowedChat(chatId, allowedChatId) && !isAllowedChat(query.from?.id, allowedChatId)) {
    return;
  }
  const chatIdStr = String(chatId ?? query.from.id);
  const data = query.data ?? "";
  const [action, approvalId] = data.split(":");
  if (!action || !approvalId) {
    await answerTelegramCallbackQuery(query.id, "Invalid action.");
    return;
  }

  const pending = getPendingTelegramApproval(approvalId);
  if (!pending || pending.chatId !== chatIdStr) {
    await answerTelegramCallbackQuery(query.id, "Approval expired or not found.");
    return;
  }

  if (action === "edit") {
    setEditingTelegramApproval(chatIdStr, approvalId);
    await answerTelegramCallbackQuery(query.id, "Send your updated text.");
    await sendTelegramMessage(
      chatIdStr,
      `Editing "${pending.summary}". Reply with your updated instruction or text:`,
    );
    return;
  }

  if (action !== "approve" && action !== "cancel") {
    await answerTelegramCallbackQuery(query.id, "Unknown action.");
    return;
  }

  const decision = action === "approve" ? "approved" : "cancelled";
  const outcome = await executeApprovalDecision({
    tool: pending.tool,
    decision,
    payload: pending.payload,
    paused: getTelegramSettings().paused,
  });

  deletePendingTelegramApproval(approvalId);
  await answerTelegramCallbackQuery(query.id, decision === "approved" ? "Approved" : "Cancelled");

  if (query.message?.message_id) {
    await editTelegramMessageReplyMarkup(chatIdStr, query.message.message_id, { inline_keyboard: [] });
  }

  if (!outcome.ok) {
    await sendTelegramMessage(chatIdStr, `Failed: ${outcome.error}`);
    return;
  }

  await sendTelegramMessage(
    chatIdStr,
    decision === "approved"
      ? `✅ Executed: ${pending.summary}`
      : `❌ Cancelled: ${pending.summary}`,
  );
}

async function handleMediaMessage(chatId: string, msg: TelegramMessage) {
  let fileId: string | undefined;
  let filename = "telegram-upload";
  let rawMime = "application/octet-stream";

  if (msg.document) {
    fileId = msg.document.file_id;
    filename = msg.document.file_name || "document.pdf";
    rawMime = msg.document.mime_type || "application/pdf";
  } else if (msg.photo && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    fileId = largest.file_id;
    filename = `photo-${Date.now()}.jpg`;
    rawMime = "image/jpeg";
  }

  if (!fileId) return;

  const fileMeta = await getTelegramFile(fileId);
  if (!fileMeta) {
    await sendTelegramMessage(chatId, "Could not fetch file metadata from Telegram.");
    return;
  }
  const bytes = await downloadTelegramFile(fileMeta.filePath);
  if (!bytes) {
    await sendTelegramMessage(chatId, "Could not download file from Telegram.");
    return;
  }

  const mime = normalizeDocumentMime(rawMime, filename);
  const docs = getDocumentsAdapter();
  const saved = await docs.uploadDocument({
    name: filename,
    mime,
    bytes,
  });

  const caption = msg.caption?.trim();
  if (caption) {
    const answer = await askDocumentWithGemini(saved, caption);
    await sendTelegramMessage(chatId, answer.answer);
  } else {
    await sendTelegramMessage(chatId, `Saved "${saved.name}" to Documents.`);
  }
}

export async function POST(req: Request) {
  const { allowedChatId, webhookSecret } = getTelegramConfig();
  const headerSecret = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!webhookSecret || headerSecret !== webhookSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    if (update.callback_query) {
      await handleCallbackQuery(update.callback_query, allowedChatId);
      return NextResponse.json({ ok: true });
    }

    const msg = update.message;
    if (!msg || !isAllowedChat(msg.chat?.id, allowedChatId)) {
      return NextResponse.json({ ok: true });
    }

    const chatId = String(msg.chat.id);
    await sendTelegramChatAction(chatId, "typing");

    if (msg.voice) {
      const fileMeta = await getTelegramFile(msg.voice.file_id);
      if (!fileMeta) {
        await sendTelegramMessage(chatId, "Could not fetch voice file from Telegram.");
        return NextResponse.json({ ok: true });
      }
      const bytes = await downloadTelegramFile(fileMeta.filePath);
      if (!bytes) {
        await sendTelegramMessage(chatId, "Could not download voice file from Telegram.");
        return NextResponse.json({ ok: true });
      }
      const blob = new Blob([new Uint8Array(bytes)], { type: msg.voice.mime_type || "audio/ogg" });
      const { text } = await transcribeAudio(blob);
      const transcript = text.trim();
      if (!transcript) {
        await sendTelegramMessage(chatId, "Could not transcribe voice message.");
        return NextResponse.json({ ok: true });
      }
      const handled = await handleShortcut(chatId, transcript);
      if (!handled) {
        await runAndReplyChatTurn(chatId, transcript);
      }
      return NextResponse.json({ ok: true });
    }

    if (msg.document || (msg.photo && msg.photo.length > 0)) {
      await handleMediaMessage(chatId, msg);
      return NextResponse.json({ ok: true });
    }

    const text = msg.text?.trim();
    if (!text) {
      return NextResponse.json({ ok: true });
    }

    const editingId = getEditingTelegramApproval(chatId);
    if (editingId) {
      setEditingTelegramApproval(chatId, null);
      const pending = getPendingTelegramApproval(editingId);
      if (pending) {
        deletePendingTelegramApproval(editingId);
        await runAndReplyChatTurn(
          chatId,
          `Update the previous "${pending.summary}" request with: ${text}`,
        );
        return NextResponse.json({ ok: true });
      }
    }

    const handled = await handleShortcut(chatId, text);
    if (!handled) {
      await runAndReplyChatTurn(chatId, text);
    }
  } catch (err) {
    const info = friendlyGeminiError(err);
    console.error("[/api/telegram error]", info.message);
  }

  return NextResponse.json({ ok: true });
}
