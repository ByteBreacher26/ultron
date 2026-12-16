import "server-only";
import { google } from "googleapis";
import { createGoogleOAuthClient } from "@/lib/auth-guard";
import type { CalendarEvent, IntegrationMode } from "@/lib/types";
import { mockEvents } from "./mocks/calendar";

export interface CalendarAdapter {
  mode: IntegrationMode;
  listEvents(range: { from: Date; to: Date }): Promise<CalendarEvent[]>;
  createEvent?(input: { title: string; start: string; end?: string; guests?: string[] }): Promise<{ ok: boolean; id?: string; error?: string }>;
}

const mock: CalendarAdapter = {
  mode: "demo",
  async listEvents({ from, to }) {
    return mockEvents().filter((e) => new Date(e.end) >= from && new Date(e.start) <= to);
  },
  async createEvent() {
    return { ok: true, id: `demo-evt-${Date.now()}` };
  },
};

export function getCalendar(accessToken?: string, refreshToken?: string): CalendarAdapter {
  if (!accessToken && !refreshToken) return mock;

  const auth = createGoogleOAuthClient(accessToken, refreshToken);
  const cal = google.calendar({ version: "v3", auth });

  return {
    mode: "live",
    async listEvents({ from, to }) {
      try {
        const res = await cal.events.list({
          calendarId: "primary",
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          singleEvents: true,
          orderBy: "startTime",
          maxResults: 25,
        });

        return (res.data.items ?? []).map((e) => ({
          id: e.id ?? String(Math.random()),
          title: e.summary ?? "Untitled meeting",
          start: e.start?.dateTime ?? e.start?.date ?? from.toISOString(),
          end: e.end?.dateTime ?? e.end?.date ?? to.toISOString(),
          meetUrl: e.hangoutLink ?? e.conferenceData?.entryPoints?.[0]?.uri ?? undefined,
          attendees: (e.attendees ?? []).map((a) => a.email ?? "").filter(Boolean),
        }));
      } catch (err) {
        console.error("[calendar] listEvents error:", err instanceof Error ? err.message : err);
        return [];
      }
    },
    async createEvent({ title, start, end, guests }) {
      try {
        const normalizeIst = (s: string) => {
          const trimmed = s.trim();
          if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
            return `${trimmed}+05:30`;
          }
          return trimmed;
        };
        const startDate = new Date(normalizeIst(start));
        const endDate = end ? new Date(normalizeIst(end)) : new Date(startDate.getTime() + 30 * 60_000);
        const res = await cal.events.insert({
          calendarId: "primary",
          requestBody: {
            summary: title,
            start: { dateTime: startDate.toISOString(), timeZone: "Asia/Kolkata" },
            end: { dateTime: endDate.toISOString(), timeZone: "Asia/Kolkata" },
            attendees: guests?.map((email) => ({ email })),
          },
        });
        return { ok: true, id: res.data.id ?? undefined };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[calendar] createEvent error:", msg);
        return { ok: false, error: msg };
      }
    },
  };
}
