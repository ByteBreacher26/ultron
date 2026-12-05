import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getGmail, GMAIL_NOT_CONNECTED_MSG, isGmailScopeError } from "@/lib/integrations/gmail";

export async function GET(req: NextRequest) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const { session } = guard;
  const gmail = getGmail(session?.accessToken, session?.refreshToken);
  const q = req.nextUrl.searchParams.get("q")?.trim();

  try {
    const items = q ? await gmail.searchMail(q, 10) : await gmail.listUnread({ max: 20 });
    return NextResponse.json({
      mode: gmail.mode,
      items,
      unreadCount: items.filter((i) => i.unread).length,
    });
  } catch (err) {
    if (isGmailScopeError(err)) {
      return NextResponse.json({ mode: gmail.mode, items: [], unreadCount: 0, needsConnect: true, error: GMAIL_NOT_CONNECTED_MSG }, { status: 200 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to load mail" }, { status: 500 });
  }
}
