import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { deleteLinkedInToken, getLinkedInStatus } from "@/lib/integrations/linkedin";

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const status = await getLinkedInStatus();
  return NextResponse.json(status);
}

export async function DELETE() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  await deleteLinkedInToken();
  return NextResponse.json({ connected: false });
}
