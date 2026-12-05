import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getNotesAdapter } from "@/lib/integrations/notes";

export async function POST() {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const adapter = getNotesAdapter();
  const result = await adapter.reembedAllNotes();
  return NextResponse.json(result);
}
