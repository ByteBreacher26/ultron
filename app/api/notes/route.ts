import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getNotesAdapter } from "@/lib/integrations/notes";
import type { NoteKind } from "@/lib/types";

export async function GET(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const kind = searchParams.get("kind") as NoteKind | null;
  const tag = searchParams.get("tag") || undefined;
  const pinnedOnly = searchParams.get("pinned") === "1";
  const onlyDeleted = searchParams.get("trash") === "1";

  const adapter = getNotesAdapter();
  await adapter.purgeExpiredTrash();

  if (q) {
    const searchMode = searchParams.get("mode");
    const hits =
      searchMode === "smart"
        ? await adapter.searchNotesSemantic(q, 6)
        : await adapter.searchNotes(q, 10);
    return NextResponse.json({ mode: adapter.mode, notes: hits, isSearch: true, searchMode: searchMode === "smart" ? "smart" : "keyword" });
  }

  const notes = await adapter.listNotes({
    kind: kind || undefined,
    tag,
    pinnedOnly,
    onlyDeleted,
  });
  return NextResponse.json({ mode: adapter.mode, notes, isSearch: false });
}

export async function POST(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const body = await req.json().catch(() => ({}));
  const adapter = getNotesAdapter();
  const note = await adapter.createNote({
    title: typeof body.title === "string" ? body.title : undefined,
    body: typeof body.body === "string" ? body.body : "",
    summary: typeof body.summary === "string" ? body.summary : "",
    kind: body.kind,
    tags: Array.isArray(body.tags) ? body.tags : [],
    pinned: Boolean(body.pinned),
    source: typeof body.source === "string" ? body.source : "manual",
    sourceRef: typeof body.sourceRef === "string" ? body.sourceRef : null,
  });
  return NextResponse.json({ mode: adapter.mode, note }, { status: 201 });
}
