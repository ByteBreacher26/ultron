import "server-only";
import type { CalendarEvent, IntegrationMode } from "@/lib/types";
import { mockEvents } from "./mocks/calendar";

export interface CalendarAdapter {
  mode: IntegrationMode;
  listEvents(range: { from: Date; to: Date }): Promise<CalendarEvent[]>;
}

const mock: CalendarAdapter = {
  mode: "demo",
  async listEvents({ from, to }) {
    return mockEvents().filter((e) => new Date(e.end) >= from && new Date(e.start) <= to);
  },
};

// Phase 4 adds the live Google Calendar v3 adapter.
export function getCalendar(): CalendarAdapter {
  return mock;
}
