import "server-only";
import { hasEnv } from "./status";
import type { IntegrationMode } from "@/lib/types";

export const DEFAULT_ELEVENLABS_MODEL = "eleven_multilingual_v2";

export function elevenLabsMode(): IntegrationMode {
  return hasEnv("ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID") ? "live" : "demo";
}

export function getElevenLabsConfig() {
  return {
    apiKey: process.env.ELEVENLABS_API_KEY?.trim() ?? "",
    voiceId: process.env.ELEVENLABS_VOICE_ID?.trim() ?? "",
    modelId: process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_ELEVENLABS_MODEL,
  };
}

export async function synthesizeSpeech(text: string, speed = 1): Promise<Response> {
  const { apiKey, voiceId, modelId } = getElevenLabsConfig();
  return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text,
      model_id: modelId,
      voice_settings: {
        stability: 0.45,
        similarity_boost: 0.78,
        speed: Math.min(1.2, Math.max(0.7, speed)),
      },
    }),
  });
}

export async function transcribeAudio(audioBlob: Blob): Promise<{ text: string }> {
  const { apiKey } = getElevenLabsConfig();
  const form = new FormData();
  form.append("file", audioBlob, "audio.webm");
  form.append("model_id", "scribe_v1");

  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`ElevenLabs STT failed (${res.status})`);
  }
  const data = (await res.json()) as { text?: string };
  return { text: data.text ?? "" };
}
