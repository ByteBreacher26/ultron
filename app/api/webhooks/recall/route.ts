import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { summarizeTranscript } from "@/lib/integrations/recall";

function verifySignature(rawBody: string, headerSig: string | null, secret: string): boolean {
  if (!headerSig) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const cleanSig = headerSig.replace(/^sha256=/i, "").trim();
  const a = Buffer.from(expected);
  const b = Buffer.from(cleanSig);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const secret = (process.env.RECALL_WEBHOOK_SECRET || process.env.RECALL_API_KEY)?.trim();

  if (secret) {
    const sig = req.headers.get("x-recall-signature") ?? req.headers.get("svix-signature");
    if (!verifySignature(rawBody, sig, secret)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }
  }

  try {
    const event = JSON.parse(rawBody) as {
      event?: string;
      data?: { bot_id?: string; transcript?: string; title?: string };
    };

    const transcript = event.data?.transcript;
    const notes = transcript ? await summarizeTranscript(transcript, event.data?.title) : undefined;

    return NextResponse.json({
      ok: true,
      received: event.event ?? "unknown",
      botId: event.data?.bot_id ?? null,
      notes,
    });
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }
}
