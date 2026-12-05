import { NextResponse } from "next/server";
import { getBriefingsSettings, sendBriefingPush } from "@/lib/briefings";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getBriefingsSettings();
  if (!settings.recapEnabled) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const push = await sendBriefingPush(
    "🌙 Evening Recap",
    "Ready for your 3-question voice journal?",
    "/core?recap=1",
  );

  return NextResponse.json({ ok: true, pushSent: push.sent });
}
