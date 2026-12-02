import { NextResponse } from "next/server";
import { z } from "zod";
import { summarize } from "@/lib/indicators";
import { getMarket } from "@/lib/integrations/market";

// Research data only — this route never places orders.
const Query = z.object({
  ticker: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9.&-]{1,15}$/, "Invalid ticker"),
  exchange: z.enum(["NSE", "BSE", "NASDAQ", "NYSE"]).default("NSE"),
});

export async function GET(req: Request) {
  // Phase 4 adds the session check (only ALLOWED_EMAIL).
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = Query.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, { status: 400 });
  }
  const market = getMarket();
  try {
    const snapshot = await market.getSnapshot(parsed.data.ticker, parsed.data.exchange);
    return NextResponse.json({ mode: market.mode, snapshot, summary: summarize(snapshot.candles) });
  } catch {
    return NextResponse.json({ error: "Market data provider unavailable" }, { status: 502 });
  }
}
