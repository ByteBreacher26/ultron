# ULTRON

A personal, voice-first AI command center for a content creator.

> **Status: Phase 1 of 8 — UI only.** Every screen works in **DEMO MODE** with mock data. No API keys are needed yet.
> The full beginner setup guide (getting keys, Google OAuth, deploying to Vercel, troubleshooting) comes in Phase 8.

## Run it

1. Install [Node.js LTS](https://nodejs.org).
2. `npm install`
3. `npm run dev`
4. Open http://localhost:3000

Optional: copy `.env.example` to `.env.local`. Each key you add will switch that module from DEMO to LIVE once its phase is built. Settings → Connections shows what's missing.

## Screens

Core (orb + chat) · YouTube · Meetings · Calls · Stocks (research only) · Memory · Tasks & Briefing · Settings

## Where things live

- `components/ultron/` — design system: `UltronCore` orb, `GlassPanel`, `ScreenCard`, `HudBar`, `Toast`, `Caption`, `ApprovalCard`, app shell
- `components/views/` — one view per screen
- `lib/integrations/` — one adapter per service (mock now, live in later phases); `mocks/` holds the demo data
- `lib/store.ts` — local state (memories, tasks, watchlist, approvals, action log) in browser storage
- `lib/indicators.ts` — SMA / RSI computed in code
