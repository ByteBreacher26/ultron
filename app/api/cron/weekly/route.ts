import { NextResponse } from "next/server";
import { getStoredGoogleRefreshToken } from "@/lib/auth-guard";
import { generateWeeklyReview, getBriefingsSettings } from "@/lib/briefings";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getBriefingsSettings();
  if (!settings.weeklyEnabled) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const refreshToken = await getStoredGoogleRefreshToken();
  const { note, skipped } = await generateWeeklyReview({ refreshToken });
  return NextResponse.json({ ok: true, skipped, noteId: note.id });
}
