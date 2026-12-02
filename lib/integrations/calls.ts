import "server-only";
import type { CallRecord, IntegrationMode, LiveCall } from "@/lib/types";
import { mockCallLog, mockLiveCall } from "./mocks/calls";

export interface CallsAdapter {
  mode: IntegrationMode;
  getCallLog(): Promise<CallRecord[]>;
  getLiveCall(): Promise<LiveCall | null>;
}

const mock: CallsAdapter = {
  mode: "demo",
  async getCallLog() {
    return mockCallLog();
  },
  async getLiveCall() {
    return mockLiveCall();
  },
};

// Phase 6 adds Vapi / ElevenLabs Agents + Twilio.
export function getCalls(): CallsAdapter {
  return mock;
}
