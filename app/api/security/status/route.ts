import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getSecurityStatus, updateSecurityMetric } from "@/lib/backup";

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const status = await getSecurityStatus();
  return NextResponse.json({ ok: true, status });
}

export async function PATCH(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  try {
    const body = (await req.json()) as { lastKeyRotationAt?: string };
    if (!body.lastKeyRotationAt) {
      return NextResponse.json({ error: "Missing lastKeyRotationAt" }, { status: 400 });
    }
    await updateSecurityMetric("security_last_key_rotation_at", body.lastKeyRotationAt);
    const status = await getSecurityStatus();
    return NextResponse.json({ ok: true, status });
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
}
