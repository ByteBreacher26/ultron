import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import {
  findNoteForDay,
  generateDailyBriefing,
  generateWeeklyReview,
  getBriefingsSettings,
  getRecapPromptData,
  saveBriefingsSettings,
  saveJournalFromRecap,
} from "@/lib/briefings";
import { getNotesAdapter } from "@/lib/integrations/notes";

export async function GET() {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const adapter = getNotesAdapter();
  const [settings, briefing, journal, review, todayBriefing, recapPrompt] =
    await Promise.all([
      getBriefingsSettings(),
      adapter.getLastNote("briefing"),
      adapter.getLastNote("journal"),
      adapter.getLastNote("review"),
      findNoteForDay("briefing"),
      getRecapPromptData(),
    ]);

  return NextResponse.json({
    settings,
    latest: { briefing, journal, review },
    todayBriefing,
    recapPrompt,
  });
}

export async function PATCH(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const body = await req.json().catch(() => ({}));
  const settings = await saveBriefingsSettings({
    briefingEnabled:
      typeof body.briefingEnabled === "boolean" ? body.briefingEnabled : undefined,
    recapEnabled:
      typeof body.recapEnabled === "boolean" ? body.recapEnabled : undefined,
    weeklyEnabled:
      typeof body.weeklyEnabled === "boolean" ? body.weeklyEnabled : undefined,
  });

  return NextResponse.json({ ok: true, settings });
}

export async function POST(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  if (action === "generate_briefing") {
    const { note } = await generateDailyBriefing({ force: true, accessToken: gate.session?.accessToken, refreshToken: gate.session?.refreshToken });
    return NextResponse.json({ ok: true, note });
  }

  if (action === "generate_weekly") {
    const { note } = await generateWeeklyReview({ force: true, accessToken: gate.session?.accessToken, refreshToken: gate.session?.refreshToken });
    return NextResponse.json({ ok: true, note });
  }

  if (action === "save_journal") {
    const win = String(body.win ?? "").trim();
    const drained = String(body.drained ?? "").trim();
    const topPriority = String(body.topPriority ?? "").trim();
    if (!win && !drained && !topPriority) {
      return NextResponse.json(
        { error: "At least one journal answer is required" },
        { status: 400 },
      );
    }
    const { note, createdTask } = await saveJournalFromRecap({
      win: win || "Completed key work",
      drained: drained || "Nothing major",
      topPriority: topPriority || "Review priorities",
      createTomorrowTask: Boolean(body.createTomorrowTask),
    });
    return NextResponse.json({ ok: true, note, createdTask });
  }

  if (action === "generate_recap_test") {
    const { note } = await saveJournalFromRecap({
      win: "Shipped today's main milestone smoothly.",
      drained: "Context switching between messages.",
      topPriority: "Finish tomorrow's top deliverable first.",
      createTomorrowTask: false,
    });
    return NextResponse.json({ ok: true, note });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
