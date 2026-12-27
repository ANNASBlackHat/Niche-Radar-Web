# YouTube Radar: MongoDB Contract & Integration Guide

Companion reference for the AI agent building the Next.js frontend. Read together with `YouTube Radar Frontend Spec.md`.

All collection names, field names, and token formats below match the deployed Python engine (`youtube-radar`) verbatim. **Do not rename existing collections or fields.**

---

## 1. Environment Variables (Vercel Server-Only)

Never prefix any of these with `NEXT_PUBLIC_`:

| Variable | Purpose | Notes |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string | Shared with Python engine |
| `MONGODB_DB_NAME` | Database name | Default: `youtube_radar` |
| `TELEGRAM_TOKEN` | Bot token for `answerCallbackQuery` | Needed by `/api/telegram/webhook` |
| `TELEGRAM_WEBHOOK_SECRET` | Secret header `X-Telegram-Bot-Api-Secret-Token` | Reject webhook requests that don't match |
| `GEMINI_API_KEY` | Optional Gemini key for synchronous Niche Preview | Default model: `gemini-flash-lite-latest` |
| `APP_OWNER_PASSWORD` | Single-owner login password | Verified server-side only |
| `APP_AUTH_SECRET` | HMAC secret for signing session cookies | `HttpOnly`, `Secure`, `SameSite=Lax` |

### Vercel Serverless MongoDB Rule
Cache the `MongoClient` promise on `globalThis` so hot reloads and warm serverless invocations reuse one connection pool (avoiding Atlas M0 connection exhaustion).

---

## 2. Existing Engine Collections (Read/Write Contract)

### `videos`
Unique index: `video_id`.
Key fields written by the Python engine:
- `video_id`: `string` (YouTube 11-char ID)
- `title`: `string | null`
- `description`: `string | null`
- `channel_id`: `string | null`
- `channel_title`: `string | null`
- `published_at`: `Date | null` (UTC)
- `first_seen_at`: `Date` (UTC)
- `status`: `"tracking" | "rejected" | "alerted"`
- `reason`: `string | null` (why rejected or alerted)
- `finding_keyword`: `string | null`
- `niche`: `string | null` (e.g. `"space_science"`)
- `source`: `string | null` (e.g. `"youtube_api"`, `"rss"`)
- `thumbnail_url`: `string | null`
- `duration_seconds`: `number | null`
- `made_for_kids`: `boolean | null`
- **30-day expiring API stats** (may be `null` after `api_stats_expires_at` or `purge_expired_api_data()`):
  - `view_count`, `like_count`, `comment_count`: `number | null` (**`null` means missing, NEVER treat as `0`**)
  - `api_stats_source`: `string | null`
  - `api_stats_fetched_at`: `Date | null`
  - `api_stats_expires_at`: `Date | null`
- **Engine additions needed for Frontend:** `topic`, `filter_checks`, `score_details`, `owner_vote` (`"like" | "dislike" | "made" | null`).

### `channels`
Unique index: `channel_id`.
- `channel_id`: `string`
- `title`: `string | null`
- `handle`: `string | null`
- `niche`: `string | null`
- `status`: `"candidate" | "watched" | "favorite" | "blocked"`
- `subscriber_count`: `number | null` (rounded by YouTube; `null` if hidden)
- `video_count`: `number | null`
- `recent_median_views`: `number | null` (computed lazily for `>100k` channels)
- `useful_video_count`: `number | null` (auto-promotes `candidate -> watched` at `>= 2`)
- `channel_created_at`: `Date | null`
- `api_stats_fetched_at`, `api_stats_expires_at`: `Date | null` (30-day TTL)

### `snapshots`
Compound index: `(video_id, source, fetched_at)`. **30-day MongoDB TTL index on `fetched_at` (`2592000` seconds).**
- `video_id`: `string`
- `source`: `string` (never compare snapshots across different `source` values)
- `fetched_at`: `Date`
- `view_count`, `like_count`, `comment_count`: `number | null`

### `keywords`
Unique index: `(niche, term)`.
- `niche`: `string`
- `term`: `string`
- `origin`: `"seed" | "algorithm" | "llm"` (`seed` keywords must **never** be deleted)
- `wins`: `number` (float, Thompson sampling alpha-1)
- `losses`: `number` (float, Thompson sampling beta-1)
- `hop`: `number` (`0` for seeds, max `2` for derived)
- `active`: `boolean`
- `paused_at`: `Date | null`

### `quota_ledger`
- `provider`: `"youtube_search" | "youtube_batch_stats" | "youtube_other" | "monid"`
- `window`: `"day" | "hour"`
- `window_start`: `Date`
- `used`: `number`
- `limit`: `number` (`100` for `youtube_search`, `10000` for `youtube_batch_stats`/`youtube_other`, `50`/`200` for `monid`)

### `config_changelog`
(Use this exact collection name, not `changes`.)
- `key`: `string`
- `old_value`: `any`
- `new_value`: `any`
- `changed_by`: `string` (`"owner"`, `"algorithm"`, `"ai"`, `"threshold_calibration"`)
- `reason`: `string | null`
- `niche`: `string | null`
- `version`: `number`
- `changed_at`: `Date`

### `callback_tokens` & `feedback`
- **`callback_tokens`**: `{ token: string, video_id: string, channel_id: string | null, niche: string | null, action: string }`
- **`feedback`**: `{ video_id: string, channel_id: string | null, niche: string | null, action: "like" | "dislike" | "made" | "fav_ch" | "blk_ch", user: string | null, chat_id: string | null }`

---

## 3. Telegram Webhook Contract (`/api/telegram/webhook`)

1. Verify `request.headers.get("x-telegram-bot-api-secret-token") === process.env.TELEGRAM_WEBHOOK_SECRET`.
2. If `update.callback_query` is present:
   - Parse `callback_query.data` matching `^yr:(like|dislike|made|fav_ch|blk_ch):(.+)$`.
   - Look up `token` in `callback_tokens`. If missing, answer callback query with `"Token expired or unknown"` and return `200`.
   - Upsert the vote into `feedback` (by `video_id` for `like`/`dislike`/`made` so web & Telegram votes don't double-count) and set `videos.owner_vote`.
   - If `action === "fav_ch"` and `channel_id`: update `channels` `$set: { status: "favorite" }` (upsert).
   - If `action === "blk_ch"` and `channel_id`: update `channels` `$set: { status: "blocked" }` (upsert).
   - If `action` is `"like"` or `"made"` and `channel_id`: `$inc: { useful_video_count: 1 }`; if channel `status === "candidate"` and `useful_video_count >= 2`, promote to `"watched"`.
   - Call `POST https://api.telegram.org/bot<TELEGRAM_TOKEN>/answerCallbackQuery` with `{ callback_query_id, text: "Recorded: <action>" }`.
3. Always return HTTP `200` to Telegram so it doesn't retry endlessly.

---

## 4. New Collections to Add (Frontend + Engine)

- `niches`: `{ key, name, sentence, language, format, seed_keywords, templates, blocklist_terms, discovery, filters, exploration_share, timezone, provider_order, updated_at }`
- `ideas`: `{ video_id (optional), link, title_snapshot, stage: "saved" | "researching" | "scripting" | "published", hook, angle, notes, fact_check_sources: string[], owner_video_url, created_at, updated_at }`
- `jobs`: `{ type: "ingest_url" | "run_cycle", payload, status: "pending" | "running" | "done" | "failed", result, error, created_at, finished_at }`
  - Remember: Python runs on a **daily scheduled Kaggle Notebook**, so `jobs` remain `"pending"` until the next daily run unless an on-demand trigger is added. Display this clearly in the UI.
- `run_logs`: `{ mode, niche, started_at, finished_at, status: "ok" | "error", summary, error }`
