import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getNotesAdapter } from "@/lib/integrations/notes";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  const adapter = getNotesAdapter();
  const note = await adapter.getNote(id);
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ mode: adapter.mode, note });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const adapter = getNotesAdapter();

  if (body.restore === true) {
    const restored = await adapter.restoreNote(id);
    if (!restored) return NextResponse.json({ error: "Note not found" }, { status: 404 });
    return NextResponse.json({ mode: adapter.mode, note: restored });
  }

  const updated = await adapter.updateNote(id, {
    title: body.title,
    body: body.body,
    summary: body.summary,
    kind: body.kind,
    tags: body.tags,
    actionItems: body.actionItems,
    pinned: body.pinned,
  });
  if (!updated) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ mode: adapter.mode, note: updated });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  const adapter = getNotesAdapter();
  const deleted = await adapter.softDeleteNote(id);
  if (!deleted) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ mode: adapter.mode, note: deleted });
}
