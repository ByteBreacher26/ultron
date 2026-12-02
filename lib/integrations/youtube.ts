import "server-only";
import type { IntegrationMode, YouTubeOverview } from "@/lib/types";
import { mockYouTubeOverview } from "./mocks/youtube";

export interface YouTubeAdapter {
  mode: IntegrationMode;
  getOverview(): Promise<YouTubeOverview>;
}

const mock: YouTubeAdapter = {
  mode: "demo",
  async getOverview() {
    return mockYouTubeOverview();
  },
};

// Phase 4 adds the live adapter (googleapis + the signed-in user's token).
export function getYouTube(): YouTubeAdapter {
  return mock;
}
