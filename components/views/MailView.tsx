"use client";

import { ExternalLink, Loader2, Mail, RefreshCw, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { GlassPanel } from "@/components/ultron/GlassPanel";
import { ModeBadge } from "@/components/ultron/StepChip";
import { toast } from "@/components/ultron/Toast";
import type { MailCategory, MailThreadDetail, MailThreadSummary } from "@/lib/integrations/mocks/gmail";
import type { IntegrationMode } from "@/lib/types";
import { cn } from "@/lib/utils";

type TabKey = "important" | "brand_deal" | "needs_reply" | "newsletter";
type Tone = "friendly" | "formal" | "short" | "negotiate";

const TABS: { key: TabKey; label: string }[] = [
  { key: "important", label: "Important" },
  { key: "brand_deal", label: "Brand deals" },
  { key: "needs_reply", label: "Needs reply" },
  { key: "newsletter", label: "Newsletters" },
];

const TONES: Tone[] = ["friendly", "formal", "short", "negotiate"];

export function MailView({
  initialItems,
  initialMode,
  needsConnect: initialNeedsConnect,
}: {
  initialItems: MailThreadSummary[];
  initialMode: IntegrationMode;
  needsConnect?: boolean;
}) {
  const [items, setItems] = useState<MailThreadSummary[]>(initialItems);
  const [mode, setMode] = useState<IntegrationMode>(initialMode);
  const [needsConnect, setNeedsConnect] = useState(Boolean(initialNeedsConnect));
  const [tab, setTab] = useState<TabKey>("important");
  const [query, setQuery] = useState("");
  const [loadingList, setLoadingList] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(initialItems[0]?.threadId ?? null);
  const [thread, setThread] = useState<MailThreadDetail | null>(null);
  const [summary, setSummary] = useState<string>("");
  const [loadingThread, setLoadingThread] = useState(false);

  const [tone, setTone] = useState<Tone>("friendly");
  const [instructions, setInstructions] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastDraftUrl, setLastDraftUrl] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const byTab = items.filter((i) => i.category === (tab as MailCategory));
    return byTab.length > 0 ? byTab : items;
  }, [items, tab]);

  async function refreshList(q?: string) {
    setLoadingList(true);
    try {
      const url = q ? `/api/mail?q=${encodeURIComponent(q)}` : "/api/mail";
      const res = await fetch(url);
      const data = await res.json();
      if (data.mode) setMode(data.mode);
      if (data.needsConnect) {
        setNeedsConnect(true);
        setItems([]);
      } else {
        setNeedsConnect(false);
        setItems(data.items ?? []);
      }
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    if (!selectedId) {
      setThread(null);
      setSummary("");
      return;
    }
    let cancelled = false;
    setLoadingThread(true);
    setLastDraftUrl(null);
    fetch(`/api/mail/${encodeURIComponent(selectedId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.thread) {
          setThread(data.thread);
          setSummary(data.summary ?? "");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  async function handleDraftReply() {
    if (!selectedId || !instructions.trim()) return;
    setSavingDraft(true);
    try {
      const res = await fetch("/api/mail/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: selectedId, instructions: instructions.trim(), tone }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast(data.error || "Could not save draft", "error");
        return;
      }
      setLastDraftUrl(data.gmailUrl ?? "https://mail.google.com/mail/u/0/#drafts");
      toast("Saved to Gmail Drafts ✓");
      setInstructions("");
    } catch {
      toast("Failed to save draft", "error");
    } finally {
      setSavingDraft(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="hud-label text-mist">Inbox Assistant · Read + Drafts Only</div>
          <h1 className="font-display text-2xl font-semibold text-snow">Mail</h1>
        </div>
        <div className="flex items-center gap-2">
          <ModeBadge mode={mode} />
          <Button variant="secondary" size="sm" onClick={() => void refreshList(query)} disabled={loadingList}>
            <RefreshCw className={cn("mr-1.5 size-3.5", loadingList && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {needsConnect && (
        <GlassPanel label="Gmail" title="Connect Gmail in Settings">
          <p className="text-sm text-mist">
            Gmail read &amp; draft permissions haven&apos;t been granted yet.{" "}
            <Link href="/settings" className="text-ember underline">
              Connect Gmail in Settings
            </Link>{" "}
            to view your live inbox.
          </p>
        </GlassPanel>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => {
            const count = items.filter((i) => i.category === t.key).length;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "rounded-full border px-3 py-1.5 font-mono text-xs transition",
                  tab === t.key
                    ? "border-ember bg-ember/15 text-ember"
                    : "border-white/10 bg-white/5 text-mist hover:text-snow",
                )}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        <form
          className="flex w-full max-w-xs gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void refreshList(query);
          }}
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Gmail..."
            className="h-9 bg-white/5 text-sm"
          />
          <Button type="submit" size="sm" variant="secondary" aria-label="Search mail">
            <Search className="size-4" />
          </Button>
        </form>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Thread list */}
        <GlassPanel label="Threads" title={`${filtered.length} messages`} className="lg:col-span-5">
          <div className="space-y-2">
            {filtered.length === 0 ? (
              <p className="text-sm text-mist">No messages in this view.</p>
            ) : (
              filtered.map((m) => (
                <button
                  key={m.threadId}
                  onClick={() => setSelectedId(m.threadId)}
                  className={cn(
                    "w-full rounded-xl border p-3 text-left transition",
                    selectedId === m.threadId
                      ? "border-ember/60 bg-ember/10"
                      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-snow">{m.from}</span>
                    {m.unread && <span className="size-2 shrink-0 rounded-full bg-ember" />}
                  </div>
                  <div className="mt-1 truncate text-sm font-medium text-snow">{m.subject}</div>
                  <div className="mt-1 line-clamp-2 text-xs text-mist">{m.snippet}</div>
                </button>
              ))
            )}
          </div>
        </GlassPanel>

        {/* Thread detail + AI summary + Draft reply */}
        <GlassPanel label="Thread" title={thread?.subject ?? "Select a thread"} className="lg:col-span-7">
          {loadingThread ? (
            <div className="flex items-center gap-2 py-8 text-sm text-mist">
              <Loader2 className="size-4 animate-spin" /> Loading thread...
            </div>
          ) : !thread ? (
            <div className="flex items-center gap-2 py-8 text-sm text-mist">
              <Mail className="size-4" /> Select an email thread to view its AI summary and draft a reply.
            </div>
          ) : (
            <div className="space-y-4">
              {summary && (
                <div className="rounded-xl border border-ember/30 bg-ember/10 p-3">
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ember">
                    <Sparkles className="size-3.5" /> AI Summary
                  </div>
                  <p className="whitespace-pre-line text-sm text-snow">{summary}</p>
                </div>
              )}

              <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {thread.messages.map((msg) => (
                  <div key={msg.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="mb-1.5 flex items-center justify-between text-xs text-mist">
                      <span className="font-medium text-snow">{msg.from}</span>
                      <span>{new Date(msg.date).toLocaleString()}</span>
                    </div>
                    <p className="whitespace-pre-line text-sm text-snow/90">{msg.body}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider text-mist">Draft reply</span>
                  <div className="flex flex-wrap gap-1.5">
                    {TONES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTone(t)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 font-mono text-[11px] capitalize transition",
                          tone === t
                            ? "border-ember bg-ember/20 text-ember"
                            : "border-white/10 bg-white/5 text-mist hover:text-snow",
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <Textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Tell Ultron what to say (e.g. 'Yes, Friday 4 PM works, send the brief')..."
                  rows={3}
                  className="bg-white/5 text-sm"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button onClick={() => void handleDraftReply()} disabled={savingDraft || !instructions.trim()}>
                    {savingDraft ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
                    Save to Gmail Drafts
                  </Button>

                  {lastDraftUrl && (
                    <a
                      href={lastDraftUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-ember hover:underline"
                    >
                      Open in Gmail <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
