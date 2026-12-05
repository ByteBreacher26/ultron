import "server-only";
import { createGeminiClient } from "./gemini";

export const EMBEDDING_DIMENSION = 768;
export const DEFAULT_EMBED_MODEL = "gemini-embedding-001";

export type EmbedTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export function getEmbedModel(): string {
  const m = process.env.GEMINI_EMBED_MODEL?.trim();
  return m && m.length > 0 ? m : DEFAULT_EMBED_MODEL;
}

/**
 * Deterministic normalized 768-d fake vector for DEMO mode (no GEMINI_API_KEY).
 * Uses character n-gram hashing so texts with overlapping concepts/words
 * have higher cosine similarity than unrelated texts.
 */
export function mockEmbedding(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIMENSION);
  const normalized = text.toLowerCase().trim();
  if (!normalized) {
    vec[0] = 1;
    return Array.from(vec);
  }

  // Hash both words and character trigrams into the 768-d space
  const tokens = normalized.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % EMBEDDING_DIMENSION;
    vec[idx] += 1;
  }

  for (let i = 0; i <= normalized.length - 3; i++) {
    const tri = normalized.slice(i, i + 3);
    let h = 2166136261;
    for (let j = 0; j < 3; j++) {
      h ^= tri.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % EMBEDDING_DIMENSION;
    vec[idx] += 0.35;
  }

  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIMENSION; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm) || 1;
  const out = new Array<number>(EMBEDDING_DIMENSION);
  for (let i = 0; i < EMBEDDING_DIMENSION; i++) {
    out[i] = vec[i] / norm;
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Embed text using Gemini `embedContent` with `outputDimensionality: 768`.
 * Falls back to deterministic mock vectors in DEMO mode.
 */
export async function embedText(
  text: string,
  taskType: EmbedTaskType = "RETRIEVAL_DOCUMENT",
): Promise<number[]> {
  const clean = text.trim();
  if (!clean) return mockEmbedding("");

  const ai = createGeminiClient();
  if (!ai) {
    return mockEmbedding(clean);
  }

  try {
    const res = await ai.models.embedContent({
      model: getEmbedModel(),
      contents: clean,
      config: {
        taskType,
        outputDimensionality: EMBEDDING_DIMENSION,
      },
    });
    const values = res.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length === EMBEDDING_DIMENSION) {
      return values;
    }
  } catch (err) {
    console.warn("[embeddings] Gemini embedContent failed, falling back to mock:", err);
  }

  return mockEmbedding(clean);
}
