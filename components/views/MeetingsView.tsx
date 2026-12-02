"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bot, CalendarPlus, Check, ExternalLink, ListPlus, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HudBar } from "@/components/ultron/HudBar";
import { PageHeader } from "@/components/ultron/PageHeader";
import { ScreenCard, Tile } from "@/components/ultron/ScreenCard";
import { ModeBadge, StepChip } from "@/components/ultron/StepChip";
import { toast } from "@/components/ultron/Toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mockMeetingNotes } from "@/lib/integrations/mocks/calendar";
import { pop, stagger } from "@/lib/motion";
import { actions, useUltron } from "@/lib/store";
import { fmtDay, fmtRelative, fmtTime, isTodayIST, ymdIST } from "@/lib/time";
import type { CalendarEvent, IntegrationMode } from "@/lib/types";
import { cn } from "@/lib/utils";

const BOT_NAME = "Ultron (AI note-taker)";

type BotStatus = "idle" | "confirm" | "joining" | "in_call" | "done";
const STEPS: BotStatus[] = ["joining", "in_call", "done"];
const STEP_LABEL: Record<BotStatus, string> = { idle: "", confirm: "", joining: "Joining", in_call: "In call · recording", done: "Done" };

export function MeetingsView({ events, mode }: { events: CalendarEvent[]; mode: IntegrationMode }) {
  const today = events.filter((e) => isTodayIST(e.start));
  const upcoming = events.filter((e) => !isTodayIST(e.start));

  return (
    <div>
      <PageHeader label="Module · Meetings" title="Meetings" mode={mode} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ScreenCard url="calendar.google.com" badge={<ModeBadge mode={mode} />}>
          <Group title="Today" events={today} empty="No more meetings today." />
          <div className="h-6" />
          <Group title="Upcoming" events={upcoming} empty="Nothing in the next two weeks." />
        </ScreenCard>
        <CreateMeeting />
      </div>
    </div>
  );
}

function Group({ title, events, empty }: { title: string; events: CalendarEvent[]; empty: string }) {
  return (
    <div>
      <div className="hud-label mb-3 text-[#5B6785]">{title}</div>
      {events.length === 0 && <p className="text-sm text-[#5B6785]">{empty}</p>}
      <motion.div variants={stagger(0.05)} initial="hidden" animate="show" className="space-y-3">
        {events.map((e) => (
          <EventCard key={e.id} e={e} />
        ))}
      </motion.div>
    </div>
  );
}

function EventCard({ e }: { e: CalendarEvent }) {
  const [status, setStatus] = useState<BotStatus>("idle");
  const [added, setAdded] = useState(false);
  const paused = useUltron((s) => s.settings.paused);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const notes = mockMeetingNotes(e.title);

  const approve = () => {
    if (paused) return toast("Ultron is paused — tools are off", "error");
    actions.log("send_notetaker", { meetUrl: e.meetUrl, botName: BOT_NAME }, "Approved · demo bot simulated");
    setStatus("joining");
    timers.current.push(window.setTimeout(() => setStatus("in_call"), 2200));
    timers.current.push(
      window.setTimeout(() => {
        setStatus("done");
        toast("Meeting notes ready");
      }, 6000),
    );
  };

  const addTasks = () => {
    notes.actionItems.forEach((t) => actions.addTask(t, undefined, "meeting"));
    setAdded(true);
    toast(`${notes.actionItems.length} tasks added`);
  };

  const stepIdx = STEPS.indexOf(status);
  const others = e.attendees.filter((a) => a !== "you");

  return (
    <motion.div variants={pop}>
      <Tile>
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-[78px] shrink-0 rounded-xl bg-ink px-1.5 py-2 text-center text-white">
            <div className="whitespace-nowrap font-heading text-[13px] font-bold leading-none">{fmtTime(e.start).replace(" ", " ")}</div>
            <div className="hud-label mt-1 text-[9px]! text-mist">{isTodayIST(e.start) ? fmtRelative(e.start) : fmtDay(e.start).split(",")[0]}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-heading font-bold text-ink">{e.title}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-[#5B6785]">
              <span>
                {fmtTime(e.start)} – {fmtTime(e.end)}
                {!isTodayIST(e.start) && ` · ${fmtDay(e.start)}`}
              </span>
              {others.length > 0 && (
                <span className="flex items-center gap-1">
                  <Users className="size-3" /> {others.length} guest{others.length > 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>
          {e.meetUrl && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="border-line" render={<a href={e.meetUrl} target="_blank" rel="noreferrer" />} nativeButton={false}>
                <ExternalLink /> Meet
              </Button>
              {status === "idle" && (
                <Button size="sm" onClick={() => setStatus("confirm")}>
                  <Bot /> Send Ultron
                </Button>
              )}
            </div>
          )}
        </div>

        <AnimatePresence>
          {status === "confirm" && (
            <motion.div variants={pop} initial="hidden" animate="show" exit={{ opacity: 0 }} className="mt-3 rounded-2xl border border-ember/40 bg-[#FFF6EE] p-3">
              <div className="hud-label text-ember">Approval needed</div>
              <p className="mt-1 text-sm text-ink">
                A bot named <b>“{BOT_NAME}”</b> will join <span className="font-mono text-xs">{e.meetUrl}</span>, record and transcribe. Everyone in the call will see it&apos;s an AI note-taker.
              </p>
              <div className="mt-2.5 flex gap-2">
                <Button size="sm" onClick={approve}>
                  <Check /> Approve
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setStatus("idle")}>
                  <X /> Cancel
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {stepIdx >= 0 && (
          <div className="mt-3 rounded-2xl bg-paper p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-2 font-heading text-sm font-bold text-ink">
                <Bot className="size-4 text-ember" /> {BOT_NAME}
              </span>
              <StepChip tone={status === "done" ? "green" : "orange"}>{STEP_LABEL[status]}</StepChip>
            </div>
            <HudBar light value={(stepIdx + 1) / STEPS.length} segments={18} label={`Ultron · ${String(stepIdx + 1).padStart(2, "0")} / ${String(STEPS.length).padStart(2, "0")}`} />
          </div>
        )}

        <AnimatePresence>
          {status === "done" && (
            <motion.div variants={stagger(0.06)} initial="hidden" animate="show" className="mt-3 grid gap-3 md:grid-cols-3">
              <motion.div variants={pop} className="rounded-2xl border border-line p-3 md:col-span-3">
                <div className="hud-label mb-1 text-[#5B6785]">Summary</div>
                <p className="text-sm text-ink">{notes.summary}</p>
              </motion.div>
              <motion.div variants={pop} className="rounded-2xl border border-line p-3">
                <div className="hud-label mb-1.5 text-[#5B6785]">Decisions</div>
                <ul className="space-y-1 text-sm text-ink">
                  {notes.decisions.map((d) => (
                    <li key={d} className="flex gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-ok" />
                      {d}
                    </li>
                  ))}
                </ul>
              </motion.div>
              <motion.div variants={pop} className="rounded-2xl border border-line p-3 md:col-span-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="hud-label text-[#5B6785]">Action items</span>
                  <Button size="xs" onClick={addTasks} disabled={added}>
                    <ListPlus /> {added ? "Added" : "Add tasks"}
                  </Button>
                </div>
                <ul className="space-y-1 text-sm text-ink">
                  {notes.actionItems.map((a) => (
                    <li key={a} className="flex gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ember" />
                      {a}
                    </li>
                  ))}
                </ul>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </Tile>
    </motion.div>
  );
}

function CreateMeeting() {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(() => ymdIST(new Date()));
  const [time, setTime] = useState("17:00");
  const [duration, setDuration] = useState(30);
  const [guests, setGuests] = useState("");
  const paused = useUltron((s) => s.settings.paused);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!title.trim()) return toast("Give the meeting a title", "error");
    if (paused) return toast("Ultron is paused — tools are off", "error");
    const start = new Date(`${date}T${time}:00+05:30`);
    const list = guests
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);
    const payload = { title, start: start.toISOString(), durationMin: duration, guests: list.join(", "), addMeet: true };
    if (list.length) {
      actions.requestApproval({
        tool: "create_event",
        title: "Create meeting with guests",
        summary: `“${title}” · ${fmtDay(start)} ${fmtTime(start)} · ${duration} min · invites ${list.join(", ")}`,
        payload,
      });
      toast("Guests will get an invite — sent for approval");
    } else {
      actions.log("create_event", payload, "Created · demo (no guests, no approval needed)");
      toast(`Event created · ${fmtTime(start)} · demo`);
    }
    setTitle("");
    setGuests("");
  };

  return (
    <motion.form onSubmit={submit} variants={pop} initial="hidden" animate="show" className="glass h-fit space-y-3 p-5">
      <div className="flex items-center gap-2">
        <CalendarPlus className="size-5 text-ember" />
        <h3 className="font-heading text-lg font-bold text-white">Create meeting</h3>
      </div>
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="h-10 text-white" />
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 text-white" aria-label="Date" />
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-10 text-white" aria-label="Start time (IST)" />
      </div>
      <div className="flex gap-1 rounded-xl border border-white/15 p-1">
        {[15, 30, 45, 60].map((d) => (
          <button type="button" key={d} onClick={() => setDuration(d)} className={cn("flex-1 rounded-lg py-1.5 font-mono text-[11px] font-bold", duration === d ? "bg-white text-ink" : "text-mist")}>
            {d}m
          </button>
        ))}
      </div>
      <Input value={guests} onChange={(e) => setGuests(e.target.value)} placeholder="Guests (emails, comma separated)" className="h-10 text-white" />
      <p className="text-xs text-mist">Adds a Google Meet link. Inviting guests sends emails, so Ultron asks first.</p>
      <Button type="submit" className="w-full" size="lg">
        Create
      </Button>
    </motion.form>
  );
}
