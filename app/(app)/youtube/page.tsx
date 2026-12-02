import { connection } from "next/server";
import { YouTubeView } from "@/components/views/youtube/YouTubeView";
import { getYouTube } from "@/lib/integrations/youtube";

export default async function YouTubePage() {
  await connection();
  const yt = getYouTube();
  const data = await yt.getOverview();
  return <YouTubeView data={data} mode={yt.mode} />;
}
