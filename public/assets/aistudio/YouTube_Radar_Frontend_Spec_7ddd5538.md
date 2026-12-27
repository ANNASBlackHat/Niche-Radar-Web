# YouTube Radar: Frontend Spec

For the AI coding agent building this. Owner: Annas. Draft of 27 December 2026. Read together with *YouTube Radar: Handover Spec* (the engine spec) and `MongoDB Contract & Integration Guide.md` (exact collection names, field schemas, webhook format, and Vercel guardrails).

## 1. Goal and rules

A web app that gives the owner visibility and control over the radar. Telegram is for alerts; the web app is for browsing, deciding and configuring. It does everything the Telegram buttons do, and more.

- Single user, private.
- The engine works without the web app. The web app never calls YouTube directly.
- It works well on a phone and a desktop.
- Build it after the engine has run with Telegram for about two weeks.

## 2. Architecture

```
Browser -> Next.js (UI + server routes) -> MongoDB <- Python engine and Telegram bot
```

- Next.js with TypeScript deployed on **Vercel** (`.vercel.app` domain). Only server code touches MongoDB.
- MongoDB is the only contract between the two services. Version the schema.
- **Telegram webhook:** Expose `/api/telegram/webhook` in Next.js to handle button clicks immediately and write to `feedback` / `channels`; set `TELEGRAM_USE_WEBHOOK=true` on the Python engine so scheduled Kaggle runs skip polling (`drain_updates()`).
- **Sync vs queued actions:**
  - Actions that only need MongoDB or Gemini (threshold simulator, learning approvals/rollbacks, niche preview) run synchronously in Next.js server routes.
  - Actions that need the YouTube API / Python engine (paste-a-link enrichment, run a search now) write a record to `jobs` (`status: "pending"`) and are clearly shown as queued for the next daily Kaggle run unless an on-demand trigger is configured.
- Telegram and web feedback upsert the same per-video vote (`owner_vote` on `videos` / upserted `feedback` by `video_id`), so either one counts once per video.
- Require a simple **single-owner login** (password/passcode backed by signed session cookie), even for one user. Keep API keys on the server and never show them in full.
- UI language: **English**.

## 3. Screens

### Inbox

The home screen. Cards with thumbnail, title, channel, size, age, views, niche and topic. Filter by niche, status and date; sort by newest or fastest rising.

Actions: 👍, 👎, save as idea, favorite channel, block channel. Every card has **Why am I seeing this?**, showing the keyword or channel that found it and the rule it passed.

Also a paste-a-link box for surprising videos from the owner’s own feed.

### Topics

Videos grouped by topic, showing how many channels are on it and whether it is rising.

### Ideas board

Columns: saved, researching, scripting, published. Each idea holds the owner’s notes, hook, angle, fact-check sources and the link to his own published video.

### Niches

- Describe the niche in a sentence.
- **Preview:** see which recent videos would pass or fail that sentence before saving. Needs Gemini.
- Manage keywords (origin, score, pause) and channels (`candidate`, `watched`, `favorite`, `blocked`).
- Edit thresholds within min and max bounds, and set the wildcard budget.
- **Threshold simulator:** move a value and see how many alerts stored videos would have produced.

### Learning

A log of every change with its reason and source (owner, algorithm, AI). Approve or reject AI proposals, and undo applied ones. Show useful rate, useful videos per 100 searches, alert timing and keyword origin comparison.

### Health

Quota used per provider, last successful run, failures, quiet niches and data due to expire.

### Settings

AI on or off per feature, `auto_apply_thresholds` (default off), alert versus digest rules, digest time (timezone WIB) and provider order.

## 4. Changes the engine needs

- Move config (niches, thresholds, keywords, provider order, `timezone: "Asia/Jakarta"`) from `config/niches.yaml` into a MongoDB `niches` collection (keeping YAML as initial seed/fallback).
- Standardize collections with the existing Python engine (`videos`, `channels`, `snapshots`, `keywords`, `quota_ledger`, `config_changelog`, `callback_tokens`, `feedback`, `missed_videos`, `owner_videos`) and add `niches`, `topics`, `ideas`, `jobs`, `run_logs`.
- Store on each `videos` document why it was found (`finding_keyword`, `source`), `topic`, `filter_checks` (rules passed/failed), `score_details` (`views_per_hour`, `views_to_subs_ratio`, `age_hours`), and `owner_vote` (upserted once per video from Telegram or web).
- Write a `run_logs` entry on every `--mode cycle` execution (start, end, counts, errors) for the Health screen.
- Watch a wide set of channels and keep uploads that fit the niche sentence, not only keyword matches. Without AI, accept uploads from trusted channels.
- Unify the ~10% wildcard search budget with `exploration_share: 0.10` in the Thompson sampling bandit.

## 5. Data limits

API data expires after 30 days, so charts and the simulator only cover recent history. Ideas keep the owner’s own writing and the video link; titles, thumbnails and view counts fetched from the API expire. The policy risk in section 10 of the engine spec applies to the metrics shown here too.

## 6. Build order

1. Single-owner login, `/api/telegram/webhook`, Inbox with single-vote feedback, paste-a-link (`jobs`).
2. Niches: sentence, keywords, channels, thresholds.
3. Health (`run_logs`, `quota_ledger`) and Ideas board.
4. Topics and Learning (`config_changelog`, AI proposal approvals/rollbacks).
5. Niche preview and threshold simulator.

Step 1 is done when a vote on the web or Telegram webhook shows in the engine’s data and matches what Telegram shows.

## 7. Confirmed owner choices

- **Hosting & domain:** Vercel free tier (`.vercel.app` domain).
- **Access:** Public URL with single-owner login (password/passcode).
- **Interface language:** English.
