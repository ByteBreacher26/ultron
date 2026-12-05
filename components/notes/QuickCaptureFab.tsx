"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Plus, Square, X } from "lucide-react";

interface QuickCaptureFabProps {
  onCreated?: () => void;
}

export function QuickCaptureFab({ onCreated }: QuickCaptureFabProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      speechRef.current?.stop();
    };
  }, []);

  async function saveNote(body: string, source: "manual" | "voice") {
    if (!body.trim()) return;
    setSaving(true);
    setStatus("Saving...");
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: body.trim(), source }),
      });
      const data = await res.json();
      if (data?.note?.id) {
        // Non-blocking Gemini enrichment
        fetch("/api/notes/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: data.note.id, isVoice: source === "voice", force: true }),
        })
          .then(() => onCreated?.())
          .catch(() => {});
      }
      setText("");
      setOpen(false);
      setStatus(null);
      onCreated?.();
    } catch {
      setStatus("Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function startVoice() {
    setOpen(true);
    setRecording(true);
    setElapsed(0);
    setStatus("Listening (max 5m)...");

    timerRef.current = setInterval(() => {
      setElapsed((prev) => {
        if (prev + 1 >= 300) {
          stopVoice();
          return 300;
        }
        return prev + 1;
      });
    }, 1000);

    // Web Speech live transcript fallback
    const Win = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechCtor = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-IN";
        rec.onresult = (e) => {
          let transcript = "";
          for (let i = 0; i < e.results.length; i++) {
            transcript += e.results[i][0].transcript + " ";
          }
          setText(transcript.trim());
        };
        rec.start();
        speechRef.current = rec;
      } catch {
        // Ignore if SpeechRecognition unavailable
      }
    }

    // MediaRecorder for ElevenLabs STT when available
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size > 0) {
          try {
            const fd = new FormData();
            fd.append("audio", blob, "voice-note.webm");
            const sttRes = await fetch("/api/voice/stt", { method: "POST", body: fd });
            if (sttRes.ok) {
              const sttData = await sttRes.json();
              if (sttData?.text) setText(sttData.text);
            }
          } catch {
            // Keep Web Speech transcript if STT route unavailable
          }
        }
      };
      mr.start();
      mediaRef.current = mr;
    } catch {
      setStatus("Mic permission needed");
    }
  }

  function stopVoice() {
    setRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    speechRef.current?.stop();
    speechRef.current = null;
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      mediaRef.current.stop();
    }
    setStatus(null);
  }

  return (
    <div className="fixed bottom-20 right-4 z-50 flex flex-col items-end gap-2 md:bottom-6 md:right-6">
      {open && (
        <div className="w-80 rounded-2xl border border-white/15 bg-slate-950/90 p-4 text-slate-100 shadow-2xl backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
              Quick Note {recording ? `• ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                if (recording) stopVoice();
                setOpen(false);
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type or speak a note (English or Hinglish)..."
            rows={4}
            className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-sm text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
          />
          {status && <p className="mt-1 text-xs text-amber-300">{status}</p>}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={recording ? stopVoice : startVoice}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                recording ? "bg-rose-500 text-white" : "bg-white/10 text-cyan-300 hover:bg-white/20"
              }`}
            >
              {recording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {recording ? "Stop" : "Voice"}
            </button>
            <button
              type="button"
              disabled={saving || !text.trim()}
              onClick={() => saveNote(text, recording ? "voice" : "manual")}
              className="rounded-xl bg-gradient-to-r from-orange-500 to-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
            >
              {saving ? "Saving..." : "Save Note"}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={recording ? stopVoice : startVoice}
          title="Record voice note"
          className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/15 shadow-lg backdrop-blur-xl transition ${
            recording ? "bg-rose-500 text-white" : "bg-slate-900/90 text-cyan-400 hover:bg-slate-800"
          }`}
        >
          {recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-11 items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-cyan-500 px-4 text-sm font-semibold text-slate-950 shadow-lg transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          Note
        </button>
      </div>
    </div>
  );
}
