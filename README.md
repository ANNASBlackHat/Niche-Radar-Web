# YouTube Radar

Private web control plane for **YouTube Radar**—built with Next.js App Router, TypeScript, Tailwind CSS, MongoDB Atlas, and Gemini.

While the scheduled Python engine handles automated discovery and Telegram delivers real-time alerts, this web app provides full visibility and control over discovered uploads, topic momentum, production ideas, niche definitions, keyword bandits, threshold simulation, and system health.

---

## Architecture

```text
Browser ──▶ Next.js (App Router UI + /api/*) ──▶ MongoDB Atlas ◀── Python Engine (Kaggle) & Telegram Bot
```

- **MongoDB is the sole contract** between the Next.js control plane and the `youtube-radar` Python engine. The web app never calls the YouTube Data API directly.
- **Synchronous vs. queued actions:**
  - **Synchronous (Next.js server routes):** Single-vote feedback, channel status updates, Ideas board CRUD, Niche sentence preview (via Gemini), 30-day Threshold Simulator, Learning proposal approvals/rollbacks, and Settings updates.
  - **Queued (`jobs` collection):** Pasting a YouTube link (`ingest_url`) or requesting an engine search cycle (`run_cycle`) writes a job document with `status: "pending"` for the next scheduled Kaggle Notebook run.
- **Single-vote synchronization:** Voting on a video from the web Inbox or clicking a Telegram inline button upserts the same per-video vote (`videos.owner_vote` and `feedback` by `video_id`), preventing double-counting.

---

## Screens

1. **Inbox (`/`)**
   - Browse discovered videos with thumbnail, duration, title, channel size, age, view count, niche, and topic.
   - Filter by niche, status (`alerted`, `tracking`, `rejected`), date range (`24h`, `7d`, `30d`), and search query; sort by **Newest** or **Fastest rising** (`views_per_hour`).
   - Record single-vote feedback (**Useful** / **Pass**), save directly to the **Ideas** board, or **Favorite** / **Block** the channel.
   - Expand **Why am I seeing this?** on any card to inspect discovery provenance (`finding_keyword`, `source`, `reason`, `views_to_subs_ratio`, and individual `filter_checks`).
   - Paste any YouTube URL or 11-character video ID to queue an `ingest_url` job, or queue a `run_cycle` search run.

2. **Topics (`/topics`)**
   - Groups recent videos by `topic` (or `finding_keyword`), showing distinct channel counts, video counts, average `views_per_hour`, and **Rising** momentum indicators.

3. **Ideas (`/ideas`)**
   - Four-stage editorial board (`saved`, `researching`, `scripting`, `published`).
   - Stores your working title, source video link, hook, angle, notes, fact-check sources, and link to your own published video.
   - Your written notes and links persist permanently even after YouTube API stats expire at 30 days.

4. **Niches (`/niches`)**
   - Edit each niche's defining sentence, language, format, blocklist terms, and wildcard `exploration_share` budget.
   - **Gemini Niche Preview:** Evaluate your candidate niche sentence against recent stored videos in MongoDB before saving.
   - **Threshold Simulator:** Adjust bounded thresholds (`min_views`, `min_views_per_hour`, `max_age_hours`, `min_views_to_subs_ratio`, `min_duration_seconds`) and immediately see how many alerts the last 30 days of stored videos would have produced.
   - **Keywords Manager:** View Thompson sampling win/loss scores, add `seed` or `algorithm` terms, pause/resume keywords, and delete derived keywords (`seed` keywords are protected from deletion).
   - **Channels Manager:** Filter channels (`candidate`, `watched`, `favorite`, `blocked`) and update statuses directly.

5. **Learning (`/learning`)**
   - Displays **Useful rate**, **Useful per 100 searches**, **Median alert timing**, and **Keyword origin comparison** (`seed` vs `algorithm` vs `llm`).
   - Inspect `config_changelog` history, approve or reject pending AI proposals, and undo/roll back applied changes.

6. **Health (`/health`)**
   - Monitors API quota usage (`quota_ledger`), engine execution logs (`run_logs`), quiet niches (0 videos in 7 days), pending queued jobs, and API stats due to expire within 7 days.

7. **Settings (`/settings`)**
   - Toggle AI features individually (`topic_extraction`, `niche_matching`, `threshold_proposals`, `keyword_expansion`), control `auto_apply_thresholds` (default off), configure instant alert vs. daily digest rules (in **WIB / Asia/Jakarta**), and reorder discovery providers.

- **Light / Dark Theme:** Switch between light and dark themes from the sidebar footer, mobile header, or sign-in screen; preference persists in `localStorage` and respects system preference by default.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS v4 (`@custom-variant dark`), `lucide-react`, `motion/react`
- **Database:** MongoDB Node.js driver (`mongodb`) with `globalThis` connection pooling for serverless environments
- **AI:** `@google/genai` (Interactions API via `gemini-3.5-flash-lite`)

---

## Environment Variables

All secrets are **server-only** and must never be prefixed with `NEXT_PUBLIC_`. See `.env.example`:

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string shared with the Python engine |
| `MONGODB_DB_NAME` | No | Database name (defaults to `youtube_radar`) |
| `GEMINI_API_KEY` | For Niche Preview | Google Gemini API key used server-side by `/api/niches/preview` |
| `TELEGRAM_TOKEN` | For Webhook | Bot token used by `/api/telegram/webhook` to call `answerCallbackQuery` |
| `TELEGRAM_WEBHOOK_SECRET` | For Webhook | Secret verified against the `X-Telegram-Bot-Api-Secret-Token` header |
| `APP_OWNER_PASSWORD` | Recommended | Single-owner login passcode; if omitted, you can claim a passcode on first run |
| `APP_AUTH_SECRET` | Recommended | HMAC secret for signing session cookies (falls back to an ephemeral runtime secret if unset) |
| `APP_URL` | Optional | Hosted deployment URL |

---

## MongoDB Collections Contract

### Engine Collections
- `videos` — Discovered uploads, `status` (`tracking | rejected | alerted`), `finding_keyword`, `topic`, `filter_checks`, `score_details`, `owner_vote`, and 30-day expiring stats (`view_count`, `like_count`, `comment_count`, where `null` indicates missing/expired data and is never treated as `0`).
- `channels` — Tracked channels with `status` (`candidate | watched | favorite | blocked`), `useful_video_count` (auto-promotes `candidate -> watched` at `>= 2`), and 30-day expiring stats.
- `snapshots` — Time-series snapshots with a 30-day MongoDB TTL index on `fetched_at`.
- `keywords` — Thompson sampling keywords (`wins`, `losses`, `origin`, `hop`, `active`).
- `quota_ledger` — Per-provider quota usage windows (`youtube_search`, `youtube_batch_stats`, `youtube_other`, `monid`).
- `config_changelog` — Versioned configuration history and pending AI proposals.
- `callback_tokens` & `feedback` — Telegram inline button lookup tokens and single-owner votes.

### Control Plane Collections
- `niches` — Niche definitions, sentences, bounded filter thresholds, `exploration_share`, `timezone`, and `provider_order`.
- `ideas` — Owner's editorial pipeline (`saved`, `researching`, `scripting`, `published`).
- `jobs` — Queued `ingest_url` and `run_cycle` requests consumed by the Python engine.
- `run_logs` — Engine execution summaries and errors.
- `settings` — Global AI toggles, `auto_apply_thresholds`, WIB digest timing, alert rules, and provider order.
- `app_auth` — Stores the `scrypt`-hashed owner passcode when claimed via first-run setup.

---

## Telegram Webhook Setup

The endpoint `POST /api/telegram/webhook` handles inline button callbacks (`yr:(like|dislike|made|fav_ch|blk_ch):<token>`):

1. Configure `TELEGRAM_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` in your deployment environment.
2. Register the webhook with Telegram using your secret token:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TELEGRAM_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{
       "url": "https://<your-app-domain>/api/telegram/webhook",
       "secret_token": "<TELEGRAM_WEBHOOK_SECRET>"
     }'
   ```
3. Set `TELEGRAM_USE_WEBHOOK=true` in the Python engine so scheduled runs skip `drain_updates()`.

---

## Authentication & Security

- **Single-Owner Access:** Every page and `/api/*` route (except `/api/auth/*` and `/api/telegram/webhook`) requires a valid HMAC-SHA256 signed session cookie (`yr_session`).
- **Cookie Flags:** Issued with `HttpOnly; Secure; SameSite=None; Partitioned` for compatibility across HTTPS deployments and embedded frames, paired with `X-Requested-With` / `Origin` verification on mutating requests.
- **First-Run Setup:** If `APP_OWNER_PASSWORD` is unset and no passcode has been claimed yet, the sign-in screen prompts you to create an initial owner passcode (minimum 8 characters, hashed via `scrypt`). Setting `APP_OWNER_PASSWORD` in server environment variables always takes precedence.

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Fill in MONGODB_URI, APP_OWNER_PASSWORD, APP_AUTH_SECRET, GEMINI_API_KEY, etc.

# 3. Start the development server
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

- `npm run dev` — Start Next.js development server
- `npm run build` — Build production bundle
- `npm run start` — Start production server
- `npm run lint` — Run ESLint checks

---

## Project Structure

```text
app/
  api/
    auth/            # login, logout, setup, status
    channels/        # list & update channel status
    health/          # quota_ledger, run_logs, quiet niches, expiring stats
    ideas/           # CRUD for editorial ideas board
    jobs/            # queue ingest_url and run_cycle jobs
    learning/        # efficiency metrics, changelog, approvals/rollbacks
    niches/          # CRUD, keywords, Gemini preview, threshold simulator
    settings/        # global AI toggles, digest rules, provider order
    telegram/webhook # Telegram Bot API callback handler
    topics/          # video clustering by topic
    videos/          # filtered feed & per-video feedback
  health/page.tsx
  ideas/page.tsx
  learning/page.tsx
  niches/page.tsx
  settings/page.tsx
  topics/page.tsx
  page.tsx           # Inbox
  layout.tsx
  globals.css
components/          # AppShell, AuthGate, ThemeSync, view modules, VideoCard
lib/                 # mongodb, auth, gemini, format, api-client, types
```
