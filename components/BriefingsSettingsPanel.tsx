"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import type { BriefingsSettings } from "@/lib/briefings";
import type { Note } from "@/lib/types";

interface BriefingsResponse {
  settings: BriefingsSettings;
  latest: {
    briefing: Note | null;
    journal: Note | null;
    review: Note | null;
  };
}

export function BriefingsSettingsPanel() {
  const [data, setData] = useState<BriefingsResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/briefings");
    if (res.ok) {
      setData(await res.json());
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (key: keyof BriefingsSettings) => {
    if (!data) return;
    const next = !data.settings[key];
    setBusy(key);
    setMessage(null);
    const res = await fetch("/api/briefings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [key]: next }),
    });
    if (res.ok) {
      const json = await res.json();
      setData((prev) => (prev ? { ...prev, settings: json.settings } : prev));
    }
    setBusy(null);
  };

  const generateNow = async (
    action: "generate_briefing" | "generate_recap_test" | "generate_weekly",
    label: string,
  ) => {
    setBusy(action);
    setMessage(null);
    const res = await fetch("/api/briefings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setMessage(`${label} note created.`);
      await load();
    } else {
      setMessage(`Failed to generate ${label.toLowerCase()}.`);
    }
    setBusy(null);
  };

  const jobs: Array<{
    key: keyof BriefingsSettings;
    label: string;
    schedule: string;
    action: "generate_briefing" | "generate_recap_test" | "generate_weekly";
    latest: Note | null | undefined;
  }> = [
    {
      key: "briefingEnabled",
      label: "Morning Briefing",
      schedule: "Daily 01:00 UTC (06:30 IST)",
      action: "generate_briefing",
      latest: data?.latest.briefing,
    },
    {
      key: "recapEnabled",
      label: "Evening Recap & Journal",
      schedule: "Daily 15:00 UTC (20:30 IST)",
      action: "generate_recap_test",
      latest: data?.latest.journal,
    },
    {
      key: "weeklyEnabled",
      label: "Sunday Weekly Review",
      schedule: "Sundays 03:30 UTC (09:00 IST)",
      action: "generate_weekly",
      latest: data?.latest.review,
    },
  ];

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            Briefings, Journal &amp; Weekly Review
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Toggle scheduled jobs, test generation now, and preview the latest saved note.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-accent"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {message && (
        <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
          {message}
        </div>
      )}

      <div className="space-y-3">
        {jobs.map((job) => {
          const enabled = data?.settings[job.key] ?? true;
          const isGenerating = busy === job.action;
          return (
            <div
              key={job.key}
              className="rounded-lg border border-border/80 bg-background/50 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium">{job.label}</div>
                  <div className="text-xs text-muted-foreground">{job.schedule}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy === job.key || !data}
                    onClick={() => void toggle(job.key)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      enabled
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {enabled ? "Enabled" : "Paused"}
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void generateNow(job.action, job.label)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent disabled:opacity-50"
                  >
                    {isGenerating && <Loader2 className="h-3 w-3 animate-spin" />}
                    Generate now
                  </button>
                </div>
              </div>
              {job.latest ? (
                <div className="rounded-md bg-muted/40 p-2.5 text-xs space-y-1">
                  <div className="font-medium text-foreground">{job.latest.title}</div>
                  <p className="text-muted-foreground line-clamp-3 whitespace-pre-line">
                    {job.latest.body}
                  </p>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground italic">
                  No output saved yet.
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
