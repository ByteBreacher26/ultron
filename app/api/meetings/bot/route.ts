import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { createBot, getBotStatus } from "@/lib/integrations/recall";

const CreateBotSchema = z.object({
  meetUrl: z.string().url(),
});

export async function GET(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const botId = new URL(req.url).searchParams.get("botId")?.trim();
  if (!botId) {
    return NextResponse.json({ error: "Missing botId" }, { status: 400 });
  }

  try {
    const status = await getBotStatus(botId);
    return NextResponse.json(status);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch bot status" },
      { status: 502 },
    );
  }
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const parsed = CreateBotSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid meetUrl" }, { status: 400 });
  }

  try {
    const bot = await createBot(parsed.data.meetUrl);
    return NextResponse.json(bot);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create meeting bot" },
      { status: 502 },
    );
  }
}
