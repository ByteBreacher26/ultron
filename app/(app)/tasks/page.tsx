"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Circle,
  ExternalLink,
  Folder,
  Loader2,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/ultron/PageHeader";
import { GlassPanel } from "@/components/ultron/GlassPanel";
import { toast } from "@/components/ultron/Toast";
import type { TaskItem } from "@/lib/types";
import { cn } from "@/lib/utils";

type ViewTab = "today" | "upcoming" | "overdue" | "projects" | "done";

interface ParsedChips {
  title: string;
  due_at?: string | null;
  remind_at?: string | null;
  priority?: 1 | 2 | 3;
  repeat_rule?: string | null;
  project?: string | null;
}

function sourceHref(source: string): string | null {
  if (source.startsWith("note:")) return "/notes";
  if (source.startsWith("meeting:") || source === "meeting") return "/meetings";
  if (source.startsWith("call:")) return "/calls";
  return null;
}

function formatIst(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewTab>("today");
  const [input, setInput] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parsed, setParsed] = useState<ParsedChips | null>(null);
  const toastedIds = useRef<Set<string>>(new Set());

  const loadTasks = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks");
      const data = (await res.json()) as { items?: TaskItem[] };
      setTasks(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  // In-app toast check for due reminders while open
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      for (const t of tasks) {
        if (!t.done && t.remindAt && !t.remindedAt && !toastedIds.current.has(t.id)) {
          if (new Date(t.remindAt).getTime() <= now) {
            toastedIds.current.add(t.id);
            toast(`Reminder: ${t.title}`, t.priority === 1 ? "error" : "info");
          }
        }
      }
    };
    check();
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [tasks]);

  async function handleParse(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setParsing(true);
    try {
      const res = await fetch("/api/tasks/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as { parsed?: ParsedChips };
      setParsed(data.parsed ?? { title: text, priority: 2 });
    } finally {
      setParsing(false);
    }
  }

  async function handleSaveParsed() {
    if (!parsed) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: parsed.title,
        dueAt: parsed.due_at ?? undefined,
        remindAt: parsed.remind_at ?? undefined,
        priority: parsed.priority ?? 2,
        repeatRule: parsed.repeat_rule ?? undefined,
        project: parsed.project ?? undefined,
        source: "manual",
      }),
    });
    const data = (await res.json()) as { item?: TaskItem };
    if (data.item) {
      setTasks((prev) => [data.item!, ...prev]);
      toast("Task added");
    }
    setInput("");
    setParsed(null);
  }

  async function toggleDone(task: TaskItem) {
    const nextDone = !task.done;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t)));
    const res = await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: task.id, done: nextDone }),
    });
    const data = (await res.json()) as { nextTask?: TaskItem };
    if (data.nextTask) {
      setTasks((prev) => [data.nextTask!, ...prev]);
      toast("Next repeating task created");
    }
  }

  async function deleteTask(id: string) {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    toast("Task deleted");
  }

  const filtered = useMemo(() => {
    const now = new Date();
    const todayStr = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return tasks.filter((t) => {
      if (view === "done") return t.done;
      if (t.done) return false;
      if (view === "projects") return Boolean(t.project);
      if (!t.dueAt) return view === "today";
      const dueStr = new Date(t.dueAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      if (view === "overdue") return new Date(t.dueAt) < now && dueStr < todayStr;
      if (view === "today") return dueStr === todayStr;
      if (view === "upcoming") return dueStr > todayStr;
      return true;
    });
  }, [tasks, view]);

  const tabs: { id: ViewTab; label: string }[] = [
    { id: "today", label: "Today" },
    { id: "upcoming", label: "Upcoming" },
    { id: "overdue", label: "Overdue" },
    { id: "projects", label: "Projects" },
    { id: "done", label: "Done" },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageHeader label="Daily Driver" title="Tasks & Reminders" />

      <GlassPanel label="Quick Add" title="Natural-language task">
        <form onSubmit={handleParse} className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. Every Tuesday 6 PM remind me to edit #YouTube"
            className="flex-1 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={parsing || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {parsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Parse
          </button>
        </form>

        {parsed && (
          <div className="mt-3 rounded-lg border border-border/70 bg-background/40 p-3 space-y-2">
            <div className="text-sm font-medium">{parsed.title}</div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-medium",
                  parsed.priority === 1
                    ? "bg-orange-500/20 text-orange-400"
                    : parsed.priority === 3
                      ? "bg-muted text-muted-foreground"
                      : "bg-primary/15 text-primary",
                )}
              >
                P{parsed.priority ?? 2}
              </span>
              {parsed.due_at && (
                <span className="rounded-full bg-muted px-2 py-0.5">Due: {formatIst(parsed.due_at)}</span>
              )}
              {parsed.remind_at && (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5">
                  <Bell className="h-3 w-3" /> {formatIst(parsed.remind_at)}
                </span>
              )}
              {parsed.repeat_rule && (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5">
                  <Repeat className="h-3 w-3" /> {parsed.repeat_rule}
                </span>
              )}
              {parsed.project && (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5">
                  <Folder className="h-3 w-3" /> {parsed.project}
                </span>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleSaveParsed}
                className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
              >
                <Plus className="h-3.5 w-3.5" /> Save Task
              </button>
              <button
                type="button"
                onClick={() => setParsed(null)}
                className="rounded-md border border-border px-3 py-1 text-xs text-muted-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </GlassPanel>

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setView(t.id)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              view === t.id
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <GlassPanel label="List" title={tabs.find((t) => t.id === view)?.label ?? "Tasks"}>
        {loading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">Loading tasks…</div>
        ) : filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">No tasks in this view.</div>
        ) : (
          <ul className="divide-y divide-border/50">
            {filtered.map((task) => {
              const href = sourceHref(task.source);
              return (
                <li key={task.id} className="flex items-start justify-between gap-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleDone(task)}
                    className="mt-0.5 shrink-0 text-muted-foreground hover:text-primary"
                    aria-label="Toggle complete"
                  >
                    {task.done ? (
                      <CheckCircle2 className="h-5 w-5 text-primary" />
                    ) : (
                      <Circle
                        className={cn(
                          "h-5 w-5",
                          task.priority === 1 && "text-orange-400",
                        )}
                      />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      className={cn(
                        "text-sm font-medium",
                        task.done && "line-through text-muted-foreground",
                        !task.done && task.priority === 1 && "text-orange-400",
                      )}
                    >
                      {task.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {task.dueAt && <span>Due {formatIst(task.dueAt)}</span>}
                      {task.remindAt && (
                        <span className="inline-flex items-center gap-1">
                          <Bell className="h-3 w-3" /> {formatIst(task.remindAt)}
                        </span>
                      )}
                      {task.repeatRule && (
                        <span className="inline-flex items-center gap-1 text-primary">
                          <Repeat className="h-3 w-3" /> {task.repeatRule}
                        </span>
                      )}
                      {task.project && (
                        <span className="inline-flex items-center gap-1">
                          <Folder className="h-3 w-3" /> {task.project}
                        </span>
                      )}
                      {href && (
                        <Link href={href} className="inline-flex items-center gap-0.5 text-primary hover:underline">
                          {task.source} <ExternalLink className="h-2.5 w-2.5" />
                        </Link>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => deleteTask(task.id)}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    aria-label="Delete task"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </GlassPanel>
    </div>
  );
}
