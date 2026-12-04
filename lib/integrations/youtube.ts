import "server-only";
import { google } from "googleapis";
import { createGoogleOAuthClient } from "@/lib/auth-guard";
import type { CommentItem, IntegrationMode, VideoItem, YouTubeOverview } from "@/lib/types";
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

function parseIsoDuration(iso?: string | null): number {
  if (!iso) return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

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

        const subs = Number(ch.statistics?.subscriberCount ?? 0);
        const videoCount = Number(ch.statistics?.videoCount ?? 0);
        const title = ch.snippet?.title ?? "My Channel";
        const handle = ch.snippet?.customUrl ?? "@channel";

        const end = new Date();
        const start = new Date(end.getTime() - 90 * 86_400_000);
        const fmt = (d: Date) => d.toISOString().slice(0, 10);

        let daily: YouTubeOverview["daily"] = [];
        try {
          const anRes = await analytics.reports.query({
            ids: "channel==MINE",
            startDate: fmt(start),
            endDate: fmt(end),
            metrics: "views,estimatedMinutesWatched,subscribersGained,averageViewDuration",
            dimensions: "day",
            sort: "day",
          });
          daily = (anRes.data.rows ?? []).map((row) => ({
            date: String(row[0]),
            views: Number(row[1] ?? 0),
            watchHours: Math.round((Number(row[2] ?? 0) / 60) * 10) / 10,
            subscribersGained: Number(row[3] ?? 0),
            avgViewDurationSec: Number(row[4] ?? 0),
          }));
        } catch {
          daily = [];
        }

        let videos: VideoItem[] = [];
        try {
          const searchRes = await yt.search.list({
            part: ["snippet"],
            forMine: true,
            type: ["video"],
            order: "date",
            maxResults: 10,
          });
          const ids = (searchRes.data.items ?? [])
            .map((i) => i.id?.videoId)
            .filter((id): id is string => Boolean(id));
          if (ids.length > 0) {
            const vRes = await yt.videos.list({
              part: ["snippet", "statistics", "contentDetails", "status"],
              id: ids,
            });
            videos = (vRes.data.items ?? []).map((v, idx) => ({
              id: v.id ?? `v${idx}`,
              title: v.snippet?.title ?? "Untitled video",
              publishedAt: v.snippet?.publishedAt ?? new Date().toISOString(),
              views: Number(v.statistics?.viewCount ?? 0),
              likes: Number(v.statistics?.likeCount ?? 0),
              comments: Number(v.statistics?.commentCount ?? 0),
              durationSec: parseIsoDuration(v.contentDetails?.duration),
              thumbHue: (idx * 47) % 360,
              status: v.status?.publishAt ? "scheduled" : v.status?.privacyStatus === "private" ? "private" : "public",
            }));
          }
        } catch {
          videos = [];
        }

        let comments: CommentItem[] = [];
        try {
          if (ch.id) {
            const cRes = await yt.commentThreads.list({
              part: ["snippet"],
              allThreadsRelatedToChannelId: ch.id,
              maxResults: 15,
              order: "time",
            });
            const titleById = new Map(videos.map((v) => [v.id, v.title]));
            comments = (cRes.data.items ?? []).map((t, idx) => {
              const top = t.snippet?.topLevelComment?.snippet;
              const vid = t.snippet?.videoId ?? "";
              return {
                id: t.id ?? `c${idx}`,
                videoId: vid,
                videoTitle: titleById.get(vid) ?? "Channel video",
                author: top?.authorDisplayName ?? "Viewer",
                text: top?.textDisplay ?? top?.textOriginal ?? "",
                publishedAt: top?.publishedAt ?? new Date().toISOString(),
                likes: Number(top?.likeCount ?? 0),
                draftReply: "",
              };
            });
          }
        } catch {
          comments = [];
        }

        const totalWatchHours = Math.round(daily.reduce((a, d) => a + d.watchHours, 0));
        const data: YouTubeOverview = {
          channel: {
            ...fallback.channel,
            title,
            handle,
            subscribers: subs,
            videoCount,
            avatarInitials:
              title
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() ?? "")
                .join("") || "YT",
          },
          daily,
          videos,
          comments,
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
