import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { seedMemories, seedTasks } from "@/lib/seeds";
import type { IntegrationMode, MemoryItem, TaskItem } from "@/lib/types";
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
  return { mode: "live", item: { id: data.id, key: data.key, value: data.value, createdAt: data.created_at } };
}

export async function updateMemoryRecord(id: string, key: string, value: string): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("memories").update({ key, value }).eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

export async function deleteMemoryRecord(id: string): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("memories").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

export async function listTasks(): Promise<{ mode: IntegrationMode; items: TaskItem[] }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", items: seedTasks() };
  const { data, error } = await sb.from("tasks").select("id, title, due_at, done, source");
  if (error || !data) return { mode: "demo", items: seedTasks() };
  return {
    mode: "live",
    items: data.map((r) => ({
      id: r.id,
      title: r.title,
      dueAt: r.due_at ?? undefined,
      done: r.done,
      source: (r.source as TaskItem["source"]) ?? "manual",
    })),
  };
}

export async function createTask(title: string, dueAt?: string, source: TaskItem["source"] = "manual"): Promise<{ mode: IntegrationMode; item: TaskItem }> {
  const sb = getSupabase();
  if (!sb) {
    return { mode: "demo", item: { id: crypto.randomUUID(), title, dueAt, done: false, source } };
  }
  const { data, error } = await sb
    .from("tasks")
    .insert({ title, due_at: dueAt ?? null, done: false, source })
    .select("id, title, due_at, done, source")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create task");
  return {
    mode: "live",
    item: {
      id: data.id,
      title: data.title,
      dueAt: data.due_at ?? undefined,
      done: data.done,
      source: (data.source as TaskItem["source"]) ?? "manual",
    },
  };
}

export async function toggleTaskRecord(id: string, done: boolean): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("tasks").update({ done }).eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}

export async function deleteTaskRecord(id: string): Promise<{ mode: IntegrationMode; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { mode: "demo", ok: true };
  const { error } = await sb.from("tasks").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { mode: "live", ok: true };
}
