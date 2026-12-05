import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";

const RequestSchema = z.object({
  text: z.string().trim().min(1).max(400),
});

const ParsedTaskSchema = z.object({
  title: z.string().min(1).max(200),
  due_at: z.string().nullable().optional(),
  remind_at: z.string().nullable().optional(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  repeat_rule: z.string().nullable().optional(),
  project: z.string().nullable().optional(),
});

function fallbackParse(text: string) {
  const lower = text.toLowerCase();
  let priority: 1 | 2 | 3 = 2;
  if (/\b(urgent|high|asap|p1|important)\b/.test(lower)) priority = 1;
  else if (/\b(low|someday|p3)\b/.test(lower)) priority = 3;

  let repeat_rule: string | null = null;
  if (/\bevery\s+day|daily\b/.test(lower)) repeat_rule = "DAILY";
  else if (/\bweekdays?\b/.test(lower)) repeat_rule = "WEEKDAYS";
  else if (/\bevery\s+tuesday\b/.test(lower)) repeat_rule = "WEEKLY;BYDAY=TU";
  else if (/\bevery\s+monday\b/.test(lower)) repeat_rule = "WEEKLY;BYDAY=MO";

  const projectMatch = text.match(/#([a-zA-Z0-9_-]+)/);
  const project = projectMatch ? projectMatch[1] : null;
  const title = text.replace(/#[a-zA-Z0-9_-]+/g, "").trim() || text;

  return { title, due_at: null, remind_at: null, priority, repeat_rule, project };
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const body = RequestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ mode: "demo", parsed: fallbackParse(body.data.text) });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const nowIst = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).replace(" ", "T") + "+05:30";

    const response = await ai.models.generateContent({
      model,
      contents: `Current time in Asia/Kolkata: ${nowIst}.
Parse this natural-language task into JSON with keys:
- title (string, concise action)
- due_at (ISO 8601 string with +05:30 offset or null)
- remind_at (ISO 8601 string with +05:30 offset or null)
- priority (1 = high, 2 = medium, 3 = low)
- repeat_rule (RRULE-style string like "DAILY", "WEEKDAYS", "WEEKLY;BYDAY=TU", "MONTHLY;BYMONTHDAY=1", or null)
- project (short project/tag name or null)

Input: "${body.data.text}"`,
      config: { responseMimeType: "application/json" },
    });

    const raw = JSON.parse(response.text ?? "{}");
    const validated = ParsedTaskSchema.safeParse(raw);
    if (!validated.success) {
      return NextResponse.json({ mode: "live", parsed: fallbackParse(body.data.text) });
    }
    return NextResponse.json({ mode: "live", parsed: validated.data });
  } catch {
    return NextResponse.json({ mode: "demo", parsed: fallbackParse(body.data.text) });
  }
}
