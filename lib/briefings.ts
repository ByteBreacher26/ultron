import "server-only";
import { getCalendar } from "@/lib/integrations/calendar";
import { getCalls } from "@/lib/integrations/calls";
import { summarize } from "@/lib/indicators";
import { createGeminiClient, getGeminiModel } from "@/lib/integrations/gemini";
import { getMarket } from "@/lib/integrations/market";
import {
  createMemory,
  createTask,
  listMemories,
  listPushSubscriptions,
  listTasks,
  updateMemoryRecord,
} from "@/lib/integrations/memory";
import { getNotesAdapter } from "@/lib/integrations/notes";
import { getTechNews } from "@/lib/integrations/tech-news";
import { getYouTube } from "@/lib/integrations/youtube";
import { pushConfigured, sendWebPush } from "@/lib/push";
import type { Note, NoteKind, TaskItem } from "@/lib/types";

export interface BriefingsSettings {
  briefingEnabled: boolean;
  recapEnabled: boolean;
  weeklyEnabled: boolean;
}

const DEFAULT_SETTINGS: BriefingsSettings = {
  briefingEnabled: true,
  recapEnabled: true,
  weeklyEnabled: true,
};

const SETTINGS_KEY = "briefings_settings";

const DEFAULT_WATCHLIST: Array<{ ticker: string; exchange: string }> = [
  { ticker: "RELIANCE", exchange: "NSE" },
  { ticker: "TCS", exchange: "NSE" },
  { ticker: "INFY", exchange: "NSE" },
  { ticker: "AAPL", exchange: "NASDAQ" },
];

export async function getBriefingsSettings(): Promise<BriefingsSettings> {
  const { items } = await listMemories();
  const found = items.find((m) => m.key === SETTINGS_KEY);
  if (!found) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(found.value) as Partial<BriefingsSettings>;
    return {
      briefingEnabled: parsed.briefingEnabled ?? DEFAULT_SETTINGS.briefingEnabled,
      recapEnabled: parsed.recapEnabled ?? DEFAULT_SETTINGS.recapEnabled,
      weeklyEnabled: parsed.weeklyEnabled ?? DEFAULT_SETTINGS.weeklyEnabled,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveBriefingsSettings(
  patch: Partial<BriefingsSettings>,
): Promise<BriefingsSettings> {
  const current = await getBriefingsSettings();
  const next: BriefingsSettings = { ...current, ...patch };
  const { items } = await listMemories();
  const existing = items.find((m) => m.key === SETTINGS_KEY);
  const serialized = JSON.stringify(next);
  if (existing) {
    await updateMemoryRecord(existing.id, SETTINGS_KEY, serialized);
  } else {
    await createMemory(SETTINGS_KEY, serialized);
  }
  return next;
}

function startOfDayIso(date?: string): string {
  const d = date ? new Date(date) : new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function endOfDayIso(date?: string): string {
  const d = date ? new Date(date) : new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

function startOfWeekIso(date?: string): string {
  const d = date ? new Date(date) : new Date();
  const day = d.getDay(); // 0 = Sun
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export async function findNoteForDay(kind: NoteKind, date?: string): Promise<Note | null> {
  const adapter = getNotesAdapter();
  const notes = await adapter.listNotes({
    kind,
    from: startOfDayIso(date),
    to: endOfDayIso(date),
    limit: 1,
  });
  return notes[0] ?? null;
}

export async function findReviewForWeek(week?: string): Promise<Note | null> {
  const adapter = getNotesAdapter();
  const notes = await adapter.listNotes({
    kind: "review",
    from: startOfWeekIso(week),
    limit: 1,
  });
  return notes[0] ?? null;
}

export async function sendBriefingPush(
  title: string,
  body: string,
  url: string,
): Promise<{ sent: number; configured: boolean }> {
  const { items: subs } = await listPushSubscriptions();
  if (!pushConfigured() || subs.length === 0) {
    return { sent: 0, configured: pushConfigured() };
  }
  let sent = 0;
  for (const sub of subs) {
    const res = await sendWebPush(sub, { title, body, url });
    if (res.ok) sent++;
  }
  return { sent, configured: true };
}

function pickTopTasks(tasks: TaskItem[], now: Date): TaskItem[] {
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  return tasks
    .filter((t) => !t.done)
    .filter((t) => !t.dueAt || new Date(t.dueAt).getTime() <= todayEnd.getTime())
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 3);
}

export async function generateDailyBriefing(opts?: {
  date?: string;
  force?: boolean;
  accessToken?: string;
  refreshToken?: string;
}): Promise<{ note: Note; skipped: boolean }> {
  if (!opts?.force) {
    const existing = await findNoteForDay("briefing", opts?.date);
    if (existing) return { note: existing, skipped: true };
  }

  const now = opts?.date ? new Date(opts.date) : new Date();
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(now);
  dayEnd.setHours(23, 59, 59, 999);

  const [yt, cal, calls, tasksRes, memRes, snapshots, newsRes] = await Promise.all([
    getYouTube(opts?.accessToken, opts?.refreshToken).getOverview(),
    getCalendar(opts?.accessToken, opts?.refreshToken).listEvents({ from: dayStart, to: dayEnd }),
    getCalls().getCallLog(),
    listTasks(),
    listMemories(),
    Promise.all(
      DEFAULT_WATCHLIST.map((w) =>
        getMarket()
          .getSnapshot(w.ticker, w.exchange)
          .catch(() => null),
      ),
    ),
    getTechNews("all").catch(() => ({ mode: "demo" as const, items: [] })),
  ]);

  const topTasks = pickTopTasks(tasksRes.items, now);
  const daily = yt.daily;
  const yesterdayViews = daily.length > 0 ? daily[daily.length - 1].views : 0;
  const last7 = daily.slice(-7);
  const avg7Views =
    last7.length > 0 ? Math.round(last7.reduce((a, d) => a + d.views, 0) / last7.length) : 0;

  const missedCalls = calls.filter((c) => c.missed).length;
  const newCalls = calls.length;

  const validSnaps = snapshots
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => ({ ticker: s.ticker, changePct: summarize(s.candles).changePct }));
  const biggestMove = validSnaps.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))[0];

  const memories = memRes.items;
  const briefingOrder = memories.find((m) => m.key.toLowerCase() === "briefing order")?.value;
  const useHinglish = memories.some(
    (m) =>
      m.key.toLowerCase().includes("language") && m.value.toLowerCase().includes("hinglish"),
  ) || memories.some((m) => m.value.toLowerCase().includes("hinglish"));

  const topCyber = newsRes.items.filter((n) => n.category === "cyber").slice(0, 2);
  const topTech = newsRes.items.filter((n) => n.category === "tech").slice(0, 2);
  const cyberTechNews = [...topCyber, ...topTech].map((n) => `[${n.category}] ${n.title}`);

  const facts = {
    date: now.toISOString().slice(0, 10),
    calendar: cal.slice(0, 4).map((e) => `${e.title} at ${new Date(e.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`),
    topTasks: topTasks.map((t) => `[P${t.priority}] ${t.title}`),
    youtube: { yesterdayViews, avg7Views },
    calls: { missed: missedCalls, total: newCalls },
    watchlistBiggestMove: biggestMove
      ? `${biggestMove.ticker} (${biggestMove.changePct >= 0 ? "+" : ""}${biggestMove.changePct.toFixed(2)}%)`
      : "No market moves",
    cyberTechNews,
    briefingOrder: briefingOrder ?? "calendar, tasks, youtube, calls, watchlist, cyberTechNews",
  };

  let script = "";
  const ai = createGeminiClient();
  if (ai) {
    try {
      const prompt = [
        "Write a concise, spoken-style morning briefing script (MAX 120 words).",
        useHinglish
          ? "Use natural Hinglish (warm mix of Hindi & English in Roman script)."
          : "Use warm, crisp English.",
        `Follow this section order if applicable: ${facts.briefingOrder}.`,
        "Do not use markdown bullet lists or emojis—write it as natural spoken sentences.",
        `Data:\n${JSON.stringify(facts, null, 2)}`,
      ].join("\n");

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      });
      script = res.text?.trim() ?? "";
    } catch {
      script = "";
    }
  }

  if (!script) {
    const calPart =
      facts.calendar.length > 0
        ? `Today's calendar starts with ${facts.calendar[0]}.`
        : "Your calendar is clear today.";
    const taskPart =
      facts.topTasks.length > 0
        ? `Top tasks: ${facts.topTasks.join(", ")}.`
        : "No urgent tasks due today.";
    const ytPart = `YouTube had ${yesterdayViews.toLocaleString()} views yesterday versus your 7-day average of ${avg7Views.toLocaleString()}.`;
    const callPart = `${missedCalls} missed calls out of ${newCalls} recent.`;
    const marketPart = `Biggest watchlist move: ${facts.watchlistBiggestMove}.`;
    const newsPart =
      cyberTechNews.length > 0 ? ` Cyber & Tech update: ${cyberTechNews.join("; ")}.` : "";
    script = `${calPart} ${taskPart} ${ytPart} ${callPart} ${marketPart}${newsPart}`;
  }

  const adapter = getNotesAdapter();
  const note = await adapter.createNote({
    title: `Morning Briefing — ${facts.date}`,
    body: script,
    summary: script.slice(0, 140),
    kind: "briefing",
    tags: ["briefing", "daily"],
    source: "cron",
  });

  return { note, skipped: false };
}

export const RECAP_QUESTIONS = [
  "What was your biggest win today?",
  "What drained your energy today?",
  "What is your top priority for tomorrow?",
] as const;

export async function getRecapPromptData(): Promise<{
  completedToday: TaskItem[];
  questions: readonly string[];
}> {
  const { items } = await listTasks();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const completedToday = items.filter((t) => t.done);
  return { completedToday, questions: RECAP_QUESTIONS };
}

export async function saveJournalFromRecap(input: {
  win: string;
  drained: string;
  topPriority: string;
  createTomorrowTask?: boolean;
}): Promise<{ note: Note; createdTask: TaskItem | null }> {
  const rawBody = [
    `Win today: ${input.win.trim()}`,
    `What drained me: ${input.drained.trim()}`,
    `Top priority tomorrow: ${input.topPriority.trim()}`,
  ].join("\n\n");

  let cleanedBody = rawBody;
  const ai = createGeminiClient();
  if (ai) {
    try {
      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Clean up this voice journal transcript into clear, first-person prose while keeping all meaning intact:\n\n${rawBody}`,
              },
            ],
          },
        ],
      });
      if (res.text?.trim()) cleanedBody = res.text.trim();
    } catch {
      // keep rawBody
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const adapter = getNotesAdapter();
  const note = await adapter.createNote({
    title: `Evening Journal — ${today}`,
    body: cleanedBody,
    summary: `Win: ${input.win.trim().slice(0, 60)} | Tomorrow: ${input.topPriority.trim().slice(0, 60)}`,
    kind: "journal",
    tags: ["journal", "recap"],
    source: "voice",
  });

  let createdTask: TaskItem | null = null;
  if (input.createTomorrowTask && input.topPriority.trim()) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    const res = await createTask(
      input.topPriority.trim(),
      "recap",
      tomorrow.toISOString(),
    );
    createdTask = res.item;
  }

  return { note, createdTask };
}

export async function generateWeeklyReview(opts?: {
  week?: string;
  force?: boolean;
  accessToken?: string;
  refreshToken?: string;
}): Promise<{ note: Note; skipped: boolean }> {
  if (!opts?.force) {
    const existing = await findReviewForWeek(opts?.week);
    if (existing) return { note: existing, skipped: true };
  }

  const weekStart = startOfWeekIso(opts?.week);
  const adapter = getNotesAdapter();
  const [journals, tasksRes, yt] = await Promise.all([
    adapter.listNotes({ kind: "journal", from: weekStart, limit: 14 }),
    listTasks(),
    getYouTube(opts?.accessToken, opts?.refreshToken).getOverview(),
  ]);

  const completedCount = tasksRes.items.filter((t) => t.done).length;
  const openCount = tasksRes.items.filter((t) => !t.done).length;
  const last7 = yt.daily.slice(-7);
  const views7 = last7.reduce((a, d) => a + d.views, 0);
  const subs7 = last7.reduce((a, d) => a + d.subscribersGained, 0);

  const summaryData = {
    journalCount: journals.length,
    journalSnippets: journals.map((j) => `${j.title}: ${j.summary || j.body.slice(0, 160)}`),
    tasks: { completed: completedCount, open: openCount },
    youtube7Days: { views: views7, subscribersGained: subs7 },
  };

  let reviewBody = "";
  const ai = createGeminiClient();
  if (ai) {
    try {
      const prompt = [
        "Write a thoughtful Sunday weekly review based on this data.",
        "Include: (1) summary of the week's journal notes, (2) completed vs open tasks, (3) YouTube channel growth, and (4) name ONE pattern you notice — be careful, kind, and never diagnose.",
        `Data:\n${JSON.stringify(summaryData, null, 2)}`,
      ].join("\n");
      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      });
      reviewBody = res.text?.trim() ?? "";
    } catch {
      reviewBody = "";
    }
  }

  if (!reviewBody) {
    reviewBody = [
      `This week you logged ${journals.length} journal note(s).`,
      `Tasks: ${completedCount} completed, ${openCount} open.`,
      `YouTube (last 7 days): ${views7.toLocaleString()} views and +${subs7} subscribers.`,
      `Pattern: You're building steady momentum—protect your energy on high-output days so tomorrow's top priority stays clear.`,
    ].join("\n\n");
  }

  const weekLabel = new Date(weekStart).toISOString().slice(0, 10);
  const note = await adapter.createNote({
    title: `Weekly Review — Week of ${weekLabel}`,
    body: reviewBody,
    summary: `${journals.length} journals · ${completedCount} done / ${openCount} open · +${subs7} subs`,
    kind: "review",
    tags: ["review", "weekly"],
    source: "cron",
  });

  return { note, skipped: false };
}
