import { NextResponse } from "next/server";
import {
  generateDailyBriefing,
  getBriefingsSettings,
  sendBriefingPush,
} from "@/lib/briefings";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getBriefingsSettings();
  if (!settings.briefingEnabled) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const { note, skipped } = await generateDailyBriefing();
  let pushSent = 0;
  if (!skipped) {
    const push = await sendBriefingPush(
      "☀️ Your briefing is ready",
      note.summary || "Tap to play today's morning briefing.",
      "/core",
    );
    pushSent = push.sent;
  }

  return NextResponse.json({ ok: true, skipped, noteId: note.id, pushSent });
}
