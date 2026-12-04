"use client";

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Computes normalized 0..1 RMS level from an AnalyserNode. */
export function readAnalyserLevel(analyser: AnalyserNode | null): number {
  if (!analyser) return 0;
  const buf = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i];
  return Math.min(1, (sum / buf.length / 255) * 2.2);
}

/** Plays TTS via /api/tts (ElevenLabs MP3) with Web Audio AnalyserNode, or falls back to speechSynthesis in DEMO mode. */
export async function speakText(
  text: string,
  speed: number,
  onAnalyser: (analyser: AnalyserNode | null) => void,
  signal?: AbortSignal,
): Promise<{ mode: "live" | "demo"; error?: string }> {
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, speed }),
    signal,
  });

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    return { mode: "demo", error: err.error ?? `TTS error (${res.status})` };
  }

  if (!contentType.includes("audio/")) {
    // DEMO mode fallback: browser speechSynthesis
    await new Promise<void>((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve();
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-IN";
      utter.rate = speed;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      if (signal) {
        signal.addEventListener("abort", () => {
          window.speechSynthesis.cancel();
          resolve();
        }, { once: true });
      }
      window.speechSynthesis.speak(utter);
    });
    return { mode: "demo" };
  }

  // LIVE mode: stream MP3 blob through Web Audio AnalyserNode
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  const ctx = new AudioContext();
  const source = ctx.createMediaElementSource(audio);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);
  analyser.connect(ctx.destination);
  onAnalyser(analyser);

  await new Promise<void>((resolve) => {
    const cleanup = () => {
      onAnalyser(null);
      URL.revokeObjectURL(url);
      ctx.close().catch(() => {});
      resolve();
    };
    audio.onended = cleanup;
    audio.onerror = cleanup;
    if (signal) {
      signal.addEventListener("abort", () => {
        audio.pause();
        cleanup();
      }, { once: true });
    }
    audio.play().catch(cleanup);
  });

  return { mode: "live" };
}
