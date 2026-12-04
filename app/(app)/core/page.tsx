import { Suspense } from "react";
import { connection } from "next/server";
import { CoreView } from "@/components/views/CoreView";
import { getCalendar } from "@/lib/integrations/calendar";
import { getCalls } from "@/lib/integrations/calls";
import { getMarket } from "@/lib/integrations/market";
import { getYouTube } from "@/lib/integrations/youtube";
import { summarize } from "@/lib/indicators";
import { seedWatchlist } from "@/lib/seeds";
import { fmtTime } from "@/lib/time";

async function CoreContent() {
  await connection();
  const now = new Date();
  const [events, yt, calls] = await Promise.all([
    getCalendar().listEvents({ from: now, to: new Date(now.getTime() + 7 * 86400000) }),
    getYouTube().getOverview(),
    getCalls().getCallLog(),
  ]);

  const moves = await Promise.all(
    seedWatchlist().map(async (w) => {
      const snap = await getMarket().getSnapshot(w.ticker, w.exchange);
      return { ticker: w.ticker, pct: summarize(snap.candles).changePct };
    }),
  );
  const topMove = moves.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0];

  const next = events.find((e) => new Date(e.start) > now);
  const scheduled = yt.videos.find((v) => v.status === "scheduled");
  const views28 = yt.daily.slice(-28).reduce((a, d) => a + d.views, 0);

  return (
    <CoreView
      today={{
        nextMeeting: next ? { title: next.title, time: fmtTime(next.start), start: next.start } : undefined,
        scheduledVideo: scheduled ? { title: scheduled.title, time: fmtTime(scheduled.publishedAt) } : undefined,
        missedCalls: calls.filter((c) => c.missed).length,
        topMove,
        subscribers: yt.channel.subscribers,
        views28,
      }}
    />
  );
}

export default function CorePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <CoreContent />
    </Suspense>
  );
}
