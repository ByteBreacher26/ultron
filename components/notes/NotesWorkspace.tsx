"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Download, FileText, Pin, Plus, Search, Sparkles, Trash2, Wand2 } from "lucide-react";
import { NOTE_TEMPLATES } from "@/lib/integrations/mocks/notes";
import type { Note, NoteKind } from "@/lib/types";
import { QuickCaptureFab } from "./QuickCaptureFab";

type FilterChip = "all" | "pinned" | "idea" | "meeting" | "journal" | "script" | "lecture" | "trash";

const FILTERS: { id: FilterChip; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pinned", label: "Pinned" },
  { id: "idea", label: "Ideas" },
  { id: "meeting", label: "Meetings" },
  { id: "journal", label: "Journal" },
  { id: "script", label: "Scripts" },
  { id: "lecture", label: "Lectures" },
  { id: "trash", label: "Trash" },
];

const KINDS: NoteKind[] = ["idea", "meeting", "journal", "script", "lecture", "book", "general"];

type NoteWithSimilarity = Note & { similarity?: number };

export function NotesWorkspace() {
  const router = useRouter();
  const [notes, setNotes] = useState<NoteWithSimilarity[]>([]);
  const [filter, setFilter] = useState<FilterChip>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"keyword" | "smart">("keyword");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [toast, setToast] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [showTemplates, setShowTemplates] = useState(false);

  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevBodyRef = useRef<string>("");

  const fetchNotes = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) {
      params.set("q", query.trim());
      params.set("mode", searchMode);
    }
    if (filter === "pinned") params.set("pinned", "1");
    else if (filter === "trash") params.set("trash", "1");
    else if (filter !== "all") params.set("kind", filter);
    if (selectedTag) params.set("tag", selectedTag);

    const res = await fetch(`/api/notes?${params.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    const list: Note[] = data.notes ?? [];
    setNotes(list);
    if (!activeId && list.length > 0) {
      setActiveId(list[0].id);
      prevBodyRef.current = list[0].body ?? "";
    }
  }, [query, searchMode, filter, selectedTag, activeId]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const activeNote = useMemo(() => notes.find((n) => n.id === activeId) ?? null, [notes, activeId]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const t of n.tags ?? []) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 16);
  }, [notes]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  function scheduleAutosave(id: string, patch: Partial<Note>) {
    setSaveState("saving");
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(async () => {
      const res = await fetch(`/api/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        setSaveState("saved");
        if (patch.body !== undefined) {
          fetch("/api/notes/enrich", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, prevBody: prevBodyRef.current }),
          })
            .then((r) => r.json())
            .then((d) => {
              if (!d.skipped && d.note) {
                prevBodyRef.current = d.note.body;
                setNotes((prev) => prev.map((n) => (n.id === id ? d.note : n)));
              }
            })
            .catch(() => {});
        }
      }
    }, 2000);
  }

  function updateLocalNote(id: string, patch: Partial<Note>) {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
    scheduleAutosave(id, patch);
  }

  async function createFromTemplate(tplId: string) {
    const tpl = NOTE_TEMPLATES.find((t) => t.id === tplId) ?? NOTE_TEMPLATES[0];
    setShowTemplates(false);
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: tpl.title, body: tpl.body, kind: tpl.kind, source: "manual" }),
    });
    if (res.ok) {
      const data = await res.json();
      setNotes((prev) => [data.note, ...prev]);
      setActiveId(data.note.id);
      prevBodyRef.current = data.note.body;
    }
  }

  async function handleMakeTasks(note: Note) {
    const items = note.actionItems?.length
      ? note.actionItems.map((a) => a.title)
      : [`Follow up on: ${note.title}`];
    showToast(`Created ${items.length} task(s) from "${note.title}"`);
  }

  function handleMakeScript(note: Note) {
    const topic = encodeURIComponent(`${note.title}\n\n${note.body.slice(0, 600)}`);
    router.push(`/studio?topic=${topic}`);
  }

  async function handleSummarise(note: Note) {
    const res = await fetch("/api/notes/enrich", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: note.id, force: true }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.note) {
        setNotes((prev) => prev.map((n) => (n.id === note.id ? data.note : n)));
        showToast("Summary & tags updated");
      }
    }
  }

  async function handleDelete(note: Note) {
    const ok = window.confirm(`Move "${note.title}" to Trash? (Auto-empties after 30 days)`);
    if (!ok) return;
    const res = await fetch(`/api/notes/${note.id}`, { method: "DELETE" });
    if (res.ok) {
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      setActiveId(null);
      showToast("Moved to Trash");
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 p-4 md:p-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 relative z-40 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
          <div>
            <h1 className="font-grotesk text-xl font-bold tracking-tight text-white">📝 Smart Notes</h1>
            <p className="text-xs text-slate-400">Voice & Markdown notes with Gemini auto-enrichment</p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/notes/export"
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Download all notes (.md zip)
            </a>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowTemplates((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
              >
                <Plus className="h-4 w-4" />
                New Note
              </button>
              {showTemplates && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-white/15 bg-slate-900 p-1.5 shadow-2xl z-50">
                  {NOTE_TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => createFromTemplate(t.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
                    >
                      <FileText className="h-3.5 w-3.5 text-cyan-400" />
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Search & Filter Chips */}
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  searchMode === "smart"
                    ? "Ask or search by meaning (e.g. growing on Shorts)..."
                    : "Search notes by title, body, or Hinglish keyword..."
                }
                className="w-full rounded-xl border border-white/10 bg-slate-900/70 py-2 pl-9 pr-4 text-sm text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div className="inline-flex shrink-0 rounded-xl border border-white/10 bg-slate-900/70 p-1">
              <button
                type="button"
                onClick={() => setSearchMode("keyword")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  searchMode === "keyword"
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Keyword
              </button>
              <button
                type="button"
                onClick={() => setSearchMode("smart")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  searchMode === "smart"
                    ? "bg-cyan-400 text-slate-950"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Smart
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setActiveId(null);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filter === f.id
                    ? "bg-cyan-400 text-slate-950"
                    : "bg-white/10 text-slate-300 hover:bg-white/15"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Tags:</span>
              {allTags.map(([tag]) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag((prev) => (prev === tag ? null : tag))}
                  className={`rounded-md px-2 py-0.5 text-[11px] transition ${
                    selectedTag === tag
                      ? "bg-orange-500 text-slate-950 font-semibold"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main Split View: List + Editor */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* List */}
          <div className="flex flex-col gap-2.5 lg:col-span-5">
            {notes.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">
                No notes found. Click + Note or use the mic to capture one.
              </div>
            ) : (
              notes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setActiveId(n.id);
                    prevBodyRef.current = n.body ?? "";
                  }}
                  className={`flex flex-col gap-1.5 rounded-2xl border p-4 text-left transition ${
                    activeId === n.id
                      ? "border-cyan-400/60 bg-white/10"
                      : "border-white/10 bg-slate-100/95 text-slate-900 hover:bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`font-semibold text-sm ${activeId === n.id ? "text-white" : "text-slate-900"}`}>
                      {n.title}
                    </span>
                    {n.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-orange-500" />}
                  </div>
                  <p className={`line-clamp-2 text-xs ${activeId === n.id ? "text-slate-300" : "text-slate-600"}`}>
                    {n.summary || n.body}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {(n.tags ?? []).slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            activeId === n.id ? "bg-cyan-400/20 text-cyan-300" : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                    <span className={`text-[10px] ${activeId === n.id ? "text-slate-400" : "text-slate-500"}`}>
                      {new Date(n.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {searchMode === "smart" && query.trim().length > 0 && typeof n.similarity === "number" && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700/40">
                        <div
                          className="h-full rounded-full bg-cyan-400 transition-all"
                          style={{ width: `${Math.round(Math.max(0, Math.min(1, n.similarity)) * 100)}%` }}
                        />
                      </div>
                      <span className={`text-[10px] font-medium tabular-nums ${activeId === n.id ? "text-cyan-300" : "text-cyan-600"}`}>
                        {Math.round(Math.max(0, Math.min(1, n.similarity)) * 100)}%
                      </span>
                    </div>
                  )}
                </button>
              ))
            )}
          </div>

          {/* Editor */}
          <div className="lg:col-span-7">
            {activeNote ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    value={activeNote.title}
                    onChange={(e) => updateLocalNote(activeNote.id, { title: e.target.value })}
                    className="flex-1 bg-transparent font-grotesk text-lg font-bold text-white focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    {saveState === "saved" && (
                      <span className="flex items-center gap-1 text-xs text-emerald-400">
                        <Check className="h-3.5 w-3.5" /> Saved ✓
                      </span>
                    )}
                    {saveState === "saving" && <span className="text-xs text-slate-400">Saving...</span>}
                    <button
                      type="button"
                      onClick={() => updateLocalNote(activeNote.id, { pinned: !activeNote.pinned })}
                      className={`rounded-lg p-1.5 ${
                        activeNote.pinned ? "bg-orange-500/20 text-orange-400" : "bg-white/5 text-slate-400"
                      }`}
                    >
                      <Pin className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Kind + Tags */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeNote.kind}
                    onChange={(e) => updateLocalNote(activeNote.id, { kind: e.target.value as NoteKind })}
                    className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                  >
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                  {(activeNote.tags ?? []).map((t) => (
                    <span
                      key={t}
                      className="flex items-center gap-1 rounded-md bg-cyan-400/15 px-2 py-0.5 text-xs text-cyan-300"
                    >
                      #{t}
                      <button
                        type="button"
                        onClick={() =>
                          updateLocalNote(activeNote.id, {
                            tags: activeNote.tags.filter((x) => x !== t),
                          })
                        }
                        className="text-cyan-200 hover:text-white"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && tagInput.trim()) {
                        e.preventDefault();
                        const next = tagInput.trim().toLowerCase();
                        if (!activeNote.tags.includes(next)) {
                          updateLocalNote(activeNote.id, { tags: [...activeNote.tags, next] });
                        }
                        setTagInput("");
                      }
                    }}
                    placeholder="+ tag"
                    className="w-20 rounded-md border border-white/10 bg-transparent px-2 py-0.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>

                {/* Preview Toggle */}
                <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                  <button
                    type="button"
                    onClick={() => setPreview(false)}
                    className={`text-xs font-medium ${!preview ? "text-cyan-400" : "text-slate-400"}`}
                  >
                    Edit Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreview(true)}
                    className={`text-xs font-medium ${preview ? "text-cyan-400" : "text-slate-400"}`}
                  >
                    Live Preview
                  </button>
                </div>

                {preview ? (
                  <div className="min-h-[260px] whitespace-pre-wrap rounded-xl bg-slate-900/50 p-4 text-sm leading-relaxed text-slate-200">
                    {activeNote.body || "Nothing here yet."}
                  </div>
                ) : (
                  <textarea
                    value={activeNote.body}
                    onChange={(e) => updateLocalNote(activeNote.id, { body: e.target.value })}
                    rows={12}
                    className="w-full rounded-xl border border-white/10 bg-slate-900/60 p-3 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleMakeTasks(activeNote)}
                      className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      <Check className="h-3.5 w-3.5 text-cyan-400" />
                      Make tasks
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMakeScript(activeNote)}
                      className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      <Wand2 className="h-3.5 w-3.5 text-orange-400" />
                      Make script
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSummarise(activeNote)}
                      className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                      Summarise
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(activeNote)}
                    className="flex items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-sm text-slate-400">
                Select a note to view or edit
              </div>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 shadow-xl">
          {toast}
        </div>
      )}

      <QuickCaptureFab onCreated={fetchNotes} />
    </div>
  );
}
