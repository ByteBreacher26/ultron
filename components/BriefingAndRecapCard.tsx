"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Moon, Play, Sparkles, X } from "lucide-react";
import type { Note, TaskItem } from "@/lib/types";

function speakAloud(text: string) {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }
}

interface BriefingsPayload {
  todayBriefing: Note | null;
  recapPrompt: {
    completedToday: TaskItem[];
    questions: string[];
  };
}

const PLAYED_KEY_PREFIX = "ultron_briefing_played_";

export function BriefingAndRecapCard() {
  const [data, setData] = useState<BriefingsPayload | null>(null);
  const [played, setPlayed] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [createTask, setCreateTask] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/briefings")
      .then((r) => (r.ok ? r.json() : null))
      .then((json: BriefingsPayload | null) => {
        if (!active || !json) return;
        setData(json);
        if (json.todayBriefing) {
          const isPlayed =
            typeof window !== "undefined" &&
            localStorage.getItem(`${PLAYED_KEY_PREFIX}${json.todayBriefing.id}`) === "1";
          setPlayed(isPlayed);
        }
      })
      .catch(() => {});

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("recap") === "1") {
        setRecapOpen(true);
      }
    }
    return () => {
      active = false;
    };
  }, []);

  const handlePlayBriefing = () => {
    const note = data?.todayBriefing;
    if (!note) return;
    speakAloud(note.body);
    if (typeof window !== "undefined") {
      localStorage.setItem(`${PLAYED_KEY_PREFIX}${note.id}`, "1");
    }
    setPlayed(true);
  };

  const questions = data?.recapPrompt.questions ?? [
    "What was your biggest win today?",
    "What drained your energy today?",
    "What is your top priority for tomorrow?",
  ];

  const startRecapFlow = () => {
    setRecapOpen(true);
    setStep(0);
    setSavedMsg(null);
    const completed = data?.recapPrompt.completedToday.length ?? 0;
    const intro =
      completed > 0
        ? `You completed ${completed} task${completed === 1 ? "" : "s"} today. ${questions[0]}`
        : questions[0];
    speakAloud(intro);
  };

  const nextStep = () => {
    if (step < 2) {
      const next = step + 1;
      setStep(next);
      speakAloud(questions[next]);
    }
  };

  const saveJournal = async () => {
    setSaving(true);
    const res = await fetch("/api/briefings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_journal",
        win: answers[0],
        drained: answers[1],
        topPriority: answers[2],
        createTomorrowTask: createTask,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setSavedMsg("Journal saved" + (createTask && answers[2].trim() ? " & tomorrow's top task created." : "."));
      setAnswers(["", "", ""]);
      setStep(0);
    }
  };

  const showBriefingCard = Boolean(data?.todayBriefing && !played);

  if (!showBriefingCard && !recapOpen) {
    return (
      <div className="mb-3 flex justify-end">
        <button
          type="button"
          onClick={startRecapFlow}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/80 hover:bg-white/10"
        >
          <Moon className="h-3.5 w-3.5 text-indigo-300" />
          Evening recap
        </button>
      </div>
    );
  }

  return (
    <div className="mb-4 space-y-3">
      {showBriefingCard && data?.todayBriefing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-200">
              <Sparkles className="h-4 w-4" />
              Morning Briefing Ready
            </div>
            <p className="text-xs text-white/75 line-clamp-1">
              {data.todayBriefing.summary || data.todayBriefing.body}
            </p>
          </div>
          <button
            type="button"
            onClick={handlePlayBriefing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Play briefing
          </button>
        </div>
      )}

      {recapOpen && (
        <div className="rounded-xl border border-indigo-400/30 bg-indigo-950/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
              <Moon className="h-4 w-4" />
              Evening Voice Recap ({step + 1}/3)
            </div>
            <button
              type="button"
              onClick={() => setRecapOpen(false)}
              className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {data?.recapPrompt.completedToday && data.recapPrompt.completedToday.length > 0 && (
            <div className="text-xs text-white/70">
              Done today: {data.recapPrompt.completedToday.map((t) => t.title).join(", ")}
            </div>
          )}

          {savedMsg ? (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              {savedMsg}
            </div>
          ) : (
            <>
              <div className="text-sm font-medium text-white">{questions[step]}</div>
              <textarea
                rows={2}
                value={answers[step]}
                onChange={(e) => {
                  const next = [...answers];
                  next[step] = e.target.value;
                  setAnswers(next);
                }}
                placeholder="Type or dictate your answer..."
                className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-indigo-400"
              />
              {step === 2 && (
                <label className="flex items-center gap-2 text-xs text-white/80">
                  <input
                    type="checkbox"
                    checked={createTask}
                    onChange={(e) => setCreateTask(e.target.checked)}
                  />
                  Create tomorrow&apos;s top task from this answer
                </label>
              )}
              <div className="flex justify-end gap-2">
                {step < 2 ? (
                  <button
                    type="button"
                    onClick={nextStep}
                    className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
                  >
                    Next question
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveJournal()}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-black hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save journal"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
