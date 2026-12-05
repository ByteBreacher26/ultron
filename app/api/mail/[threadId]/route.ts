import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getGmail, GMAIL_NOT_CONNECTED_MSG, isGmailScopeError } from "@/lib/integrations/gmail";
import { summarizeThreadWithAi } from "@/lib/mail-ai";

export async function GET(_req: NextRequest, context: { params: Promise<{ threadId: string }> }) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const { threadId } = await context.params;
  const { session } = guard;
  const gmail = getGmail(session?.accessToken, session?.refreshToken);

  try {
    const thread = await gmail.getThread(threadId);
    if (!thread) {
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }
    const summary = await summarizeThreadWithAi(thread);
    return NextResponse.json({
      mode: gmail.mode,
      thread,
      summary,
    });
  } catch (err) {
    if (isGmailScopeError(err)) {
      return NextResponse.json({ error: GMAIL_NOT_CONNECTED_MSG, needsConnect: true }, { status: 403 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to load thread" }, { status: 500 });
  }
}
