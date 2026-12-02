"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, CandlestickChart, Clapperboard, Ear, Mic, PhoneMissed, Send, ShieldAlert, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Caption } from "@/components/ultron/Caption";
import { ModeBadge } from "@/components/ultron/StepChip";
import { toast } from "@/components/ultron/Toast";
import { UltronCore, type CoreState } from "@/components/ultron/UltronCore";
import { Switch } from "@/components/ui/switch";
import { demoReply } from "@/lib/demo-brain";
import { pop, stagger } from "@/lib/motion";
import { actions, useUltron } from "@/lib/store";
import { fmtRelative } from "@/lib/time";
import { cn } from "@/lib/utils";

interface TodayData {
  nextMeeting?: { title: string; time: string; start: string };
  scheduledVideo?: { title: string; time: string };
  missedCalls: number;
  topMove?: { ticker: string; pct: number };
  subscribers: number;
  views28: number;
}

const CHIPS = ["Aaj ka briefing", "Channel analytics", "Next meeting", "Watchlist update", "Video idea do"];

interface Turn {
  role: "you" | "ultron";
  text: string;
}

export function CoreView({ today }: { today: TodayData }) {
  const settings = useUltron((s) => s.settings);
  const approvals = useUltron((s) => s.approvals);
  const tasks = useUltron((s) => s.tasks);
  const pending = approvals.filter((a) => a.status === "pending").length;

  const [core, setCore] = useState<CoreState>("idle");
  const [you, setYou] = useState("");
  const [reply, setReply] = useState("");
  const [history, setHistory] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));

  const send = (raw: string) => {
    const msg = raw.trim();
    if (!msg || core === "thinking") return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setText("");
    setYou(msg);
    setReply("");
    setCore("thinking");
    setHistory((h) => [...h, { role: "you", text: msg }]);

    const answer = settings.paused
      ? "Ultron paused hai. Settings mein jaake Pause switch off karo, phir main kaam shuru karta hoon."
      : demoReply(msg, {
          nextMeeting: today.nextMeeting,
          scheduledVideo: today.scheduledVideo,
          subscribers: today.subscribers,
          views28: today.views28,
          missedCalls: today.missedCalls,
          topMove: today.topMove,
          pendingApprovals: pending,
          openTasks: tasks.filter((t) => !t.done).length,
        });

    later(() => {
      setReply(answer);
      setHistory((h) => [...h, { role: "ultron", text: answer }]);
      if (!settings.paused) actions.log("chat (demo)", { message: msg }, "Answered from demo brain");
      const speakMs = answer.split(/\s+/).length * (1000 / 14) + 600;
      if (settings.muted || !settings.autoSpeak) {
        setCore("idle");
      } else {
        setCore("speaking");
        later(() => setCore("idle"), speakMs);
      }
    }, 1100);
  };

  const onMic = () => {
    if (core === "listening") {
      setCore("idle");
      return;
    }
    setCore("listening");
    toast("Mic visual only · voice input arrives in Phase 3", "info");
    later(() => setCore((c) => (c === "listening" ? "idle" : c)), 3500);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col items-center">
        {/* Orb */}
        <div className="relative mt-2 flex w-full justify-center">
          <div className="absolute left-0 top-2 hidden sm:block">
            <ModeBadge mode="demo" />
          </div>
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1, transition: { type: "spring", stiffness: 140, damping: 18 } }}
            className="aspect-square w-[min(78vw,430px)]"
          >
            <UltronCore state={core} size="100%" />
          </motion.div>
          <div className="hud-label absolute bottom-1 left-1/2 -translate-x-1/2 text-ion">
            {core === "idle" ? "Standing by" : core === "listening" ? "Listening…" : core === "thinking" ? "Processing" : "Speaking"}
          </div>
        </div>

        <Caption you={you} reply={reply} thinking={core === "thinking"} className="mt-4 min-h-[76px]" />

        {/* Controls */}
        <div className="mt-5 flex w-full max-w-2xl flex-col gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            className="glass flex items-center gap-2 rounded-full! p-1.5 pl-2"
          >
            <button
              type="button"
              onClick={onMic}
              aria-label={core === "listening" ? "Stop listening" : "Start listening"}
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-full transition",
                core === "listening" ? "bg-ion text-ink shadow-[0_0_24px_#3CC8FF]" : "bg-[linear-gradient(135deg,#FF7A1A,#FFB067)] text-ink shadow-[0_0_20px_rgba(255,122,26,.5)]",
              )}
            >
              <Mic className="size-5" />
            </button>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ultron se kuch bhi pucho…"
              aria-label="Type a command"
              className="min-w-0 flex-1 bg-transparent px-2 font-heading text-[15px] text-white outline-none placeholder:text-mist/70"
            />
            <button
              type="button"
              onClick={() => actions.setSetting("muted", !settings.muted)}
              aria-label={settings.muted ? "Unmute voice" : "Mute voice"}
              className="grid size-10 shrink-0 place-items-center rounded-full text-mist transition hover:bg-white/10 hover:text-white"
            >
              {settings.muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
            </button>
            <button type="submit" aria-label="Send" className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-ink transition hover:bg-white/90 disabled:opacity-40" disabled={!text.trim()}>
              <Send className="size-4" />
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <label className="flex items-center gap-2.5">
              <Switch checked={settings.wakeWord} onCheckedChange={(v) => actions.setSetting("wakeWord", v)} aria-label="Hey Ultron wake word" />
              <span className="flex items-center gap-1.5 font-heading text-sm text-white">
                <Ear className="size-4 text-ion" /> “Hey Ultron”
              </span>
              <span className="hud-label text-mist/70">{settings.wakeWord ? "Armed in Phase 3 · not listening yet" : "Off · not listening"}</span>
            </label>
          </div>

          <motion.div variants={stagger(0.05, 0.2)} initial="hidden" animate="show" className="flex flex-wrap justify-center gap-2">
            {CHIPS.map((c) => (
              <motion.button
                key={c}
                variants={pop}
                onClick={() => send(c)}
                className="rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 font-heading text-[13px] font-medium text-white transition hover:border-ember/60 hover:bg-ember/10 hover:text-ember-soft"
              >
                {c}
              </motion.button>
            ))}
          </motion.div>
        </div>
      </div>

      {/* Conversation log */}
      <div className="glass hidden max-h-[620px] flex-col p-4 xl:flex">
        <div className="hud-label mb-3 text-mist">Conversation</div>
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {history.length === 0 && <p className="mt-10 text-center text-sm text-mist">Try a quick action or type a command.</p>}
          <AnimatePresence initial={false}>
            {history.map((t, i) => (
              <motion.div
                key={i}
                variants={pop}
                initial="hidden"
                animate="show"
                className={cn(
                  "max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-relaxed",
                  t.role === "you" ? "self-end bg-white text-ink" : "self-start border border-white/10 bg-white/5 text-[#DCE5FA]",
                )}
              >
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {/* Today strip */}
      <div className="xl:col-span-2">
        <div className="hud-label mb-3 text-mist">Today</div>
        <motion.div variants={stagger(0.06, 0.3)} initial="hidden" animate="show" className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-5">
          <TodayCard href="/meetings" icon={<CalendarClock />} label="Next meeting" value={today.nextMeeting?.time ?? "—"} sub={today.nextMeeting ? `${today.nextMeeting.title} · ${fmtRelative(today.nextMeeting.start)}` : "Calendar clear"} />
          <TodayCard href="/youtube" icon={<Clapperboard />} label="Scheduled video" value={today.scheduledVideo?.time ?? "—"} sub={today.scheduledVideo?.title ?? "Nothing scheduled"} />
          <TodayCard href="/calls" icon={<PhoneMissed />} label="Missed calls" value={String(today.missedCalls)} sub="Ultron took messages" />
          <TodayCard
            href="/stocks"
            icon={<CandlestickChart />}
            label="Top stock move"
            value={today.topMove ? `${today.topMove.pct >= 0 ? "+" : ""}${today.topMove.pct.toFixed(2)}%` : "—"}
            valueClass={today.topMove && today.topMove.pct < 0 ? "text-danger" : "text-ok"}
            sub={today.topMove?.ticker ?? ""}
          />
          <TodayCard href="#approvals" icon={<ShieldAlert />} label="Pending approvals" value={String(pending)} sub={pending ? "Tap the bell to review" : "All clear"} accent={pending > 0} />
        </motion.div>
      </div>
    </div>
  );
}

function TodayCard({ href, icon, label, value, sub, valueClass, accent }: { href: string; icon: React.ReactNode; label: string; value: string; sub: string; valueClass?: string; accent?: boolean }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="hud-label text-[#5B6785]">{label}</span>
        <span className={cn("grid size-8 place-items-center rounded-xl bg-paper text-ink [&_svg]:size-4", accent && "bg-ember text-ink")}>{icon}</span>
      </div>
      <div className={cn("mt-2 font-heading text-2xl font-bold text-ink", valueClass)}>{value}</div>
      <div className="mt-0.5 line-clamp-2 text-xs text-[#5B6785]">{sub}</div>
    </>
  );
  const cls = "screen-card light-scope block min-w-[220px] snap-start rounded-[22px]! p-4 transition hover:-translate-y-0.5";
  return (
    <motion.div variants={pop}>
      {href.startsWith("/") ? (
        <Link href={href} className={cls}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </motion.div>
  );
}
