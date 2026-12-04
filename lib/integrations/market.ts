import "server-only";
import type { Candle, IntegrationMode, StockSnapshot } from "@/lib/types";
import { mockSnapshot } from "./mocks/market";
import { hasEnv } from "./status";

// Research data only. This adapter must never place orders or talk to a broker.
export interface MarketAdapter {
  mode: IntegrationMode;
  getSnapshot(ticker: string, exchange: string): Promise<StockSnapshot>;
}

const mock: MarketAdapter = {
  mode: "demo",
  async getSnapshot(ticker, exchange) {
    return mockSnapshot(ticker, exchange);
  },
};

function formatAlphaVantageSymbol(ticker: string, exchange: string): string {
  if (exchange === "BSE") return `${ticker}.BSE`;
  if (exchange === "NSE") return `${ticker}.NS`;
  return ticker;
}

export function getMarket(): MarketAdapter {
  if (!hasEnv("MARKET_API_KEY")) return mock;
  const provider = (process.env.MARKET_PROVIDER?.trim() || "alphavantage").toLowerCase();
  if (provider !== "alphavantage") return mock;

  const apiKey = process.env.MARKET_API_KEY!.trim();

  return {
    mode: "live",
    async getSnapshot(ticker, exchange) {
      const fallback = mockSnapshot(ticker, exchange);
      try {
        const symbol = formatAlphaVantageSymbol(ticker, exchange);
        const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&outputsize=compact&apikey=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, { next: { revalidate: 300 } });
        if (!res.ok) return fallback;

        const json = (await res.json()) as {
          "Time Series (Daily)"?: Record<string, Record<string, string>>;
        };
        const series = json["Time Series (Daily)"];
        if (!series) return fallback;

        const candles: Candle[] = Object.entries(series)
          .slice(0, 200)
          .reverse()
          .map(([date, bar]) => ({
            t: date,
            o: Number(bar["1. open"] ?? 0),
            h: Number(bar["2. high"] ?? 0),
            l: Number(bar["3. low"] ?? 0),
            c: Number(bar["4. close"] ?? 0),
            v: Number(bar["5. volume"] ?? 0),
          }))
          .filter((bar) => bar.c > 0);

        if (candles.length === 0) return fallback;

        return {
          ...fallback,
          candles,
        };
      } catch {
        return fallback;
      }
    },
  };
}
