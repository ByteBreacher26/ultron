import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { elevenLabsMode, synthesizeSpeech } from "@/lib/integrations/elevenlabs";

const BodySchema = z.object({
  text: z.string().trim().min(1).max(2000),
  speed: z.number().min(0.7).max(1.2).default(1),
});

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
    return NextResponse.json({ error: "TTS rate limit exceeded (30 requests/min)." }, { status: 429 });
  }

  let parsed: z.infer<typeof BodySchema>;
  try {
    parsed = BodySchema.parse(await req.json());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid request" }, { status: 400 });
  }

  if (elevenLabsMode() === "demo") {
    return NextResponse.json({ mode: "demo", message: "ElevenLabs keys not set — using browser speech fallback." });
  }

  try {
    const upstream = await synthesizeSpeech(parsed.text, parsed.speed);
    if (!upstream.ok || !upstream.body) {
      const msg =
        upstream.status === 401
          ? "ElevenLabs API key invalid (401)."
          : upstream.status === 429
            ? "ElevenLabs quota/rate limit reached (429)."
            : `ElevenLabs TTS error (${upstream.status}).`;
      return NextResponse.json({ error: msg }, { status: upstream.status });
    }

    return new Response(upstream.body, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Network error reaching ElevenLabs TTS." }, { status: 502 });
  }
}
