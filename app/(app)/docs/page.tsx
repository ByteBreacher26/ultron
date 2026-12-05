"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  FileText,
  Globe,
  Loader2,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import type { DocumentQuickStyle, DocumentRecord } from "@/lib/types";

interface ChatTurn {
  id: string;
  question: string;
  answer: string;
  savedNoteId?: string;
}

const QUICK_ACTIONS: { style: DocumentQuickStyle; label: string }[] = [
  { style: "summary", label: "Summary" },
  { style: "key_dates", label: "Key dates" },
  { style: "action_items", label: "Action items" },
  { style: "quiz", label: "Quiz me" },
  { style: "video_script", label: "Video script" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocsPage() {
  const [mode, setMode] = useState<"live" | "demo">("demo");
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [chats, setChats] = useState<Record<string, ChatTurn[]>>({});

  const selectedDoc = docs.find((d) => d.id === selectedId) ?? docs[0] ?? null;

  const loadDocs = useCallback(async () => {
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      if (res.ok) {
        setMode(data.mode === "live" ? "live" : "demo");
        const list = (data.documents ?? []) as DocumentRecord[];
        setDocs(list);
        setSelectedId((prev) =>
          prev && list.some((d) => d.id === prev) ? prev : (list[0]?.id ?? null),
        );
      }
    } catch {
      setError("Failed to load documents");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  async function handleFileUpload(file: File) {
    setError(null);
    if (file.size > 20 * 1024 * 1024) {
      setError("File exceeds 20 MB maximum size.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Upload failed");
        return;
      }
      const created = data.document as DocumentRecord;
      await loadDocs();
      setSelectedId(created.id);
    } catch {
      setError("Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleFetchUrl(e: React.FormEvent) {
    e.preventDefault();
    const url = urlInput.trim();
    if (!url) return;
    setError(null);
    setUploading(true);
    try {
      const res = await fetch("/api/documents/fetch-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to fetch URL");
        return;
      }
      const created = data.document as DocumentRecord;
      setUrlInput("");
      await loadDocs();
      setSelectedId(created.id);
    } catch {
      setError("Failed to fetch URL");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Delete failed");
        return;
      }
      await loadDocs();
    } catch {
      setError("Delete failed");
    }
  }

  async function handleAsk(opts: { question?: string; style?: DocumentQuickStyle }) {
    if (!selectedDoc || asking) return;
    setError(null);
    setAsking(true);
    try {
      const res = await fetch(`/api/documents/${selectedDoc.id}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to get answer");
        return;
      }
      const turn: ChatTurn = {
        id: crypto.randomUUID(),
        question: opts.question ?? QUICK_ACTIONS.find((q) => q.style === opts.style)?.label ?? "Quick action",
        answer: data.answer,
      };
      setChats((prev) => ({
        ...prev,
        [selectedDoc.id]: [...(prev[selectedDoc.id] ?? []), turn],
      }));
      if (opts.question) setQuestion("");
    } catch {
      setError("Failed to ask document");
    } finally {
      setAsking(false);
    }
  }

  async function handleSaveAsNote(turnId: string, answerText: string) {
    if (!selectedDoc) return;
    setError(null);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Doc: ${selectedDoc.name}`,
          body: answerText,
          tags: ["document"],
          source: "document",
          sourceRef: selectedDoc.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save note");
        return;
      }
      const noteId = data.note?.id as string | undefined;
      setChats((prev) => ({
        ...prev,
        [selectedDoc.id]: (prev[selectedDoc.id] ?? []).map((t) =>
          t.id === turnId ? { ...t, savedNoteId: noteId ?? "saved" } : t,
        ),
      }));
    } catch {
      setError("Failed to save note");
    }
  }

  const currentTurns = selectedDoc ? (chats[selectedDoc.id] ?? []) : [];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember/15 text-ember">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-snow">Ask Your Documents</h1>
            <p className="text-xs text-mist">
              Upload PDFs, text, or images (max 20 MB) or paste a URL to ask questions with page citations.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-mist">
          {mode === "live" ? "LIVE · SUPABASE" : "LOCAL · IN-MEMORY"}
        </span>
      </header>

      {mode === "demo" && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          Local mode: only the current document is kept in memory. Add Supabase keys to persist your document library.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        {/* Left column: Upload, URL, Library */}
        <div className="flex flex-col gap-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFileUpload(f);
            }}
            className={`glass flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-5 text-center transition ${
              dragOver ? "border-ember bg-ember/10" : "border-white/15 hover:border-white/30"
            }`}
          >
            <input
              type="file"
              className="hidden"
              accept=".pdf,.txt,.md,.markdown,.png,.jpg,.jpeg,application/pdf,text/plain,text/markdown,image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
                e.target.value = "";
              }}
            />
            {uploading ? (
              <Loader2 className="h-6 w-6 animate-spin text-ember" />
            ) : (
              <Upload className="h-6 w-6 text-ember" />
            )}
            <div className="text-sm font-medium text-snow">
              {uploading ? "Processing..." : "Drop file or click to upload"}
            </div>
            <div className="text-[11px] text-mist">PDF, TXT, MD, PNG, JPG · Max 20 MB</div>
          </label>

          <form onSubmit={handleFetchUrl} className="glass flex gap-2 rounded-2xl p-2.5">
            <div className="flex flex-1 items-center gap-2 px-2">
              <Globe className="h-4 w-4 shrink-0 text-mist" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com/article"
                className="w-full bg-transparent text-xs text-snow placeholder:text-mist/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={uploading || !urlInput.trim()}
              className="rounded-xl bg-ember px-3 py-1.5 text-xs font-medium text-white transition hover:bg-ember/90 disabled:opacity-40"
            >
              Fetch
            </button>
          </form>

          <div className="glass flex flex-col gap-2 rounded-2xl p-3">
            <div className="px-1 font-mono text-[10px] uppercase tracking-widest text-mist">
              Library ({docs.length})
            </div>
            {loading ? (
              <div className="py-6 text-center text-xs text-mist">Loading...</div>
            ) : docs.length === 0 ? (
              <div className="py-6 text-center text-xs text-mist">No documents yet.</div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {docs.map((doc) => {
                  const active = selectedDoc?.id === doc.id;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedId(doc.id)}
                      className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition ${
                        active ? "bg-ember/15 text-snow" : "hover:bg-white/5 text-mist"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className={`h-4 w-4 shrink-0 ${active ? "text-ember" : "text-mist"}`} />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-snow">{doc.name}</div>
                          <div className="text-[10px] text-mist">
                            {formatBytes(doc.sizeBytes)} · {doc.mime.split("/")[1] || doc.mime}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(doc.id);
                        }}
                        aria-label={`Delete ${doc.name}`}
                        className="rounded-lg p-1 text-mist opacity-0 transition hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Document Chat */}
        <div className="glass flex min-h-[520px] flex-col rounded-2xl p-4">
          {!selectedDoc ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-mist">
              <BookOpen className="h-8 w-8 opacity-40" />
              <p className="text-sm">Upload a document or fetch a URL to start asking questions.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-snow">{selectedDoc.name}</h2>
                  <p className="text-[11px] text-mist">
                    {formatBytes(selectedDoc.sizeBytes)} · Answers cite page numbers as (p. N)
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_ACTIONS.map((qa) => (
                    <button
                      key={qa.style}
                      type="button"
                      disabled={asking}
                      onClick={() => void handleAsk({ style: qa.style })}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-snow transition hover:border-ember/50 hover:bg-ember/15 disabled:opacity-40"
                    >
                      <Sparkles className="h-3 w-3 text-ember" />
                      {qa.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto py-4">
                {currentTurns.length === 0 ? (
                  <div className="py-12 text-center text-xs text-mist">
                    Ask a question below or click a quick button above.
                  </div>
                ) : (
                  currentTurns.map((turn) => (
                    <div key={turn.id} className="space-y-2">
                      <div className="ml-auto max-w-[85%] rounded-2xl bg-ember/20 px-3.5 py-2 text-xs text-snow">
                        {turn.question}
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs leading-relaxed text-snow/90 whitespace-pre-wrap">
                        {turn.answer}
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            disabled={Boolean(turn.savedNoteId)}
                            onClick={() => void handleSaveAsNote(turn.id, turn.answer)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-mist transition hover:border-ember/40 hover:text-snow disabled:opacity-60"
                          >
                            <StickyNote className="h-3 w-3 text-ember" />
                            {turn.savedNoteId ? "Saved to Notes" : "Save as note"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
                {asking && (
                  <div className="flex items-center gap-2 text-xs text-mist">
                    <Loader2 className="h-4 w-4 animate-spin text-ember" />
                    Analyzing document...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = question.trim();
                  if (q) void handleAsk({ question: q });
                }}
                className="flex gap-2 border-t border-white/10 pt-3"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={`Ask anything about ${selectedDoc.name}...`}
                  className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs text-snow placeholder:text-mist/60 focus:border-ember/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ember px-4 py-2 text-xs font-medium text-white transition hover:bg-ember/90 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  Ask
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
