import "server-only";
import type { IntegrationMode } from "@/lib/types";

// Which env vars switch each integration from DEMO to LIVE.
// A service only counts as LIVE once its live adapter exists (see `liveReady`)
// AND its keys are present. Missing keys never crash anything — they mean DEMO.
export const SERVICES = {
  gemini: { label: "Gemini", env: ["GEMINI_API_KEY"], liveReady: true, phase: 2 },
  elevenlabs: { label: "ElevenLabs", env: ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID"], liveReady: true, phase: 3 },
  google: { label: "Google (YouTube + Calendar)", env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_SECRET", "ALLOWED_EMAIL"], liveReady: true, phase: 4 },
  supabase: { label: "Supabase", env: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"], liveReady: true, phase: 5 },
  recall: { label: "Recall.ai", env: ["RECALL_API_KEY"], liveReady: true, phase: 6 },
  calls: { label: "Calls (Vapi / ElevenLabs Agents)", env: ["VAPI_API_KEY"], liveReady: false, phase: 6 },
  market: { label: "Market data", env: ["MARKET_API_KEY"], liveReady: true, phase: 7 },
  telegram: { label: "Telegram", env: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_ALLOWED_CHAT_ID", "TELEGRAM_WEBHOOK_SECRET"], liveReady: true, phase: 8 },
  linkedin: { label: "LinkedIn", env: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"], liveReady: true, phase: 9 },
} as const;

export type ServiceId = keyof typeof SERVICES;

export function hasEnv(...keys: readonly string[]) {
  return keys.every((k) => (process.env[k] ?? "").trim().length > 0);
}

export function serviceMode(id: ServiceId): IntegrationMode {
  const s = SERVICES[id];
  return s.liveReady && hasEnv(...s.env) ? "live" : "demo";
}

export interface ServiceStatus {
  id: ServiceId;
  label: string;
  mode: IntegrationMode;
  keysPresent: boolean;
  missing: string[];
  phase: number;
}

export function allStatuses(): ServiceStatus[] {
  return (Object.keys(SERVICES) as ServiceId[]).map((id) => {
    const s = SERVICES[id];
    return {
      id,
      label: s.label,
      mode: serviceMode(id),
      keysPresent: hasEnv(...s.env),
      missing: s.env.filter((k) => !hasEnv(k)),
      phase: s.phase,
    };
  });
}
