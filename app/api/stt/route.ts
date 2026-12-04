import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { hasEnv } from "@/lib/integrations/status";
import { transcribeAudio } from "@/lib/integrations/elevenlabs";

const hits = new Map<string, number[]>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 30) return false;
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkRateLimit(ip)) {
    return NextResponse.json({ error: "STT rate limit exceeded (30 requests/min)." }, { status: 429 });
  }

  if (!hasEnv("ELEVENLABS_API_KEY")) {
    return NextResponse.json(
      { mode: "demo", text: "", error: "ELEVENLABS_API_KEY not set for STT fallback." },
      { status: 200 },
    );
  }

  try {
    const form = await req.formData();
    const file = form.get("audio");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "Missing audio file" }, { status: 400 });
    }
    const result = await transcribeAudio(file);
    return NextResponse.json({ mode: "live", text: result.text });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ElevenLabs STT failed" },
      { status: 502 },
    );
  }
}
