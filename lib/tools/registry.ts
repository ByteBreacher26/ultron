import "server-only";
import type { FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { composeBriefing } from "@/lib/briefing";
import { summarize as summarizeIndicators } from "@/lib/indicators";
import { getCalendar } from "@/lib/integrations/calendar";
import { getCalls } from "@/lib/integrations/calls";
import { getMarket } from "@/lib/integrations/market";
import { getYouTube } from "@/lib/integrations/youtube";
import { demoResearchNote } from "@/lib/research-note";
import { generateNeutralResearchNote } from "@/lib/stock-analysis";

const SECRET_KEYS = /key|token|secret|password|auth/i;

export function redactSecrets(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "••••" : v]),
  );
}

export interface ToolContext {
  memories?: { id: string; key: string; value: string }[];
  tasks?: { id: string; title: string; dueAt?: string; done: boolean }[];
  accessToken?: string;
  refreshToken?: string;
}

export interface ToolDef<T extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  schema: T;
  needsApproval: boolean | ((args: z.infer<T>) => boolean);
  summarizeApproval?: (args: z.infer<T>) => string;
  handler: (args: z.infer<T>, ctx: ToolContext) => Promise<Record<string, unknown>>;
}

function defineTool<T extends z.ZodTypeAny>(def: ToolDef<T>): ToolDef<T> {
  return def;
}

export const TOOLS = [
  defineTool({
    name: "get_channel_stats",
    description: "Get YouTube channel overview: title, handle, subscribers, video count, and monetization progress.",
    schema: z.object({}),
    needsApproval: false,
    handler: async (_args, ctx) => {
      const yt = getYouTube(ctx?.accessToken, ctx?.refreshToken);
      const data = await yt.getOverview();
      return { mode: yt.mode, channel: data.channel, monetization: data.monetization };
    },
  }),

  defineTool({
    name: "get_analytics",
    description: "Get YouTube channel analytics (views, watch hours, subscribers gained) for the last 28, 60, or 90 days.",
    schema: z.object({
      range: z.enum(["28", "60", "90"]).default("28"),
    }),
    needsApproval: false,
    handler: async ({ range }, ctx) => {
      const days = Number(range);
      const yt = getYouTube(ctx?.accessToken, ctx?.refreshToken);
      const data = await yt.getOverview();
      const slice = data.daily.slice(-days);
      const views = slice.reduce((a, d) => a + d.views, 0);
      const watchHours = Math.round(slice.reduce((a, d) => a + d.watchHours, 0));
      const subscribersGained = slice.reduce((a, d) => a + d.subscribersGained, 0);
      return { mode: yt.mode, rangeDays: days, views, watchHours, subscribersGained };
    },
  }),

  defineTool({
    name: "list_recent_videos",
    description: "List the latest YouTube videos with views, likes, comments, and CTR.",
    schema: z.object({}),
    needsApproval: false,
    handler: async (_args, ctx) => {
      const yt = getYouTube(ctx?.accessToken, ctx?.refreshToken);
      const data = await yt.getOverview();
      return { mode: yt.mode, videos: data.videos.slice(0, 6) };
    },
  }),

  defineTool({
    name: "generate_video_ideas",
    description: "Generate YouTube video ideas based on channel performance and an optional topic.",
    schema: z.object({
      topic: z.string().optional().describe("Optional trend or topic to focus on"),
    }),
    needsApproval: false,
    handler: async ({ topic }, ctx) => {
      const yt = getYouTube(ctx?.accessToken, ctx?.refreshToken);
      const data = await yt.getOverview();
      return {
        mode: yt.mode,
        topic: topic ?? "channel niche",
        topVideos: data.videos.slice(0, 3).map((v) => ({ title: v.title, views: v.views })),
      };
    },
  }),

  defineTool({
    name: "write_script",
    description: "Create a structured YouTube script outline (hook, body, title options, tags, thumbnail text).",
    schema: z.object({
      idea: z.string().min(2),
      length: z.enum(["short", "medium", "deep-dive"]).default("medium"),
    }),
    needsApproval: false,
    handler: async ({ idea, length }) => ({
      idea,
      length,
      note: "Use this structure to write the full Hinglish/English script for the creator.",
      sections: ["0:00 Hook", "0:45 Context", "2:30 Core Breakdown", "6:00 Takeaways & CTA"],
    }),
  }),

  defineTool({
    name: "draft_comment_replies",
    description: "Fetch recent YouTube comments and AI reply drafts for a video (or latest comments).",
    schema: z.object({
      videoId: z.string().optional(),
    }),
    needsApproval: false,
    handler: async ({ videoId }, ctx) => {
      const yt = getYouTube(ctx?.accessToken, ctx?.refreshToken);
      const data = await yt.getOverview();
      const comments = videoId ? data.comments.filter((c) => c.videoId === videoId) : data.comments;
      return { mode: yt.mode, comments: comments.slice(0, 6) };
    },
  }),

  defineTool({
    name: "post_comment_reply",
    description: "Post a reply to a YouTube comment. Always requires user approval.",
    schema: z.object({
      commentId: z.string().min(1),
      author: z.string().optional(),
      replyText: z.string().min(1),
    }),
    needsApproval: true,
    summarizeApproval: (a) => `Reply to ${a.author ?? a.commentId}: "${a.replyText.slice(0, 80)}"`,
    handler: async ({ commentId, replyText }, ctx) => ({
      posted: true,
      mode: getYouTube(ctx?.accessToken, ctx?.refreshToken).mode,
      commentId,
      replyText,
      message: "Comment reply queued/posted.",
    }),
  }),

  defineTool({
    name: "schedule_upload",
    description: "Schedule a YouTube video upload/publish. Always requires user approval.",
    schema: z.object({
      title: z.string().min(2),
      description: z.string().optional(),
      publishAt: z.string().min(2),
      fileName: z.string().optional(),
    }),
    needsApproval: true,
    summarizeApproval: (a) => `Schedule upload "${a.title}" at ${a.publishAt}`,
    handler: async ({ title, publishAt, fileName }, ctx) => ({
      scheduled: true,
      mode: getYouTube(ctx?.accessToken, ctx?.refreshToken).mode,
      title,
      publishAt,
      fileName: fileName ?? "video.mp4",
    }),
  }),

  defineTool({
    name: "list_events",
    description: "List today's and upcoming Google Calendar events with Meet links.",
    schema: z.object({
      range: z.enum(["today", "week", "all"]).default("today"),
    }),
    needsApproval: false,
    handler: async ({ range }, ctx) => {
      const cal = getCalendar(ctx?.accessToken, ctx?.refreshToken);
      const from = new Date();
      const to = new Date(from.getTime() + (range === "today" ? 1 : range === "week" ? 7 : 14) * 86_400_000);
      const events = await cal.listEvents({ from, to });
      return { mode: cal.mode, range, events: events.slice(0, 8) };
    },
  }),

  defineTool({
    name: "create_event",
    description: "Create a Google Calendar event. Requires approval if guests are invited.",
    schema: z.object({
      title: z.string().min(2),
      start: z.string().min(2),
      end: z.string().optional(),
      guests: z.array(z.string()).optional(),
    }),
    needsApproval: (args) => Boolean(args.guests && args.guests.length > 0),
    summarizeApproval: (a) => `Create calendar event "${a.title}" with ${a.guests?.length ?? 0} guest(s)`,
    handler: async ({ title, start, end, guests }, ctx) => ({
      created: true,
      mode: getCalendar(ctx?.accessToken, ctx?.refreshToken).mode,
      title,
      start,
      end,
      guests: guests ?? [],
    }),
  }),

  defineTool({
    name: "send_notetaker",
    description: "Send Ultron AI note-taker bot to a Google Meet link. Always requires approval.",
    schema: z.object({
      meetUrl: z.string().url(),
    }),
    needsApproval: true,
    summarizeApproval: (a) => `Send Ultron (AI note-taker) to ${a.meetUrl}`,
    handler: async ({ meetUrl }, ctx) => ({
      joined: true,
      botName: "Ultron (AI note-taker)",
      meetUrl,
      status: "joining",
    }),
  }),

  defineTool({
    name: "get_call_log",
    description: "Get recent AI receptionist call logs, missed calls, and intent tags.",
    schema: z.object({}),
    needsApproval: false,
    handler: async (_args, ctx) => {
      const calls = getCalls();
      const log = await calls.getCallLog();
      return { mode: calls.mode, calls: log.slice(0, 8) };
    },
  }),

  defineTool({
    name: "get_stock_snapshot",
    description: "Get stock quote, candles, and code-computed SMA(50/200) + RSI(14) indicators. Research only.",
    schema: z.object({
      ticker: z.string().trim().toUpperCase().min(1),
      exchange: z.enum(["NSE", "BSE", "NASDAQ", "NYSE"]).default("NSE"),
    }),
    needsApproval: false,
    handler: async ({ ticker, exchange }) => {
      const market = getMarket();
      const snapshot = await market.getSnapshot(ticker, exchange);
      const indicators = summarizeIndicators(snapshot.candles);
      return {
        mode: market.mode,
        disclaimer: "Research only · Not financial advice",
        last: indicators.last,
        changePct: indicators.changePct,
        indicators,
        news: snapshot.news.slice(0, 3),
      };
    },
  }),

  defineTool({
    name: "analyse_stock",
    description: "Generate a neutral, research-only stock analysis note from computed indicators. Never financial advice.",
    schema: z.object({
      ticker: z.string().trim().toUpperCase().min(1),
      exchange: z.enum(["NSE", "BSE", "NASDAQ", "NYSE"]).default("NSE"),
    }),
    needsApproval: false,
    handler: async ({ ticker, exchange }) => {
      const market = getMarket();
      const snapshot = await market.getSnapshot(ticker, exchange);
      const summary = summarizeIndicators(snapshot.candles);
      const analysis = await generateNeutralResearchNote(
        snapshot.ticker,
        snapshot.exchange,
        summary,
        snapshot.currency,
      );
      return {
        mode: analysis.mode,
        disclaimer: "Research only · Not financial advice",
        summary,
        note: analysis.note,
      };
    },
  }),

  defineTool({
    name: "remember",
    description: "Save a new long-term memory fact about the user.",
    schema: z.object({
      key: z.string().min(1).max(40),
      value: z.string().min(1).max(300),
    }),
    needsApproval: false,
    handler: async ({ key, value }) => ({
      saved: true,
      clientAction: { type: "add_memory", key, value },
    }),
  }),

  defineTool({
    name: "forget",
    description: "Remove a long-term memory by its ID.",
    schema: z.object({
      id: z.string().min(1),
    }),
    needsApproval: false,
    handler: async ({ id }, ctx) => ({
      removed: true,
      clientAction: { type: "delete_memory", id },
    }),
  }),

  defineTool({
    name: "add_task",
    description: "Add a task to the user's task list.",
    schema: z.object({
      title: z.string().min(2),
      dueAt: z.string().optional(),
    }),
    needsApproval: false,
    handler: async ({ title, dueAt }) => ({
      added: true,
      clientAction: { type: "add_task", title, dueAt },
    }),
  }),

  defineTool({
    name: "daily_briefing",
    description: "Generate today's combined briefing across calendar, YouTube, calls, stocks, and tasks.",
    schema: z.object({}),
    needsApproval: false,
    handler: async (_args, ctx) => {
      const now = new Date();
      const [yt, cal, calls] = await Promise.all([
        getYouTube(ctx?.accessToken, ctx?.refreshToken).getOverview(),
        getCalendar(ctx?.accessToken, ctx?.refreshToken).listEvents({ from: now, to: new Date(now.getTime() + 86_400_000) }),
        getCalls().getCallLog(),
      ]);
      const last28 = yt.daily.slice(-28);
      const text = composeBriefing(
        {
          events: cal.slice(0, 3).map((e) => ({ title: e.title, time: e.start })),
          views28: last28.reduce((a, d) => a + d.views, 0),
          subsGained28: last28.reduce((a, d) => a + d.subscribersGained, 0),
          missedCalls: calls.filter((c) => c.missed).length,
          brandCalls: calls.filter((c) => c.intent === "Brand deal").length,
          moves: [{ ticker: "RELIANCE", pct: 1.4 }],
        },
        (ctx.tasks ?? []).map((t) => ({ ...t, source: "manual" as const })),
      );
      return { briefing: text };
    },
  }),
] as const;

export type AnyToolDef = (typeof TOOLS)[number];

export function findTool(name: string): AnyToolDef | undefined {
  return TOOLS.find((t) => t.name === name);
}

export function toGeminiFunctionDeclarations(): FunctionDeclaration[] {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: z.toJSONSchema(t.schema) as Record<string, unknown>,
  }));
}
