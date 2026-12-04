import { Suspense } from "react";
import { connection } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { YouTubeView } from "@/components/views/youtube/YouTubeView";
import { getYouTube } from "@/lib/integrations/youtube";

async function YouTubeContent() {
  await connection();
  const guard = await requireSessionOrDemo();
  const accessToken = guard.ok ? guard.session?.accessToken : undefined;
  const refreshToken = guard.ok ? guard.session?.refreshToken : undefined;
  const yt = getYouTube(accessToken, refreshToken);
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
