import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { listPushSubscriptions } from "@/lib/integrations/memory";
import { pushConfigured, sendWebPush } from "@/lib/push";

export async function POST() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  if (!pushConfigured()) {
    return NextResponse.json(
      { ok: false, error: "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured" },
      { status: 400 },
    );
  }

  const { items } = await listPushSubscriptions();
  if (items.length === 0) {
    return NextResponse.json(
      { ok: false, error: "No push subscriptions saved yet. Click 'Enable phone notifications' first." },
      { status: 400 },
    );
  }

  let sent = 0;
  for (const sub of items) {
    const res = await sendWebPush(sub, {
      title: "ULTRON Test",
      body: "Phone notifications are working!",
      url: "/tasks",
    });
    if (res.ok) sent++;
  }

  return NextResponse.json({ ok: sent > 0, sent, total: items.length });
}
