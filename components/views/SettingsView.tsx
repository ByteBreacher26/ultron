"use client";
import { signIn } from "next-auth/react";

import { motion } from "framer-motion";
import { Activity, Loader2, Power, RotateCcw, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { GlassPanel } from "@/components/ultron/GlassPanel";
import { NotificationsCard } from "@/components/views/NotificationsCard";
import { BriefingsSettingsPanel } from "@/components/BriefingsSettingsPanel";
import { SecurityBackupsPanel } from "@/components/SecurityBackupsPanel";
import { PageHeader } from "@/components/ultron/PageHeader";
import { ModeBadge, StepChip } from "@/components/ultron/StepChip";
import { toast } from "@/components/ultron/Toast";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { ServiceStatus } from "@/lib/integrations/status";
import { pop, stagger } from "@/lib/motion";
import { actions, useUltron, type Settings } from "@/lib/store";
import { fmtClock, fmtShortDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { speakText } from "@/lib/voice";

const SECRET_KEYS = /key|token|secret|password|auth/i;

function redact(input: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "••••" : v]));
}

function LinkedInConnectionControl() {
  const [status, setStatus] = useState<{ connected: boolean; name?: string; mode?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/linkedin/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setStatus(data);
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const li = params.get("linkedin");
    if (li === "connected") {
      toast("LinkedIn connected", "success");
    } else if (li === "error") {
      toast("LinkedIn connection failed", "error");
    }

    return () => {
      active = false;
    };
  }, []);

  if (status?.connected) {
    return (
      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
        <div className="min-w-0">
          <div className="text-xs font-medium text-white">LinkedIn Connected</div>
          <div className="truncate text-[11px] text-mist">{status.name ?? "LinkedIn Member"}</div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await fetch("/api/linkedin/status", { method: "DELETE" });
              if (res.ok) {
                setStatus({ connected: false });
                toast("LinkedIn disconnected", "success");
              }
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Disconnecting..." : "Disconnect"}
        </Button>
      </div>
    );
  }

  return (
    <Button
      variant="secondary"
      className="mt-2 w-full"
      onClick={() => {
        window.location.href = "/api/linkedin/auth";
      }}
    >
      Connect LinkedIn
    </Button>
  );
}

export function SettingsView({ statuses, voicePreview }: { statuses: ServiceStatus[]; voicePreview: string | null }) {
  const settings = useUltron((s) => s.settings);
  const log = useUltron((s) => s.actionLog);

  return (
    <div>
      <PageHeader label="System" title="Settings" />

      {/* Pause switch */}
      <motion.div
        variants={pop}
        initial="hidden"
        animate="show"
        className={cn("glass mb-6 flex flex-wrap items-center gap-4 p-5", settings.paused ? "border-danger/60! bg-danger/10!" : "")}
      >
        <div className={cn("grid size-12 place-items-center rounded-2xl", settings.paused ? "bg-danger text-white" : "bg-white/10 text-white")}>
          <Power className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-display text-lg uppercase tracking-tight text-white">{settings.paused ? "Ultron is paused" : "Pause Ultron"}</div>
          <p className="text-sm text-mist">Turns off every tool action — uploads, replies, meetings, calls. Chat still works.</p>
        </div>
        <Switch
          checked={settings.paused}
          onCheckedChange={(c) => {
            actions.setSetting("paused", c);
            toast(c ? "Ultron paused · all tools off" : "Ultron resumed", c ? "error" : "success");
          }}
          className="scale-150 data-checked:bg-danger!"
          aria-label="Pause Ultron"
        />
      </motion.div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <GlassPanel label="Integrations" title="Connections">
            <motion.div variants={stagger(0.04)} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2">
              {statuses.map((s) => (
                <IntegrationCard key={s.id} s={s} />
              ))}
            </motion.div>
          </GlassPanel>

          <GlassPanel label="Audit" title="Action log" action={<span className="hud-label text-mist">{log.length} entries</span>}>
            {log.length === 0 ? (
              <p className="py-6 text-center text-sm text-mist">No tool calls yet. Everything Ultron does shows up here.</p>
            ) : (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="hud-label sticky top-0 bg-[#0c1222] text-mist">
                    <tr>
                      <th className="py-2 pr-3 font-normal">Time</th>
                      <th className="py-2 pr-3 font-normal">Tool</th>
                      <th className="py-2 pr-3 font-normal">Input</th>
                      <th className="py-2 font-normal">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {log.map((e) => (
                      <tr key={e.id} className="border-t border-white/5 align-top">
                        <td className="whitespace-nowrap py-2 pr-3 font-mono text-[11px] text-mist">
                          {fmtShortDate(e.createdAt)} {fmtClock(e.createdAt)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-ember-soft">{e.tool}</td>
                        <td className="max-w-[240px] py-2 pr-3 font-mono text-[11px] text-[#C9D4EE]">
                          <span className="line-clamp-2 break-all">{JSON.stringify(redact(e.input))}</span>
                        </td>
                        <td className={cn("py-2 text-xs", e.ok ? "text-[#C9D4EE]" : "text-danger")}>{e.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassPanel>
        </div>

        <div className="space-y-6">
          <NotificationsCard />
          <BriefingsSettingsPanel />
          <SecurityBackupsPanel />
          <GlassPanel label="Behaviour" title="Toggles">
            <div className="space-y-1">
              <Toggle k="allowUploads" label="Allow uploads" hint="Adds the YouTube upload permission at next sign-in. Every upload still needs approval." settings={settings} />
              <div className="pt-2">
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                 const params = settings.allowUploads
                   ? {
                       scope:
                         "openid email profile https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/youtube.upload",
                     }
                   : undefined;
                 void signIn("google", { callbackUrl: "/settings" }, params);
               }}
                >
                  Sign in with Google
                </Button>
                <Button
                  variant="secondary"
                  className="mt-2 w-full"
                  onClick={() => {
                    const baseScope =
                      "openid email profile https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/calendar.events";
                    const uploadScope = settings.allowUploads ? " https://www.googleapis.com/auth/youtube.upload" : "";
                    const gmailScopes =
                      " https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose";
                    void signIn("google", { callbackUrl: "/settings" }, { scope: baseScope + uploadScope + gmailScopes });
                  }}
                >
                  Connect Gmail (Read + Drafts only)
                </Button>
                <LinkedInConnectionControl />
              </div>
              <Toggle k="autoSpeak" label="Auto-speak replies" hint="Ultron reads every answer aloud." settings={settings} />
              <Toggle k="wakeWord" label="Wake word" hint="“Hey Ultron” while this tab is open (Phase 3)." settings={settings} />
              <Toggle k="longTermMemory" label="Long-term memory" hint="Use saved memories in every chat." settings={settings} />
              <TelegramToggles />
            </div>
          </GlassPanel>

          <GlassPanel label="Voice" title="ElevenLabs">
            <div className="space-y-4">
              <div>
                <div className="hud-label text-mist">Voice ID (from env)</div>
                <div className="mt-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-mono text-sm text-white">{voicePreview ?? "not set — ELEVENLABS_VOICE_ID"}</div>
              </div>
              <label className="block">
                <div className="flex justify-between">
                  <span className="hud-label text-mist">Speed</span>
                  <span className="font-mono text-xs text-white">{settings.voiceSpeed.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.2}
                  step={0.05}
                  value={settings.voiceSpeed}
                  onChange={(e) => actions.setSetting("voiceSpeed", Number(e.target.value))}
                  className="mt-2 w-full accent-[#FF7A1A]"
                />
              </label>
              <Button
                variant="secondary"
                className="w-full"
                onClick={async () => {
                  const res = await speakText("Namaste Boss, Ultron voice system online hai.", settings.voiceSpeed, () => {});
                  if (res.error) toast(res.error, "error");
                  else toast(res.mode === "live" ? "Playing ElevenLabs voice" : "Playing browser voice (DEMO)", "success");
                }}
              >
                <Volume2 /> Test voice
              </Button>
            </div>
          </GlassPanel>

          <GlassPanel label="Semantic search" title="Notes embeddings">
            <p className="mb-3 text-sm text-mist">
              Backfill 768-d vector embeddings for all existing notes in batches of 20.
            </p>
            <ReembedNotesButton onToast={toast} />
          </GlassPanel>

          <GlassPanel label="Local data" title="Demo data">
            <p className="mb-3 text-sm text-mist">Memories, tasks, watchlist, approvals and the action log are stored in this browser until Supabase is connected.</p>
            <Button
              variant="destructive"
              onClick={() => {
                actions.resetDemo();
                toast("Demo data reset", "info");
              }}
            >
              <RotateCcw /> Reset demo data
            </Button>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}

function ReembedNotesButton({ onToast }: { onToast: (msg: string, kind?: "info" | "success" | "error") => void }) {
  const [running, setRunning] = useState(false);

  async function handleReembed() {
    setRunning(true);
    try {
      const res = await fetch("/api/notes/reembed", { method: "POST" });
      if (!res.ok) {
        onToast("Failed to re-embed notes", "error");
        return;
      }
      const data = await res.json();
      onToast(`Re-embedded ${data.updated ?? 0} of ${data.total ?? 0} notes (${data.mode ?? "demo"})`, "success");
    } catch {
      onToast("Failed to re-embed notes", "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <Button variant="outline" onClick={handleReembed} disabled={running}>
      {running ? "Re-embedding..." : "Re-embed all notes"}
    </Button>
  );
}

function TelegramToggles() {
  const [tg, setTg] = useState({ telegramPushEnabled: true, telegramVoiceReplies: false });

  useEffect(() => {
    fetch("/api/telegram/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { telegramPushEnabled?: boolean; telegramVoiceReplies?: boolean } | null) => {
        if (d) {
          setTg({
            telegramPushEnabled: Boolean(d.telegramPushEnabled),
            telegramVoiceReplies: Boolean(d.telegramVoiceReplies),
          });
        }
      })
      .catch(() => {});
  }, []);

  const update = (patch: Partial<typeof tg>) => {
    const next = { ...tg, ...patch };
    setTg(next);
    void fetch("/api/telegram/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  };

  return (
    <>
      <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
        <div>
          <div className="text-sm font-medium text-white">Send push notifications to Telegram</div>
          <div className="text-xs text-mist">Forward reminders and briefings to your Telegram bot.</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={tg.telegramPushEnabled}
          onClick={() => update({ telegramPushEnabled: !tg.telegramPushEnabled })}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
            tg.telegramPushEnabled ? "border-cyan/60 bg-cyan/30" : "border-white/15 bg-white/5"
          }`}
        >
          <span
            className={`absolute top-0.5 h-4.5 w-4.5 rounded-full transition ${
              tg.telegramPushEnabled ? "left-5.5 bg-cyan" : "left-0.5 bg-mist"
            }`}
          />
        </button>
      </div>
      <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3 last:border-b-0 last:pb-0">
        <div>
          <div className="text-sm font-medium text-white">Telegram voice replies</div>
          <div className="text-xs text-mist">Send an ElevenLabs MP3 voice note alongside text replies.</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={tg.telegramVoiceReplies}
          onClick={() => update({ telegramVoiceReplies: !tg.telegramVoiceReplies })}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
            tg.telegramVoiceReplies ? "border-cyan/60 bg-cyan/30" : "border-white/15 bg-white/5"
          }`}
        >
          <span
            className={`absolute top-0.5 h-4.5 w-4.5 rounded-full transition ${
              tg.telegramVoiceReplies ? "left-5.5 bg-cyan" : "left-0.5 bg-mist"
            }`}
          />
        </button>
      </div>
    </>
  );
}

function Toggle({ k, label, hint, settings }: { k: keyof Settings; label: string; hint: string; settings: Settings }) {
  const value = Boolean(settings[k]);
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl p-2.5 transition hover:bg-white/5">
      <div className="min-w-0 flex-1">
        <div className="font-heading text-sm font-bold text-white">{label}</div>
        <div className="text-xs text-mist">{hint}</div>
      </div>
      <Switch checked={value} onCheckedChange={(c) => actions.setSetting(k, c as never)} className="mt-1 data-checked:bg-ember!" />
    </label>
  );
}

function IntegrationCard({ s }: { s: ServiceStatus }) {
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [mode, setMode] = useState(s.mode);

  const test = async () => {
    setTesting(true);
    try {
      const r = await fetch(`/api/health/${s.id}`);
      const j = (await r.json()) as { mode: "live" | "demo" | "error"; message: string };
      setMode(j.mode);
      setMsg(j.message);
    } catch {
      setMode("error");
      setMsg("Network error — is the dev server running?");
    }
    setTesting(false);
  };

  return (
    <motion.div variants={pop} className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-heading font-bold text-white">{s.label}</div>
          <div className="hud-label mt-0.5 text-mist/80">Phase {s.phase}</div>
        </div>
        <ModeBadge mode={mode} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        {s.missing.length === 0 ? (
          <StepChip tone="green">Keys found</StepChip>
        ) : (
          s.missing.map((m) => (
            <span key={m} className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-mist">
              {m}
            </span>
          ))
        )}
      </div>
      {msg && <p className="mt-2 text-xs text-[#C9D4EE]">{msg}</p>}
      <Button size="sm" variant="ghost" className="mt-3 self-start border border-white/15 text-white" onClick={test} disabled={testing}>
        {testing ? <Loader2 className="animate-spin" /> : <Activity />} Test connection
      </Button>
    </motion.div>
  );
}
