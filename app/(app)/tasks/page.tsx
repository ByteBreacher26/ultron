import { Suspense } from "react";
import { connection } from "next/server";
import { TasksView } from "@/components/views/TasksView";
import { summarize } from "@/lib/indicators";
import { getCalendar } from "@/lib/integrations/calendar";
import { getCalls } from "@/lib/integrations/calls";
import { getMarket } from "@/lib/integrations/market";
import { getYouTube } from "@/lib/integrations/youtube";
import { seedWatchlist } from "@/lib/seeds";
import { fmtTime, isTodayIST } from "@/lib/time";

async function TasksContent() {
  await connection();
  const now = new Date();
  const [events, yt, calls, moves] = await Promise.all([
    getCalendar().listEvents({ from: now, to: new Date(now.getTime() + 86400000) }),
    getYouTube().getOverview(),
    getCalls().getCallLog(),
    Promise.all(
      seedWatchlist().map(async (w) => ({
        ticker: w.ticker,
        pct: summarize((await getMarket().getSnapshot(w.ticker, w.exchange)).candles).changePct,
      })),
    ),
  ]);
  const last28 = yt.daily.slice(-28);
  const scheduled = yt.videos.find((v) => v.status === "scheduled");

  return (
    <TasksView
      briefing={{
        events: events.filter((e) => isTodayIST(e.start)).map((e) => ({ title: e.title, time: fmtTime(e.start) })),
        views28: last28.reduce((a, d) => a + d.views, 0),
        subsGained28: last28.reduce((a, d) => a + d.subscribersGained, 0),
        scheduledVideo: scheduled ? { title: scheduled.title, time: fmtTime(scheduled.publishedAt) } : undefined,
        missedCalls: calls.filter((c) => c.missed).length,
        brandCalls: calls.filter((c) => c.intent === "Brand deal").length,
        moves,
      }}
    />
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <TasksContent />
    </Suspense>
  );
}
