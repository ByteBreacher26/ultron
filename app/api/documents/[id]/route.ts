import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getDocumentsAdapter } from "@/lib/integrations/documents";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const adapter = getDocumentsAdapter();
  const deleted = await adapter.deleteDocument(id);
  if (!deleted) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  await adapter.logAction("delete_document", { id }, { deleted: true });
  return NextResponse.json({ ok: true, id });
}
