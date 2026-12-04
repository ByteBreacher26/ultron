import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getCalendar } from "@/lib/integrations/calendar";

const CreateEventSchema = z.object({
  title: z.string().trim().min(2).max(200),
  start: z.string().min(2),
  end: z.string().optional(),
  guests: z.array(z.string().email()).optional(),
});

export async function GET(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const days = Number(new URL(req.url).searchParams.get("days") ?? "14");
  const from = new Date();
  const to = new Date(from.getTime() + Math.min(90, Math.max(1, days)) * 86_400_000);

  const cal = getCalendar(guard.session.accessToken, guard.session.refreshToken);
  const events = await cal.listEvents({ from, to });
  return NextResponse.json({ mode: cal.mode, events });
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const parsed = CreateEventSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid event" }, { status: 400 });
  }

  const cal = getCalendar(guard.session.accessToken, guard.session.refreshToken);
  const res = await cal.createEvent?.(parsed.data);
  return NextResponse.json({ mode: cal.mode, ...res });
}
