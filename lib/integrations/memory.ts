import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { seedMemories, seedTasks } from "@/lib/seeds";
import { nextOccurrenceIso } from "@/lib/tasks-repeat";
import type { IntegrationMode, MemoryItem, TaskItem } from "@/lib/types";
import { cosineSimilarity, embedText } from "./embeddings";
import { hasEnv } from "./status";

export function supabaseMode(): IntegrationMode {
  return hasEnv("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY") ? "live" : "demo";
}

function getSupabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Top-k relevance selection for system prompt injection. */
export function selectTopKMemories<T extends { key: string; value: string }>(
  memories: T[],
  query: string,
  k = 8,
): T[] {
  if (memories.length <= k) return memories;
  const terms = query
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);
  if (terms.length === 0) return memories.slice(0, k);

  return [...memories]
    .map((m) => {
      const hay = `${m.key} ${m.value}`.toLowerCase();
      const score = terms.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
      return { m, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.m);
}

/** Semantic top-k selection for system prompt injection when memories > 30. */
export async function selectSemanticMemories<T extends { id?: string; key: string; value: string }>(
  memories: T[],
  query: string,
  k = 10,
): Promise<T[]> {
  if (memories.length <= k) return memories;
  const q = query.trim();
  if (!q) return memories.slice(0, k);

  const qVec = await embedText(q, "RETRIEVAL_QUERY");
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.rpc("match_memories", {
        query_embedding: qVec,
        match_count: k,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const byId = new Map(memories.map((m) => [m.id, m]));
        const matched = (data as Array<{ id: string; key: string; value: string }>)
          .map((r) => byId.get(r.id) ?? ({ id: r.id, key: r.key, value: r.value } as T));
        return matched.slice(0, k);
      }
    } catch {
      // Fall back to in-process cosine similarity
    }
  }

  const scored = await Promise.all(
    memories.map(async (m) => {
      const vec = await embedText(`${m.key}: ${m.value}`, "RETRIEVAL_DOCUMENT");
      return { m, score: cosineSimilarity(qVec, vec) };
    }),
  );
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.m);
}

/** Lightweight heuristic to auto-suggest "Save this?" memories from user messages. */
export function suggestMemoryFromMessage(message: string): { key: string; value: string } | null {
  const m = message.trim();
  if (m.length < 12 || m.length > 240) return null;
  const match =
    m.match(/(?:my|mera|meri)\s+(name|naam|channel|niche|goal|schedule|timezone|voice|style)\s+(?:is|hai)\s+(.+)/i) ??
    m.match(/(?:i prefer|i like|mujhe pasand hai|remember that)\s+(.+)/i);
  if (!match) return null;
  if (match[2]) {
    return { key: match[1].slice(0, 30), value: match[2].replace(/[.!?]+$/, "").trim() };
  }
  return { key: "Preference", value: match[1].replace(/[.!?]+$/, "").trim() };
}

export async function listMemories(): Promise<{ mode: IntegrationMode; items: MemoryItem[] }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", items: seedMemories() };
  const { data, error } = await sb.from("memories").select("id, key, value, created_at").order("created_at", { ascending: true });
  if (error || !data) return { mode: "demo", items: seedMemories() };
  return {
    mode: "live",
    items: data.map((r) => ({ id: r.id, key: r.key, value: r.value, createdAt: r.created_at })),
  };
}

export async function createMemory(key: string, value: string): Promise<{ mode: IntegrationMode; item: MemoryItem }> {
  const sb = getSupabase();
  if (!sb) {
    return { mode: "demo", item: { id: crypto.randomUUID(), key, value, createdAt: new Date().toISOString() } };
  }
  const { data, error } = await sb.from("memories").insert({ key, value }).select("id, key, value, created_at").single();
  if (error || !data) throw new Error(error?.message ?? "Failed to save memory");
  try {
    const vec = await embedText(`${key}: ${value}`, "RETRIEVAL_DOCUMENT");
    await sb.from("memories").update({ embedding: vec }).eq("id", data.id);
  } catch {
    // Best-effort embedding
  }
  return { mode: "live", item: { id: data.id, key: data.key, value: data.value, createdAt: data.created_at } };
}

export async function updateMemoryRecord(id: string, key: string, value: string): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("memories").update({ key, value }).eq("id", id);
  if (error) throw new Error(error.message);
  try {
    const vec = await embedText(`${key}: ${value}`, "RETRIEVAL_DOCUMENT");
    await sb.from("memories").update({ embedding: vec }).eq("id", id);
  } catch {
    // Best-effort embedding
  }
  return { mode: "live", ok: true };
}

export async function deleteMemoryRecord(id: string): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("memories").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

const TASK_SELECT =
  "id, title, notes, priority, project, due_at, remind_at, repeat_rule, reminded_at, done, done_at, source";

function mapTaskRow(r: Record<string, unknown>): TaskItem {
  const p = Number(r.priority ?? 2);
  return {
    id: String(r.id),
    title: String(r.title),
    notes: r.notes ? String(r.notes) : undefined,
    priority: (p === 1 || p === 2 || p === 3 ? p : 2) as 1 | 2 | 3,
    project: r.project ? String(r.project) : undefined,
    dueAt: r.due_at ? String(r.due_at) : undefined,
    remindAt: r.remind_at ? String(r.remind_at) : undefined,
    repeatRule: r.repeat_rule ? String(r.repeat_rule) : undefined,
    remindedAt: r.reminded_at ? String(r.reminded_at) : undefined,
    done: Boolean(r.done),
    doneAt: r.done_at ? String(r.done_at) : undefined,
    source: r.source ? String(r.source) : "manual",
  };
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  priority?: 1 | 2 | 3;
  project?: string;
  dueAt?: string;
  remindAt?: string;
  repeatRule?: string;
  source?: string;
}

export async function listTasks(): Promise<{ mode: IntegrationMode; items: TaskItem[] }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", items: seedTasks() };
  const { data, error } = await sb.from("tasks").select(TASK_SELECT).order("due_at", { ascending: true, nullsFirst: false });
  if (error || !data) return { mode: "demo", items: seedTasks() };
  return {
    mode: "live",
    items: data.map((r) => mapTaskRow(r as Record<string, unknown>)),
  };
}

export async function createTask(
  titleOrInput: string | CreateTaskInput,
  dueAt?: string,
  source = "manual",
): Promise<{ mode: IntegrationMode; item: TaskItem }> {
  const input: CreateTaskInput =
    typeof titleOrInput === "string"
      ? { title: titleOrInput, dueAt, source, priority: 2 }
      : titleOrInput;

  const sb = getSupabase();
  if (!sb) {
    return {
      mode: "demo",
      item: {
        id: crypto.randomUUID(),
        title: input.title,
        notes: input.notes,
        priority: input.priority ?? 2,
        project: input.project,
        dueAt: input.dueAt,
        remindAt: input.remindAt,
        repeatRule: input.repeatRule,
        done: false,
        source: input.source ?? "manual",
      },
    };
  }
  const { data, error } = await sb
    .from("tasks")
    .insert({
      title: input.title,
      notes: input.notes ?? null,
      priority: input.priority ?? 2,
      project: input.project ?? null,
      due_at: input.dueAt ?? null,
      remind_at: input.remindAt ?? null,
      repeat_rule: input.repeatRule ?? null,
      done: false,
      source: input.source ?? "manual",
    })
    .select(TASK_SELECT)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create task");
  return {
    mode: "live",
    item: mapTaskRow(data as Record<string, unknown>),
  };
}

export async function updateTaskRecord(
  id: string,
  fields: Partial<Omit<TaskItem, "id">>,
): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const patch: Record<string, unknown> = {};
  if (fields.title !== undefined) patch.title = fields.title;
  if (fields.notes !== undefined) patch.notes = fields.notes;
  if (fields.priority !== undefined) patch.priority = fields.priority;
  if (fields.project !== undefined) patch.project = fields.project;
  if (fields.dueAt !== undefined) patch.due_at = fields.dueAt;
  if (fields.remindAt !== undefined) patch.remind_at = fields.remindAt;
  if (fields.repeatRule !== undefined) patch.repeat_rule = fields.repeatRule;
  if (fields.done !== undefined) {
    patch.done = fields.done;
    patch.done_at = fields.done ? new Date().toISOString() : null;
  }
  const { error } = await sb.from("tasks").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

export async function toggleTaskRecord(
  id: string,
  done: boolean,
): Promise<{ mode: IntegrationMode; ok: boolean; nextTask?: TaskItem }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };

  const doneAt = done ? new Date().toISOString() : null;
  const { data: updated, error } = await sb
    .from("tasks")
    .update({ done, done_at: doneAt })
    .eq("id", id)
    .select(TASK_SELECT)
    .single();
  if (error) throw new Error(error.message);

  let nextTask: TaskItem | undefined;
  if (done && updated?.repeat_rule) {
    const nextDue = updated.due_at ? nextOccurrenceIso(updated.due_at, updated.repeat_rule) : undefined;
    const nextRemind = updated.remind_at ? nextOccurrenceIso(updated.remind_at, updated.repeat_rule) : undefined;
    const created = await createTask({
      title: updated.title,
      notes: updated.notes ?? undefined,
      priority: (updated.priority ?? 2) as 1 | 2 | 3,
      project: updated.project ?? undefined,
      dueAt: nextDue,
      remindAt: nextRemind,
      repeatRule: updated.repeat_rule,
      source: updated.source ?? "manual",
    });
    nextTask = created.item;
  }

  return { mode: "live", ok: true, nextTask };
}

export async function deleteTaskRecord(id: string): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("tasks").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

export interface PushSubRecord {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function savePushSubscription(sub: PushSubRecord): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb
    .from("push_subscriptions")
    .upsert({ endpoint: sub.endpoint, keys: sub.keys }, { onConflict: "endpoint" });
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

export async function listPushSubscriptions(): Promise<{ mode: IntegrationMode; items: PushSubRecord[] }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", items: [] };
  const { data, error } = await sb.from("push_subscriptions").select("endpoint, keys");
  if (error || !data) return { mode: "live", items: [] };
  return {
    mode: "live",
    items: data.map((r) => ({ endpoint: r.endpoint, keys: r.keys as { p256dh: string; auth: string } })),
  };
}

export async function listDueReminders(): Promise<TaskItem[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const nowIso = new Date().toISOString();
  const { data, error } = await sb
    .from("tasks")
    .select(TASK_SELECT)
    .eq("done", false)
    .is("reminded_at", null)
    .lte("remind_at", nowIso);
  if (error || !data) return [];
  return data.map((r) => mapTaskRow(r as Record<string, unknown>));
}

export async function markTaskReminded(id: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  await sb.from("tasks").update({ reminded_at: new Date().toISOString() }).eq("id", id);
}
