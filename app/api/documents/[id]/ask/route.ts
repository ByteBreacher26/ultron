import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { askDocumentWithGemini, promptForStyle } from "@/lib/documents-ai";
import { getDocumentsAdapter } from "@/lib/integrations/documents";
import type { DocumentQuickStyle } from "@/lib/types";

const VALID_STYLES = new Set<DocumentQuickStyle>([
  "summary",
  "key_dates",
  "action_items",
  "quiz",
  "video_script",
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    question?: string;
    style?: string;
  };

  const style = body.style && VALID_STYLES.has(body.style as DocumentQuickStyle)
    ? (body.style as DocumentQuickStyle)
    : null;
  const question = body.question?.trim() || (style ? promptForStyle(style) : "");

  if (!question) {
    return NextResponse.json(
      { error: "Provide a question or valid style" },
      { status: 400 },
    );
  }

  const adapter = getDocumentsAdapter();
  const doc = await adapter.getDocument(id);
  if (!doc) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const result = await askDocumentWithGemini(doc, question);
  await adapter.logAction(
    "ask_document",
    { id: doc.id, name: doc.name, style: style ?? undefined },
    { answered: true, mode: result.mode },
  );

  return NextResponse.json(result);
}
