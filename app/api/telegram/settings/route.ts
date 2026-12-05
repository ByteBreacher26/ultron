import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getTelegramSettings, updateTelegramSettings } from "@/lib/integrations/telegram";

const PatchSchema = z.object({
  telegramPushEnabled: z.boolean().optional(),
  telegramVoiceReplies: z.boolean().optional(),
  paused: z.boolean().optional(),
});

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  return NextResponse.json(getTelegramSettings());
}

export async function PATCH(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  let parsed: z.infer<typeof PatchSchema>;
  try {
    parsed = PatchSchema.parse(await req.json());
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Invalid settings payload" },
      { status: 400 },
    );
  }

  const updated = updateTelegramSettings(parsed);
  return NextResponse.json(updated);
}
