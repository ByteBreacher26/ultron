"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Plus, Radio, Trash2, Volume2 } from "lucide-react";
import { useState } from "react";
import { Highlight } from "@/components/ultron/Caption";
import { GlassPanel } from "@/components/ultron/GlassPanel";
import { PageHeader } from "@/components/ultron/PageHeader";
import { ScreenCard } from "@/components/ultron/ScreenCard";
import { ModeBadge } from "@/components/ultron/StepChip";
import { toast } from "@/components/ultron/Toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { composeBriefing, type BriefingInput } from "@/lib/briefing";
import { pop, stagger } from "@/lib/motion";
import { actions, useUltron } from "@/lib/store";
import { fmtDay, fmtTime, isTodayIST } from "@/lib/time";
import type { TaskItem } from "@/lib/types";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

const SOURCE_STYLE: Record<TaskItem["source"], string> = {
  manual: "bg-[#EEF0F6] text-[#5B6785]",
  meeting: "bg-volt/10 text-volt",
  chat: "bg-ember/15 text-[#C2520A]",
  briefing: "bg-ok/10 text-[#15803D]",
};

export function TasksView({ briefing }: { briefing: BriefingInput }) {
  const tasks = useUltron((s) => s.tasks);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [lines, setLines] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);

  const generate = async () => {
    setLoading(true);
    await new Promise((r) => setTimeout(r, 1000));
    setLines(composeBriefing(briefing, tasks));
    actions.log("daily_briefing", {}, "Briefing composed (demo)");
    setLoading(false);
  };

  return (
    <div>
      <PageHeader label="Module · Tasks" title="Tasks & Briefing" mode="demo" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <ScreenCard url="tasks.ultron.local" badge={<ModeBadge mode="demo" />}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              actions.addTask(title.trim(), due ? new Date(`${due}:00+05:30`).toISOString() : undefined);
              setTitle("");
              setDue("");
              toast("Task added");
            }}
            className="mb-4 flex flex-col gap-2 sm:flex-row"
          >
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task…" className="h-10 flex-1 bg-white" />
            <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="h-10 bg-white sm:w-56" aria-label="Due (IST)" />
            <Button type="submit" className="h-10">
              <Plus /> Add
            </Button>
          </form>

          <div className="hud-label mb-2 text-[#5B6785]">Open · {open.length}</div>
          <motion.ul variants={stagger(0.03)} initial="hidden" animate="show" className="space-y-2">
            <AnimatePresence initial={false}>
              {open.map((t) => (
                <TaskRow key={t.id} t={t} />
              ))}
            </AnimatePresence>
            {open.length === 0 && <li className="py-4 text-center text-sm text-[#5B6785]">All clear. 🎉</li>}
          </motion.ul>

          <button onClick={() => setShowDone((s) => !s)} className="hud-label mt-5 text-[#5B6785] hover:text-ink">
            {showDone ? "▾" : "▸"} Done · {done.length}
          </button>
          {showDone && (
            <ul className="mt-2 space-y-2">
              {done.map((t) => (
                <TaskRow key={t.id} t={t} />
              ))}
            </ul>
          )}
        </ScreenCard>

        <GlassPanel label="Daily briefing" title="Aaj ka briefing" className="h-fit">
          <p className="text-sm text-mist">Calendar + channel stats + calls + watchlist + tasks, turned into a short spoken summary.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={generate} disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <Radio />} Generate briefing
            </Button>
            <Button variant="secondary" disabled={!lines} onClick={() => toast("Spoken briefing arrives with ElevenLabs in Phase 3", "info")}>
              <Volume2 /> Play
            </Button>
          </div>
          <AnimatePresence>
            {lines && (
              <motion.ol variants={stagger(0.08)} initial="hidden" animate="show" className="mt-4 space-y-2">
                {lines.map((l, i) => (
                  <motion.li key={i} variants={pop} className="rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 font-heading text-[14px] leading-snug text-white">
                    <Highlight text={l} />
                  </motion.li>
                ))}
              </motion.ol>
            )}
          </AnimatePresence>
        </GlassPanel>
      </div>
    </div>
  );
}

function TaskRow({ t }: { t: TaskItem }) {
  const now = useNow(60_000);
  const overdue = now > 0 && !t.done && t.dueAt && new Date(t.dueAt).getTime() < now;
  return (
    <motion.li layout variants={pop} exit={{ opacity: 0, x: 20 }} className="group flex items-center gap-3 rounded-2xl border border-line bg-white px-3 py-2.5">
      <button
        onClick={() => actions.toggleTask(t.id)}
        aria-label={t.done ? "Mark as open" : "Mark as done"}
        className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition", t.done ? "border-ok bg-ok text-white" : "border-[#C7CEDF] hover:border-ember")}
      >
        {t.done && <span className="text-[11px] leading-none">✓</span>}
      </button>
      <div className="min-w-0 flex-1">
        <div className={cn("text-sm font-medium text-ink", t.done && "text-[#9AA3B8] line-through")}>{t.title}</div>
        {t.dueAt && (
          <div className={cn("font-mono text-[11px]", overdue ? "text-danger" : "text-[#5B6785]")}>
            {isTodayIST(t.dueAt) ? `Today ${fmtTime(t.dueAt)}` : `${fmtDay(t.dueAt)} · ${fmtTime(t.dueAt)}`}
            {overdue && " · overdue"}
          </div>
        )}
      </div>
      <span className={cn("rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider", SOURCE_STYLE[t.source])}>{t.source}</span>
      <button onClick={() => actions.deleteTask(t.id)} aria-label="Delete task" className="text-[#9AA3B8] opacity-0 transition hover:text-danger group-hover:opacity-100 max-md:opacity-100">
        <Trash2 className="size-3.5" />
      </button>
    </motion.li>
  );
}
