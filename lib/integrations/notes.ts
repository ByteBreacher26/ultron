import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { IntegrationMode, Note, NoteActionItem, NoteKind, NoteSearchHit } from "@/lib/types";
import { cosineSimilarity, embedText } from "./embeddings";
import { mockNotes } from "./mocks/notes";

function buildNoteEmbedText(note: { title: string; summary: string; body: string }): string {
  return [note.title, note.summary, note.body.slice(0, 1500)].filter(Boolean).join("\n\n");
}

const THIRTY_DAYS_MS = 30 * 86_400_000;

function getSupabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

// In-memory store for server-side DEMO mode (client also syncs with localStorage)
let demoStore: Note[] | null = null;
function getDemoStore(): Note[] {
  if (!demoStore) {
    demoStore = mockNotes();
  }
  const cutoff = Date.now() - THIRTY_DAYS_MS;
  demoStore = demoStore.filter((n) => !n.deletedAt || new Date(n.deletedAt).getTime() > cutoff);
  return demoStore;
}

interface DbNoteRow {
  id: string;
  title: string;
  body: string;
  summary: string;
  kind: string;
  tags: string[] | null;
  action_items: NoteActionItem[] | null;
  pinned: boolean;
  source: string;
  source_ref: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function fromDbRow(row: DbNoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    summary: row.summary ?? "",
    kind: (row.kind as NoteKind) || "general",
    tags: Array.isArray(row.tags) ? row.tags : [],
    actionItems: Array.isArray(row.action_items) ? row.action_items : [],
    pinned: Boolean(row.pinned),
    source: row.source ?? "manual",
    sourceRef: row.source_ref ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

function toSearchHit(n: Note): NoteSearchHit {
  return {
    id: n.id,
    title: n.title,
    summary: n.summary || n.body.slice(0, 140),
    kind: n.kind,
    tags: n.tags,
    pinned: n.pinned,
    updatedAt: n.updatedAt,
  };
}

export interface ListNotesOptions {
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
  kind?: NoteKind;
  tag?: string;
  pinnedOnly?: boolean;
  from?: string;
  to?: string;
  limit?: number;
}

export interface CreateNoteInput {
  title?: string;
  body: string;
  summary?: string;
  kind?: NoteKind;
  tags?: string[];
  actionItems?: NoteActionItem[];
  pinned?: boolean;
  source?: string;
  sourceRef?: string | null;
}

export interface UpdateNoteInput {
  title?: string;
  body?: string;
  summary?: string;
  kind?: NoteKind;
  tags?: string[];
  actionItems?: NoteActionItem[];
  pinned?: boolean;
  deletedAt?: string | null;
}

export interface NotesAdapter {
  mode: IntegrationMode;
  listNotes(opts?: ListNotesOptions): Promise<Note[]>;
  searchNotes(query: string, limit?: number): Promise<NoteSearchHit[]>;
  searchNotesSemantic(query: string, limit?: number): Promise<NoteSearchHit[]>;
  reembedAllNotes(): Promise<{ total: number; updated: number; mode: IntegrationMode }>;
  getNote(id: string): Promise<Note | null>;
  getLastNote(kind?: NoteKind): Promise<Note | null>;
  createNote(input: CreateNoteInput): Promise<Note>;
  updateNote(id: string, patch: UpdateNoteInput): Promise<Note | null>;
  appendToNote(id: string, text: string): Promise<Note | null>;
  softDeleteNote(id: string): Promise<Note | null>;
  restoreNote(id: string): Promise<Note | null>;
  purgeExpiredTrash(): Promise<number>;
  createTasksFromNote(id: string): Promise<{ created: { id: string; title: string; source: string }[] }>;
  logAction(tool: string, input: Record<string, unknown>, result: Record<string, unknown>, ok?: boolean): Promise<void>;
}

function createDemoAdapter(): NotesAdapter {
  return {
    mode: "demo",
    async listNotes(opts = {}) {
      let items = [...getDemoStore()];
      if (opts.onlyDeleted) {
        items = items.filter((n) => Boolean(n.deletedAt));
      } else if (!opts.includeDeleted) {
        items = items.filter((n) => !n.deletedAt);
      }
      if (opts.kind) items = items.filter((n) => n.kind === opts.kind);
      if (opts.tag) {
        const t = opts.tag.toLowerCase();
        items = items.filter((n) => n.tags.some((nt) => nt.toLowerCase() === t));
      }
      if (opts.pinnedOnly) items = items.filter((n) => n.pinned);
      if (opts.from) {
        const fromMs = new Date(opts.from).getTime();
        items = items.filter((n) => new Date(n.createdAt).getTime() >= fromMs);
      }
      if (opts.to) {
        const toMs = new Date(opts.to).getTime();
        items = items.filter((n) => new Date(n.createdAt).getTime() <= toMs);
      }
      items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
      return opts.limit ? items.slice(0, opts.limit) : items;
    },

    async searchNotes(query, limit = 10) {
      const q = query.trim().toLowerCase();
      const active = getDemoStore().filter((n) => !n.deletedAt);
      if (!q) return active.slice(0, Math.min(limit, 10)).map(toSearchHit);
      const terms = q.split(/\s+/).filter(Boolean);
      const matched = active.filter((n) => {
        const hay = `${n.title}\n${n.body}\n${n.summary}\n${n.tags.join(" ")}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
      return matched.slice(0, Math.min(limit, 10)).map(toSearchHit);
    },

    async searchNotesSemantic(query, limit = 6) {
      const q = query.trim();
      const active = getDemoStore().filter((n) => !n.deletedAt);
      if (!q) return active.slice(0, Math.min(limit, 6)).map(toSearchHit);

      const qVec = await embedText(q, "RETRIEVAL_QUERY");
      const scored = await Promise.all(
        active.map(async (n) => {
          const docVec = await embedText(buildNoteEmbedText(n), "RETRIEVAL_DOCUMENT");
          return { hit: { ...toSearchHit(n), similarity: cosineSimilarity(qVec, docVec) } };
        }),
      );
      const semanticTop8 = scored
        .map((s) => s.hit)
        .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
        .slice(0, 8);

      const keywordTop8 = await this.searchNotes(q, 8);
      const merged = new Map<string, NoteSearchHit>();
      for (const hit of semanticTop8) {
        merged.set(hit.id, hit);
      }
      for (const hit of keywordTop8) {
        if (!merged.has(hit.id)) {
          merged.set(hit.id, { ...hit, similarity: 0.35 });
        }
      }
      return Array.from(merged.values())
        .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
        .slice(0, Math.min(limit, 6));
    },

    async reembedAllNotes() {
      const active = getDemoStore().filter((n) => !n.deletedAt);
      return { total: active.length, updated: active.length, mode: "demo" as const };
    },

    async getNote(id) {
      return getDemoStore().find((n) => n.id === id) ?? null;
    },

    async getLastNote(kind) {
      const active = getDemoStore()
        .filter((n) => !n.deletedAt && (!kind || n.kind === kind))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return active[0] ?? null;
    },

    async createNote(input) {
      const now = new Date().toISOString();
      const note: Note = {
        id: crypto.randomUUID(),
        title: input.title?.trim() || "Untitled note",
        body: input.body,
        summary: input.summary ?? "",
        kind: input.kind ?? "general",
        tags: input.tags ?? [],
        actionItems: input.actionItems ?? [],
        pinned: Boolean(input.pinned),
        source: input.source ?? "manual",
        sourceRef: input.sourceRef ?? null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      getDemoStore().unshift(note);
      return note;
    },

    async updateNote(id, patch) {
      const store = getDemoStore();
      const idx = store.findIndex((n) => n.id === id);
      if (idx === -1) return null;
      const updated: Note = {
        ...store[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      store[idx] = updated;
      return updated;
    },

    async appendToNote(id, text) {
      const note = await this.getNote(id);
      if (!note) return null;
      const sep = note.body.trim().length > 0 ? "\n\n" : "";
      return this.updateNote(id, { body: `${note.body}${sep}${text.trim()}` });
    },

    async softDeleteNote(id) {
      return this.updateNote(id, { deletedAt: new Date().toISOString(), pinned: false });
    },

    async restoreNote(id) {
      return this.updateNote(id, { deletedAt: null });
    },

    async purgeExpiredTrash() {
      const before = getDemoStore().length;
      const cutoff = Date.now() - THIRTY_DAYS_MS;
      demoStore = getDemoStore().filter((n) => !n.deletedAt || new Date(n.deletedAt).getTime() > cutoff);
      return before - demoStore.length;
    },

    async createTasksFromNote(id) {
      const note = await this.getNote(id);
      if (!note) return { created: [] };
      const items = note.actionItems.length > 0
        ? note.actionItems.map((a) => a.title)
        : [`Follow up on: ${note.title}`];
      return {
        created: items.map((title) => ({
          id: crypto.randomUUID(),
          title,
          source: `note:${note.id}`,
        })),
      };
    },

    async logAction() {
      // No-op in demo mode
    },
  };
}

function createSupabaseAdapter(sb: SupabaseClient): NotesAdapter {
  return {
    mode: "live",
    async listNotes(opts = {}) {
      let query = sb.from("notes").select("*");
      if (opts.onlyDeleted) {
        query = query.not("deleted_at", "is", null);
      } else if (!opts.includeDeleted) {
        query = query.is("deleted_at", null);
      }
      if (opts.kind) query = query.eq("kind", opts.kind);
      if (opts.tag) query = query.contains("tags", [opts.tag.toLowerCase()]);
      if (opts.pinnedOnly) query = query.eq("pinned", true);
      if (opts.from) query = query.gte("created_at", opts.from);
      if (opts.to) query = query.lte("created_at", opts.to);
      query = query.order("pinned", { ascending: false }).order("updated_at", { ascending: false });
      if (opts.limit) query = query.limit(opts.limit);

      const { data, error } = await query;
      if (error || !data) return [];
      return (data as DbNoteRow[]).map(fromDbRow);
    },

    async searchNotes(queryText, limit = 10) {
      const capped = Math.min(limit, 10);
      const q = queryText.trim();
      if (!q) {
        const recent = await this.listNotes({ limit: capped });
        return recent.map(toSearchHit);
      }

      // 1. Try Postgres FTS with 'simple' config (preserves Hindi/Hinglish tokens)
      const tsQuery = q.split(/\s+/).filter(Boolean).join(" & ");
      const { data: ftsData, error: ftsErr } = await sb
        .from("notes")
        .select("*")
        .is("deleted_at", null)
        .textSearch("title", tsQuery, { config: "simple" })
        .limit(capped);

      if (!ftsErr && ftsData && ftsData.length > 0) {
        return (ftsData as DbNoteRow[]).map(fromDbRow).map(toSearchHit);
      }

      // 2. ILIKE fallback across title and body for partial/Hinglish matches
      const pattern = `%${q.replace(/%/g, "\\%")}%`;
      const { data: ilikeData } = await sb
        .from("notes")
        .select("*")
        .is("deleted_at", null)
        .or(`title.ilike.${pattern},body.ilike.${pattern},summary.ilike.${pattern}`)
        .order("updated_at", { ascending: false })
        .limit(capped);

      return ((ilikeData ?? []) as DbNoteRow[]).map(fromDbRow).map(toSearchHit);
    },

    async searchNotesSemantic(queryText, limit = 6) {
      const q = queryText.trim();
      const capped = Math.min(limit, 6);
      if (!q) {
        const recent = await this.listNotes({ limit: capped });
        return recent.map(toSearchHit);
      }

      const qVec = await embedText(q, "RETRIEVAL_QUERY");
      const [rpcRes, keywordTop8] = await Promise.all([
        sb.rpc("match_notes", { query_embedding: qVec, match_count: 8 }),
        this.searchNotes(q, 8),
      ]);

      const merged = new Map<string, NoteSearchHit>();
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        for (const row of rpcRes.data as Array<{
          id: string;
          title: string;
          summary: string;
          kind: string;
          tags: string[] | null;
          pinned: boolean;
          updated_at: string;
          similarity: number;
        }>) {
          merged.set(row.id, {
            id: row.id,
            title: row.title,
            summary: row.summary ?? "",
            kind: (row.kind as NoteKind) || "general",
            tags: Array.isArray(row.tags) ? row.tags : [],
            pinned: Boolean(row.pinned),
            updatedAt: row.updated_at,
            similarity: typeof row.similarity === "number" ? row.similarity : 0,
          });
        }
      }

      for (const hit of keywordTop8) {
        if (!merged.has(hit.id)) {
          merged.set(hit.id, { ...hit, similarity: 0.35 });
        }
      }

      return Array.from(merged.values())
        .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
        .slice(0, capped);
    },

    async reembedAllNotes() {
      const all = await this.listNotes({ includeDeleted: false });
      const BATCH_SIZE = 20;
      let updated = 0;
      for (let i = 0; i < all.length; i += BATCH_SIZE) {
        const batch = all.slice(i, i + BATCH_SIZE);
        for (const note of batch) {
          try {
            const vec = await embedText(buildNoteEmbedText(note), "RETRIEVAL_DOCUMENT");
            const { error } = await sb.from("notes").update({ embedding: vec }).eq("id", note.id);
            if (!error) updated += 1;
          } catch {
            // Continue with remaining notes
          }
        }
        if (i + BATCH_SIZE < all.length) {
          await new Promise((r) => setTimeout(r, 300));
        }
      }
      return { total: all.length, updated, mode: "live" as const };
    },

    async getNote(id) {
      const { data } = await sb.from("notes").select("*").eq("id", id).single();
      return data ? fromDbRow(data as DbNoteRow) : null;
    },

    async getLastNote(kind) {
      let query = sb.from("notes").select("*").is("deleted_at", null);
      if (kind) query = query.eq("kind", kind);
      const { data } = await query.order("updated_at", { ascending: false }).limit(1).maybeSingle();
      return data ? fromDbRow(data as DbNoteRow) : null;
    },

    async createNote(input) {
      const { data, error } = await sb
        .from("notes")
        .insert({
          title: input.title?.trim() || "Untitled note",
          body: input.body,
          summary: input.summary ?? "",
          kind: input.kind ?? "general",
          tags: input.tags ?? [],
          action_items: input.actionItems ?? [],
          pinned: Boolean(input.pinned),
          source: input.source ?? "manual",
          source_ref: input.sourceRef ?? null,
        })
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "Failed to create note");
      const created = fromDbRow(data as DbNoteRow);
      try {
        const vec = await embedText(buildNoteEmbedText(created), "RETRIEVAL_DOCUMENT");
        await sb.from("notes").update({ embedding: vec }).eq("id", created.id);
      } catch {
        // Best-effort embedding
      }
      return created;
    },

    async updateNote(id, patch) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.title !== undefined) dbPatch.title = patch.title;
      if (patch.body !== undefined) dbPatch.body = patch.body;
      if (patch.summary !== undefined) dbPatch.summary = patch.summary;
      if (patch.kind !== undefined) dbPatch.kind = patch.kind;
      if (patch.tags !== undefined) dbPatch.tags = patch.tags;
      if (patch.actionItems !== undefined) dbPatch.action_items = patch.actionItems;
      if (patch.pinned !== undefined) dbPatch.pinned = patch.pinned;
      if (patch.deletedAt !== undefined) dbPatch.deleted_at = patch.deletedAt;

      const { data, error } = await sb.from("notes").update(dbPatch).eq("id", id).select("*").single();
      if (error || !data) return null;
      const updated = fromDbRow(data as DbNoteRow);
      if (patch.title !== undefined || patch.body !== undefined || patch.summary !== undefined) {
        try {
          const vec = await embedText(buildNoteEmbedText(updated), "RETRIEVAL_DOCUMENT");
          await sb.from("notes").update({ embedding: vec }).eq("id", updated.id);
        } catch {
          // Best-effort embedding
        }
      }
      return updated;
    },

    async appendToNote(id, text) {
      const existing = await this.getNote(id);
      if (!existing) return null;
      const sep = existing.body.trim().length > 0 ? "\n\n" : "";
      return this.updateNote(id, { body: `${existing.body}${sep}${text.trim()}` });
    },

    async softDeleteNote(id) {
      return this.updateNote(id, { deletedAt: new Date().toISOString(), pinned: false });
    },

    async restoreNote(id) {
      return this.updateNote(id, { deletedAt: null });
    },

    async purgeExpiredTrash() {
      const cutoff = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();
      const { data } = await sb.from("notes").delete().lt("deleted_at", cutoff).select("id");
      return data?.length ?? 0;
    },

    async createTasksFromNote(id) {
      const note = await this.getNote(id);
      if (!note) return { created: [] };
      const titles = note.actionItems.length > 0
        ? note.actionItems.map((a) => a.title)
        : [`Follow up on: ${note.title}`];
      const rows = titles.map((title) => ({
        title,
        done: false,
        source: `note:${note.id}`,
      }));
      const { data } = await sb.from("tasks").insert(rows).select("id, title, source");
      return { created: (data ?? []) as { id: string; title: string; source: string }[] };
    },

    async logAction(tool, input, result, ok = true) {
      await sb.from("action_log").insert({ tool, input, result, ok });
    },
  };
}

export function getNotesAdapter(): NotesAdapter {
  const sb = getSupabase();
  return sb ? createSupabaseAdapter(sb) : createDemoAdapter();
}
