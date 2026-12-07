import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { createGeminiClient, getGeminiModel } from "@/lib/integrations/gemini";
import { getLinkedInStatus } from "@/lib/integrations/linkedin";
import { listMemories } from "@/lib/integrations/memory";
import { SERVICES, hasEnv, serviceMode, type ServiceId } from "@/lib/integrations/status";

async function pingService(id: ServiceId): Promise<{ ok: boolean; message: string }> {
  try {
    switch (id) {
      case "gemini": {
        const ai = createGeminiClient();
        if (!ai) return { ok: false, message: "GEMINI_API_KEY missing." };
        await ai.models.generateContent({
          model: getGeminiModel(),
          contents: [{ role: "user", parts: [{ text: "ping" }] }],
          config: { maxOutputTokens: 4 },
        });
        return { ok: true, message: `Connected (${getGeminiModel()}).` };
      }
      case "elevenlabs": {
        const key = process.env.ELEVENLABS_API_KEY?.trim();
        if (!key) return { ok: false, message: "ELEVENLABS_API_KEY missing." };
        const res = await fetch("https://api.elevenlabs.io/v1/user", {
          headers: { "xi-api-key": key },
        });
        return res.ok
          ? { ok: true, message: "ElevenLabs connected." }
          : { ok: false, message: `ElevenLabs returned ${res.status}.` };
      }
      case "google": {
        const session = await auth();
        return session?.user?.email
          ? { ok: true, message: `Signed in as ${session.user.email}.` }
          : { ok: true, message: "Google OAuth configured. Sign in from Settings." };
      }
      case "supabase": {
        const res = await listMemories();
        return res.mode === "live"
          ? { ok: true, message: "Supabase Postgres connected." }
          : { ok: false, message: "Supabase query fell back to demo." };
      }
      case "recall": {
        const key = process.env.RECALL_API_KEY?.trim();
        const region = process.env.RECALL_REGION?.trim() || "us-west-2";
        if (!key) return { ok: false, message: "RECALL_API_KEY missing." };
        const res = await fetch(`https://${region}.recall.ai/api/v1/bot?limit=1`, {
          headers: { Authorization: `Token ${key}` },
        });
        return res.ok
          ? { ok: true, message: `Recall.ai (${region}) connected.` }
          : { ok: false, message: `Recall.ai returned ${res.status}.` };
      }
      case "market": {
        const key = process.env.MARKET_API_KEY?.trim();
        if (!key) return { ok: false, message: "MARKET_API_KEY missing." };
        const res = await fetch(
          `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=${encodeURIComponent(key)}`,
        );
        return res.ok
          ? { ok: true, message: "Market data provider reachable." }
          : { ok: false, message: `Market provider returned ${res.status}.` };
      }
      case "telegram": {
        const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
        if (!token) return { ok: false, message: "TELEGRAM_BOT_TOKEN missing." };
        const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
        if (!res.ok) return { ok: false, message: `Telegram returned ${res.status}.` };
        const data = (await res.json()) as { ok?: boolean; result?: { username?: string } };
        return data.ok
          ? { ok: true, message: `Connected (@${data.result?.username ?? "bot"}).` }
          : { ok: false, message: "Telegram getMe failed." };
      }
      case "linkedin": {
        const status = await getLinkedInStatus();
        return status.connected
          ? { ok: true, message: `Connected (${status.name ?? "LinkedIn"}).` }
          : { ok: true, message: "LinkedIn OAuth configured. Connect from Settings." };
      }
      default:
        return { ok: true, message: "Configured." };
    }
  } catch {
    return { ok: false, message: "Network error while testing connection." };
  }
}

// Never returns key values — only status and names of missing env vars.
export async function GET(_req: Request, { params }: { params: Promise<{ service: string }> }) {
  const { service } = await params;
  if (!(service in SERVICES)) {
    return NextResponse.json({ error: "Unknown service" }, { status: 404 });
  }
  const id = service as ServiceId;
  const s = SERVICES[id];
  const missing = s.env.filter((k) => !hasEnv(k));
  const mode = serviceMode(id);

  if (mode !== "live") {
    return NextResponse.json({
      service: id,
      mode: "demo",
      keysPresent: missing.length === 0,
      missing,
      message: missing.length
        ? `Demo mode — add ${missing.join(", ")} to .env.local.`
        : `Keys found. Using demo mode.`,
    });
  }

  const ping = await pingService(id);
  return NextResponse.json({
    service: id,
    mode: ping.ok ? "live" : "error",
    keysPresent: true,
    missing: [],
    message: ping.message,
  });
}
