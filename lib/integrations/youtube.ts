import "server-only";
import { google } from "googleapis";
import { createGoogleOAuthClient } from "@/lib/auth-guard";
import type { IntegrationMode, YouTubeOverview } from "@/lib/types";
import { mockYouTubeOverview } from "./mocks/youtube";

export interface YouTubeAdapter {
  mode: IntegrationMode;
  getOverview(): Promise<YouTubeOverview>;
  postCommentReply?(commentId: string, replyText: string): Promise<{ ok: boolean; id?: string }>;
}

const mock: YouTubeAdapter = {
  mode: "demo",
  async getOverview() {
    return mockYouTubeOverview();
  },
  async postCommentReply(commentId: string) {
    return { ok: true, id: commentId };
  },
};

// 10-minute in-memory cache so YouTube API quota isn't wasted.
const CACHE_TTL_MS = 10 * 60 * 1000;
let cached: { at: number; data: YouTubeOverview } | null = null;

export function getYouTube(accessToken?: string, refreshToken?: string): YouTubeAdapter {
  if (!accessToken && !refreshToken) return mock;

  const auth = createGoogleOAuthClient(accessToken, refreshToken);
  const yt = google.youtube({ version: "v3", auth });
  const analytics = google.youtubeAnalytics({ version: "v2", auth });

  return {
    mode: "live",
    async getOverview() {
      if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
        return cached.data;
      }

      const fallback = mockYouTubeOverview();
      try {
        const chRes = await yt.channels.list({ part: ["snippet", "statistics"], mine: true });
        const ch = chRes.data.items?.[0];
        if (!ch) return fallback;

        const subs = Number(ch.statistics?.subscriberCount ?? fallback.channel.subscribers);
        const videoCount = Number(ch.statistics?.videoCount ?? fallback.channel.videoCount);
        const title = ch.snippet?.title ?? fallback.channel.title;
        const handle = ch.snippet?.customUrl ?? fallback.channel.handle;

        const end = new Date();
        const start = new Date(end.getTime() - 90 * 86_400_000);
        const fmt = (d: Date) => d.toISOString().slice(0, 10);

        const anRes = await analytics.reports.query({
          ids: "channel==MINE",
          startDate: fmt(start),
          endDate: fmt(end),
          metrics: "views,estimatedMinutesWatched,subscribersGained,averageViewDuration",
          dimensions: "day",
          sort: "day",
        });

        const daily = (anRes.data.rows ?? []).map((row) => ({
          date: String(row[0]),
          views: Number(row[1] ?? 0),
          watchHours: Math.round((Number(row[2] ?? 0) / 60) * 10) / 10,
          subscribersGained: Number(row[3] ?? 0),
          avgViewDurationSec: Number(row[4] ?? 0),
        }));

        const data: YouTubeOverview = {
          ...fallback,
          channel: {
            ...fallback.channel,
            title,
            handle,
            subscribers: subs,
            videoCount,
            avatarInitials: title
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? "")
              .join(""),
          },
          daily: daily.length > 0 ? daily : fallback.daily,
          monetization: {
            ...fallback.monetization,
            subscribers: subs,
            subscribersGoal: 1000,
            watchHoursGoal: 4000,
          },
        };
        cached = { at: Date.now(), data };
        return data;
      } catch {
        return fallback;
      }
    },

    async postCommentReply(commentId: string, replyText: string) {
      const res = await yt.comments.insert({
        part: ["snippet"],
        requestBody: {
          snippet: {
            parentId: commentId,
            textOriginal: replyText,
          },
        },
      });
      return { ok: true, id: res.data.id ?? commentId };
    },
  };
}
