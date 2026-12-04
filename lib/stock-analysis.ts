import "server-only";
import type { IndicatorSummary } from "./indicators";
import { createGeminiClient, getGeminiModel } from "./integrations/gemini";
import { demoResearchNote, type ResearchNote } from "./research-note";

export async function generateNeutralResearchNote(
  ticker: string,
  exchange: string,
  summary: IndicatorSummary,
  currency: string,
): Promise<{ mode: "live" | "demo"; note: ResearchNote }> {
  const ai = createGeminiClient();
  if (!ai) {
    return { mode: "demo", note: demoResearchNote(ticker, summary, currency) };
  }

  try {
    const res = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                `Write a strictly neutral, research-only technical summary for ${ticker} (${exchange}) in ${currency} using ONLY these code-computed numbers:`,
                JSON.stringify(summary),
                "Return JSON with exact keys: trend, levels, momentum, risks, watch (each a concise 1-2 sentence string).",
                "HARD RULES: Never give financial advice. Never use phrases like 'buy', 'sell', 'strong buy', 'guaranteed returns', or 'target price'.",
              ].join("\n\n"),
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json" },
    });

    const parsed = JSON.parse(res.text ?? "{}") as Partial<ResearchNote>;
    if (!parsed.trend || !parsed.levels || !parsed.momentum || !parsed.risks || !parsed.watch) {
      return { mode: "demo", note: demoResearchNote(ticker, summary, currency) };
    }
    return {
      mode: "live",
      note: {
        trend: parsed.trend,
        levels: parsed.levels,
        momentum: parsed.momentum,
        risks: parsed.risks,
        watch: parsed.watch,
      },
    };
  } catch {
    return { mode: "demo", note: demoResearchNote(ticker, summary, currency) };
  }
}
