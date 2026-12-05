import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import {
  ALLOWED_DOCUMENT_MIMES,
  getDocumentsAdapter,
  MAX_DOCUMENT_BYTES,
  normalizeDocumentMime,
} from "@/lib/integrations/documents";

export async function GET() {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const adapter = getDocumentsAdapter();
  const documents = await adapter.listDocuments();
  return NextResponse.json({ mode: adapter.mode, documents });
}

export async function POST(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file field" }, { status: 400 });
  }

  if (file.size === 0) {
    return NextResponse.json({ error: "File is empty" }, { status: 400 });
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return NextResponse.json(
      { error: "File exceeds 20 MB maximum size" },
      { status: 413 },
    );
  }

  const mime = normalizeDocumentMime(file.type || "", file.name);
  if (!ALLOWED_DOCUMENT_MIMES.has(mime)) {
    return NextResponse.json(
      { error: "Unsupported file type. Allowed: PDF, TXT, MD, PNG, JPG" },
      { status: 415 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const adapter = getDocumentsAdapter();
  const doc = await adapter.uploadDocument({
    name: file.name || "Untitled",
    mime,
    bytes,
  });

  await adapter.logAction("upload_document", { name: doc.name, mime: doc.mime, sizeBytes: doc.sizeBytes }, { id: doc.id });

  return NextResponse.json({ mode: adapter.mode, document: doc }, { status: 201 });
}
