import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { savePushSubscription } from "@/lib/integrations/memory";
import { getVapidPublicKey } from "@/lib/push";

const SubSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  return NextResponse.json({ publicKey: getVapidPublicKey() });
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const parsed = SubSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  const res = await savePushSubscription(parsed.data);
  return NextResponse.json(res);
}
