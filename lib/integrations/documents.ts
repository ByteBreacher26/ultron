import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { DocumentRecord, IntegrationMode } from "@/lib/types";
import { DEMO_DOCUMENT_TEXT, mockDocumentRecord } from "./mocks/documents";

export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_DOCUMENT_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
]);

export function normalizeDocumentMime(mime: string, filename: string): string {
  const m = mime.toLowerCase().split(";")[0].trim();
  if (ALLOWED_DOCUMENT_MIMES.has(m)) return m;
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "text/markdown";
  if (lower.endsWith(".txt")) return "text/plain";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return m;
}

function getSupabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

interface DbDocumentRow {
  id: string;
  name: string;
  mime: string;
  size_bytes: number;
  storage_path: string | null;
  pages: number | null;
  gemini_file_uri: string | null;
  gemini_file_expires_at: string | null;
  created_at: string;
}

function fromDbRow(row: DbDocumentRow): DocumentRecord {
  return {
    id: row.id,
    name: row.name,
    mime: row.mime,
    sizeBytes: row.size_bytes,
    storagePath: row.storage_path,
    pages: row.pages,
    geminiFileUri: row.gemini_file_uri,
    geminiFileExpiresAt: row.gemini_file_expires_at,
    createdAt: row.created_at,
  };
}

// Local / demo mode: keep only the current document in memory
let localCurrentDoc: { record: DocumentRecord; bytes: Buffer } | null = null;

function getLocalEntry(): { record: DocumentRecord; bytes: Buffer } {
  if (!localCurrentDoc) {
    localCurrentDoc = {
      record: mockDocumentRecord(),
      bytes: Buffer.from(DEMO_DOCUMENT_TEXT, "utf8"),
    };
  }
  return localCurrentDoc;
}

export interface DocumentsAdapter {
  mode: IntegrationMode;
  listDocuments(): Promise<DocumentRecord[]>;
  getDocument(id: string): Promise<DocumentRecord | null>;
  uploadDocument(input: {
    name: string;
    mime: string;
    bytes: Buffer;
    pages?: number | null;
  }): Promise<DocumentRecord>;
  deleteDocument(id: string): Promise<boolean>;
  getDocumentBytes(doc: DocumentRecord): Promise<Buffer | null>;
  updateGeminiFileCache(id: string, uri: string, expiresAt: string): Promise<void>;
  logAction(
    tool: string,
    input: Record<string, unknown>,
    result: Record<string, unknown>,
    ok?: boolean,
  ): Promise<void>;
}

export function getDocumentsAdapter(): DocumentsAdapter {
  const sb = getSupabase();

  if (!sb) {
    return {
      mode: "demo",
      async listDocuments() {
        return [getLocalEntry().record];
      },
      async getDocument(id) {
        const entry = getLocalEntry();
        return entry.record.id === id ? entry.record : null;
      },
      async uploadDocument({ name, mime, bytes, pages = null }) {
        const record: DocumentRecord = {
          id: `local-${crypto.randomUUID()}`,
          name,
          mime,
          sizeBytes: bytes.byteLength,
          storagePath: null,
          pages,
          geminiFileUri: null,
          geminiFileExpiresAt: null,
          createdAt: new Date().toISOString(),
        };
        localCurrentDoc = { record, bytes };
        return record;
      },
      async deleteDocument(id) {
        if (localCurrentDoc && localCurrentDoc.record.id === id) {
          localCurrentDoc = null;
          return true;
        }
        return false;
      },
      async getDocumentBytes(doc) {
        const entry = getLocalEntry();
        return entry.record.id === doc.id ? entry.bytes : null;
      },
      async updateGeminiFileCache(id, uri, expiresAt) {
        if (localCurrentDoc && localCurrentDoc.record.id === id) {
          localCurrentDoc.record.geminiFileUri = uri;
          localCurrentDoc.record.geminiFileExpiresAt = expiresAt;
        }
      },
      async logAction() {
        // No-op in local/demo mode
      },
    };
  }

  return {
    mode: "live",
    async listDocuments() {
      const { data, error } = await sb
        .from("documents")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data as DbDocumentRow[]).map(fromDbRow);
    },
    async getDocument(id) {
      const { data, error } = await sb
        .from("documents")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? fromDbRow(data as DbDocumentRow) : null;
    },
    async uploadDocument({ name, mime, bytes, pages = null }) {
      const id = crypto.randomUUID();
      const safeName = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "document";
      const storagePath = `${id}/${safeName}`;

      const { error: uploadErr } = await sb.storage
        .from("documents")
        .upload(storagePath, bytes, { contentType: mime, upsert: false });
      if (uploadErr) throw new Error(`Storage upload failed: ${uploadErr.message}`);

      const { data, error: dbErr } = await sb
        .from("documents")
        .insert({
          id,
          name,
          mime,
          size_bytes: bytes.byteLength,
          storage_path: storagePath,
          pages,
        })
        .select("*")
        .single();

      if (dbErr) {
        await sb.storage.from("documents").remove([storagePath]);
        throw new Error(`Database insert failed: ${dbErr.message}`);
      }
      return fromDbRow(data as DbDocumentRow);
    },
    async deleteDocument(id) {
      const existing = await this.getDocument(id);
      if (!existing) return false;
      if (existing.storagePath) {
        await sb.storage.from("documents").remove([existing.storagePath]);
      }
      const { error } = await sb.from("documents").delete().eq("id", id);
      if (error) throw new Error(error.message);
      return true;
    },
    async getDocumentBytes(doc) {
      if (!doc.storagePath) return null;
      const { data, error } = await sb.storage.from("documents").download(doc.storagePath);
      if (error || !data) return null;
      const ab = await data.arrayBuffer();
      return Buffer.from(ab);
    },
    async updateGeminiFileCache(id, uri, expiresAt) {
      await sb
        .from("documents")
        .update({
          gemini_file_uri: uri,
          gemini_file_expires_at: expiresAt,
        })
        .eq("id", id);
    },
    async logAction(tool, input, result, ok = true) {
      try {
        await sb.from("action_log").insert({ tool, input, result, ok });
      } catch {
        // Best-effort logging
      }
    },
  };
}
