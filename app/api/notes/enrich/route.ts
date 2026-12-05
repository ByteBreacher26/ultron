import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getNotesAdapter } from "@/lib/integrations/notes";
import { bodyChangedSignificantly, enrichNoteWithGemini } from "@/lib/notes-enrichment";

export async function POST(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { id, prevBody = "", isVoice = false, force = false } = await req.json().catch(() => ({}));
  if (!id || typeof id !== "string") {
    return NextResponse.json({ error: "Missing note id" }, { status: 400 });
  }

  const adapter = getNotesAdapter();
  const note = await adapter.getNote(id);
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });

  if (!force && prevBody && !bodyChangedSignificantly(prevBody, note.body)) {
    return NextResponse.json({ skipped: true, reason: "Body changed by <= 20%", note });
  }

  const all = await adapter.listNotes({ limit: 50 });
  const existingTags = Array.from(new Set(all.flatMap((n) => n.tags)));
  const enriched = await enrichNoteWithGemini({
    body: note.body,
    isVoice: Boolean(isVoice || note.source === "voice"),
    existingTags,
  });

  const updated = await adapter.updateNote(note.id, {
    title: note.title === "Untitled note" || !note.title.trim() || isVoice ? enriched.title : note.title,
    body: enriched.cleanedBody ?? note.body,
    summary: enriched.summary,
    kind: note.kind === "general" ? enriched.kind : note.kind,
    tags: note.tags.length > 0 ? note.tags : enriched.tags,
    actionItems: enriched.actionItems.length > 0 ? enriched.actionItems : note.actionItems,
  });

  return NextResponse.json({ skipped: false, note: updated });
}
