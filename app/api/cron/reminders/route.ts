import { NextResponse } from "next/server";
import { listDueReminders, listPushSubscriptions, markTaskReminded } from "@/lib/integrations/memory";
import { sendTelegramPush } from "@/lib/integrations/telegram";
import { pushConfigured, sendWebPush } from "@/lib/push";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const due = await listDueReminders();
  if (due.length === 0) {
    return NextResponse.json({ ok: true, due: 0, sent: 0 });
  }

  const { items: subs } = await listPushSubscriptions();
  const canPush = pushConfigured() && subs.length > 0;

  let sent = 0;
  for (const task of due) {
    const title = task.priority === 1 ? "High Priority Reminder" : "ULTRON Reminder";
    if (canPush) {
      for (const sub of subs) {
        const res = await sendWebPush(sub, {
          title,
          body: task.title,
          url: "/tasks",
        });
        if (res.ok) sent++;
      }
    }
    if (await sendTelegramPush(title, task.title)) {
      sent++;
    }
    await markTaskReminded(task.id);
  }

  return NextResponse.json({ ok: true, due: due.length, sent });
}
