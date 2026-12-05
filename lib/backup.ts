import "server-only";
import { createClient } from "@supabase/supabase-js";
import JSZip from "jszip";
import { getDocumentsAdapter } from "@/lib/integrations/documents";
import { createMemory, createTask, listMemories, listTasks } from "@/lib/integrations/memory";
import { getNotesAdapter } from "@/lib/integrations/notes";

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  notes: Array<{
    id?: string;
    title: string;
    body: string;
    kind?: string;
    tags?: string[];
    pinned?: boolean;
    createdAt?: string;
  }>;
  tasks: Array<{
    id?: string;
    title: string;
    done?: boolean;
    priority?: string;
    dueAt?: string;
    notes?: string;
    repeatRule?: string;
  }>;
  memories: Array<{
    id?: string;
    key: string;
    value: string;
  }>;
  documents: Array<Record<string, unknown>>;
}

export interface RestorePreview {
  dryRun: boolean;
  notes: { add: number; skip: number };
  tasks: { add: number; skip: number };
  memories: { add: number; skip: number };
  documents: { skip: number };
}

export interface SecurityStatus {
  lastBackupAt: string | null;
  lastKeyRotationAt: string | null;
  failedSignInCount: number;
}

const g = globalThis as unknown as {
  __ultronSecurityStatus?: SecurityStatus;
};

function getMemorySecurityStatus(): SecurityStatus {
  if (!g.__ultronSecurityStatus) {
    g.__ultronSecurityStatus = {
      lastBackupAt: null,
      lastKeyRotationAt: null,
      failedSignInCount: 0,
    };
  }
  return g.__ultronSecurityStatus;
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function getSecurityStatus(): Promise<SecurityStatus> {
  const mem = getMemorySecurityStatus();
  const supabase = getSupabaseAdmin();
  if (!supabase) return mem;

  try {
    const { data } = await supabase
      .from("memories")
      .select("key, value")
      .in("key", [
        "security_last_backup_at",
        "security_last_key_rotation_at",
        "security_failed_signin_count",
      ]);

    const map = new Map<string, string>();
    for (const row of data ?? []) {
      if (typeof row.key === "string" && typeof row.value === "string") {
        map.set(row.key, row.value);
      }
    }

    return {
      lastBackupAt: map.get("security_last_backup_at") ?? mem.lastBackupAt,
      lastKeyRotationAt: map.get("security_last_key_rotation_at") ?? mem.lastKeyRotationAt,
      failedSignInCount: Number(map.get("security_failed_signin_count") ?? mem.failedSignInCount) || 0,
    };
  } catch {
    return mem;
  }
}

export async function updateSecurityMetric(
  key: "security_last_backup_at" | "security_last_key_rotation_at" | "security_failed_signin_count",
  value: string,
): Promise<void> {
  const mem = getMemorySecurityStatus();
  if (key === "security_last_backup_at") mem.lastBackupAt = value;
  if (key === "security_last_key_rotation_at") mem.lastKeyRotationAt = value;
  if (key === "security_failed_signin_count") mem.failedSignInCount = Number(value) || 0;

  try {
    await createMemory(key, value);
  } catch {
    // Non-fatal
  }
}

export async function recordFailedSignIn(): Promise<void> {
  const current = await getSecurityStatus();
  await updateSecurityMetric("security_failed_signin_count", String(current.failedSignInCount + 1));
}

export async function buildBackupPayload(): Promise<BackupPayload> {
  const [notes, tasksRes, memRes, docs] = await Promise.all([
    getNotesAdapter().listNotes({ limit: 1000 }),
    listTasks(),
    listMemories(),
    getDocumentsAdapter().listDocuments(),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: notes.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      kind: n.kind,
      tags: n.tags,
      pinned: n.pinned,
      createdAt: n.createdAt,
    })),
    tasks: tasksRes.items.map((t) => ({
      id: t.id,
      title: t.title,
      done: t.done,
      priority: t.priority !== undefined ? String(t.priority) : undefined,
      dueAt: t.dueAt,
      notes: t.notes,
      repeatRule: t.repeatRule,
    })),
    memories: memRes.items
      .filter((m) => !m.key.startsWith("security_"))
      .map((m) => ({
        id: m.id,
        key: m.key,
        value: m.value,
      })),
    documents: docs.map((d) => ({ ...d })),
  };
}

function slugifyFilename(title: string, fallback: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return clean || fallback;
}

export async function buildBackupZipBuffer(): Promise<{ buffer: Buffer; payload: BackupPayload }> {
  const payload = await buildBackupPayload();
  const zip = new JSZip();

  zip.file("ultron-backup.json", JSON.stringify(payload, null, 2));

  const notesFolder = zip.folder("notes");
  payload.notes.forEach((note, idx) => {
    const slug = slugifyFilename(note.title, `note-${idx + 1}`);
    const frontmatter = [
      "---",
      `title: "${note.title.replace(/"/g, '\\"')}"`,
      note.kind ? `kind: ${note.kind}` : null,
      note.tags?.length ? `tags: [${note.tags.join(", ")}]` : null,
      note.createdAt ? `createdAt: ${note.createdAt}` : null,
      "---",
      "",
    ]
      .filter(Boolean)
      .join("\n");
    notesFolder?.file(`${slug}-${idx + 1}.md`, `${frontmatter}${note.body}\n`);
  });

  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { buffer, payload };
}

export async function parseBackupFile(fileName: string, bytes: ArrayBuffer): Promise<BackupPayload> {
  if (fileName.toLowerCase().endsWith(".zip")) {
    const zip = await JSZip.loadAsync(bytes);
    const jsonEntry = zip.file("ultron-backup.json");
    if (!jsonEntry) {
      throw new Error("Zip archive does not contain ultron-backup.json");
    }
    const text = await jsonEntry.async("string");
    return JSON.parse(text) as BackupPayload;
  }

  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as BackupPayload;
}

export async function restoreBackupPayload(
  payload: BackupPayload,
  dryRun: boolean,
): Promise<RestorePreview> {
  const [existingNotes, existingTasks, existingMemories] = await Promise.all([
    getNotesAdapter().listNotes({ limit: 1000 }),
    listTasks(),
    listMemories(),
  ]);

  const noteTitles = new Set(existingNotes.map((n) => n.title.trim().toLowerCase()));
  const taskTitles = new Set(existingTasks.items.map((t) => t.title.trim().toLowerCase()));
  const memoryKeys = new Set(existingMemories.items.map((m) => m.key.trim().toLowerCase()));

  let notesAdd = 0;
  let notesSkip = 0;
  for (const n of payload.notes ?? []) {
    if (!n.title || noteTitles.has(n.title.trim().toLowerCase())) {
      notesSkip++;
    } else {
      notesAdd++;
      if (!dryRun) {
        await getNotesAdapter().createNote({
          title: n.title,
          body: n.body ?? "",
          kind: (n.kind as Parameters<ReturnType<typeof getNotesAdapter>["createNote"]>[0]["kind"]) ?? "general",
          tags: n.tags ?? [],
          pinned: Boolean(n.pinned),
        });
      }
    }
  }

  let tasksAdd = 0;
  let tasksSkip = 0;
  for (const t of payload.tasks ?? []) {
    if (!t.title || taskTitles.has(t.title.trim().toLowerCase())) {
      tasksSkip++;
    } else {
      tasksAdd++;
      if (!dryRun) {
        const pNum = Number(t.priority);
        const priority: 1 | 2 | 3 = pNum === 1 || pNum === 2 || pNum === 3 ? pNum : 2;
        await createTask({
          title: t.title,
          priority,
          dueAt: t.dueAt,
          notes: t.notes,
        });
      }
    }
  }

  let memAdd = 0;
  let memSkip = 0;
  for (const m of payload.memories ?? []) {
    if (!m.key || memoryKeys.has(m.key.trim().toLowerCase())) {
      memSkip++;
    } else {
      memAdd++;
      if (!dryRun) {
        await createMemory(m.key, m.value ?? "");
      }
    }
  }

  return {
    dryRun,
    notes: { add: notesAdd, skip: notesSkip },
    tasks: { add: tasksAdd, skip: tasksSkip },
    memories: { add: memAdd, skip: memSkip },
    documents: { skip: (payload.documents ?? []).length },
  };
}
