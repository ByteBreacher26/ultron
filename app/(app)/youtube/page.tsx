import { Suspense } from "react";
import { connection } from "next/server";
import { YouTubeView } from "@/components/views/youtube/YouTubeView";
import { getYouTube } from "@/lib/integrations/youtube";

async function YouTubeContent() {
  await connection();
  const yt = getYouTube();
  const data = await yt.getOverview();
  return <YouTubeView data={data} mode={yt.mode} />;
}

export default function YouTubePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <YouTubeContent />
    </Suspense>
  );
}
