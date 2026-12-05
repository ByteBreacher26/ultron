import "server-only";
import * as webpush from "web-push";
import { hasEnv } from "@/lib/integrations/status";
import type { PushSubRecord } from "@/lib/integrations/memory";

export function pushConfigured(): boolean {
  return hasEnv("VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY");
}

export function getVapidPublicKey(): string | null {
  const key = process.env.VAPID_PUBLIC_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function configureVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@ultron.local";
  if (!pub || !priv) {
    throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required for Web Push");
  }
  webpush.setVapidDetails(subject, pub, priv);
}

export async function sendWebPush(
  sub: PushSubRecord,
  payload: { title: string; body: string; url?: string },
): Promise<{ ok: boolean; statusCode?: number }> {
  configureVapid();
  try {
    const res = await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: sub.keys },
      JSON.stringify(payload),
    );
    return { ok: true, statusCode: res.statusCode };
  } catch (err: unknown) {
    const statusCode = (err as { statusCode?: number })?.statusCode;
    return { ok: false, statusCode };
  }
}
