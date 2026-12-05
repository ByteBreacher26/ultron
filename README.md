# ULTRON

A personal, voice-first AI command center for a content creator. Runs fully in **DEMO MODE** with zero API keys, and switches each module to **LIVE** automatically as you add keys to `.env.local`.

---

## 1. Quick Start (Local)

1. Install **Node.js LTS** (v20+) from [nodejs.org](https://nodejs.org).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
4. Start the dev server:
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000).

---

## 2. Getting Your API Keys

Every key is optional. Without keys, that module stays in **DEMO MODE**.

### Core Auth (Required if enabling Google Sign-In)
- `AUTH_SECRET`: Run `npx auth secret` and paste the generated string.
- `ALLOWED_EMAIL`: Your single Google email address (only this account can sign in).
- `NEXT_PUBLIC_APP_URL`: `http://localhost:3000` locally, or `https://<your-app>.vercel.app` in production.

### Brain — Google Gemini
1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. Set `GEMINI_API_KEY` in `.env.local`.
3. Set `GEMINI_MODEL=gemini-2.5-flash` (or the current recommended Flash model shown in AI Studio).

### Voice — ElevenLabs
1. Go to [ElevenLabs API Keys](https://elevenlabs.io/app/settings/api-keys) and create a key with **Text to Speech** and **Speech to Text** permissions.
2. Copy a Voice ID from the **Voices** page (`…` menu → Copy voice ID).
3. Set `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, and `ELEVENLABS_MODEL_ID=eleven_multilingual_v2`.

### Google OAuth (YouTube + Calendar)
1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Library** and enable:
   - **YouTube Data API v3**
   - **YouTube Analytics API**
   - **Google Calendar API**
2. Go to **OAuth consent screen**, set it to **External**, and add your `ALLOWED_EMAIL` under **Test users**.
3. Go to **Credentials → Create Credentials → OAuth client ID** (Application type: **Web application**).
4. Add these **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-app>.vercel.app/api/auth/callback/google`
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local`.

### Memory & Tasks — Supabase (Optional)
1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql) to create all 7 tables with Row Level Security.
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server-only).

### Meetings Bot — Recall.ai (Optional)
- Set `RECALL_API_KEY` and `RECALL_REGION` (e.g. `us-west-2`).

### Stocks Research — Alpha Vantage (Optional)
- Set `MARKET_PROVIDER=alphavantage` and `MARKET_API_KEY`.

### Tasks & Phone Push Reminders (Optional)
1. Run [`supabase/tasks_v2.sql`](supabase/tasks_v2.sql) in the Supabase SQL Editor.
2. Generate VAPID keys (`npx web-push generate-vapid-keys`) and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:you@example.com`, and `CRON_SECRET` in `.env.local` (and Vercel).
3. `vercel.json` runs a once-daily safety check at `/api/cron/reminders`. For 5-minute reminders on Vercel Hobby, create a free job at [cron-job.org](https://cron-job.org):
   - **URL**: `https://<your-app>.vercel.app/api/cron/reminders`
   - **Schedule**: Every 5 minutes (`*/5 * * * *`)
   - **Method**: `GET`
   - **Header**: `Authorization: Bearer <your-CRON_SECRET>`

---

## 3. Deploy to Vercel

1. Push your repo to GitHub and import it in [Vercel](https://vercel.com).
2. Add the same environment variables from `.env.local` in **Project Settings → Environment Variables** (update `NEXT_PUBLIC_APP_URL` to your `https://<your-app>.vercel.app` URL).
3. Deploy.

---

## 4. Troubleshooting

- **`redirect_uri_mismatch`**: Make sure `http://localhost:3000/api/auth/callback/google` (and your Vercel callback URL) is listed verbatim in Google Cloud Console → Credentials → Authorized redirect URIs.
- **`403 accessNotConfigured`**: Enable **YouTube Data API v3**, **YouTube Analytics API**, and **Google Calendar API** in Google Cloud Console, and wait 1–2 minutes.
- **`429` (Rate / Quota Limit)**: You hit the free-tier rate limit for Gemini, ElevenLabs, or Alpha Vantage. Wait a minute and retry.
- **"Voice not available for free users"**: Some ElevenLabs community/library voices require a paid tier. Pick a default premade voice ID from your ElevenLabs Voices page.
- **Mic not working**: Browsers block microphone access on insecure `http://` origins. Always use `http://localhost:3000` locally or `https://` in production.
