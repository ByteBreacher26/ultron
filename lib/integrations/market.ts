import "server-only";
import type { IntegrationMode, StockSnapshot } from "@/lib/types";
import { mockSnapshot } from "./mocks/market";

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

// Phase 7 adds the live provider (MARKET_PROVIDER + MARKET_API_KEY).
export function getMarket(): MarketAdapter {
  return mock;
}
