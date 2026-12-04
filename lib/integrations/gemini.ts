import "server-only";
import { GoogleGenAI } from "@google/genai";
import { hasEnv } from "./status";
import type { IntegrationMode } from "@/lib/types";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export function getGeminiModel(): string {
  const m = process.env.GEMINI_MODEL?.trim();
  return m && m.length > 0 ? m : DEFAULT_GEMINI_MODEL;
}

export function geminiMode(): IntegrationMode {
  return hasEnv("GEMINI_API_KEY") ? "live" : "demo";
}

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}
