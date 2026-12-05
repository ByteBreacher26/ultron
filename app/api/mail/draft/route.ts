import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getGmail, GMAIL_NOT_CONNECTED_MSG, isGmailScopeError } from "@/lib/integrations/gmail";
import { generateReplyDraftWithAi } from "@/lib/mail-ai";

const DraftSchema = z.object({
  threadId: z.string().min(1),
  instructions: z.string().min(1),
  tone: z.enum(["friendly", "formal", "short", "negotiate"]).default("friendly"),
  bodyOverride: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const parsed = DraftSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { threadId, instructions, tone, bodyOverride } = parsed.data;
  const { session } = guard;
  const gmail = getGmail(session?.accessToken, session?.refreshToken);

  try {
    const thread = await gmail.getThread(threadId);
    if (!thread) {
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }
    const last = thread.messages[thread.messages.length - 1];
    const body = bodyOverride?.trim() || (await generateReplyDraftWithAi(thread, instructions, tone));
    const draft = await gmail.createDraft({
      threadId,
      to: last.from,
      subject: thread.subject,
      body,
      inReplyTo: last.messageIdHeader,
      references: last.referencesHeader
        ? `${last.referencesHeader} ${last.messageIdHeader ?? ""}`.trim()
        : last.messageIdHeader,
    });
    return NextResponse.json(draft);
  } catch (err) {
    if (isGmailScopeError(err)) {
      return NextResponse.json({ error: GMAIL_NOT_CONNECTED_MSG, needsConnect: true }, { status: 403 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to create draft" }, { status: 500 });
  }
}
