# GemStreak — LeetCode Gemstone Achievement Heatmap

**GemStreak** is a privacy-first, Manifest V3 Chrome and Microsoft Edge extension that transforms LeetCode's standard green submission activity heatmap into a five-tier gemstone achievement tracker based on **total Accepted submissions per calendar day**.

---

## Gemstone Achievement System

Exactly five achievement tiers are used. Days with **0 Accepted submissions** retain their original LeetCode heatmap appearance.

| Level | Tier | Accepted Submissions / Day | Colour | Hex Code (Cell) | Border / Accent |
|---|---|---|---|---|---|
| 1 | **Silver** | 1–2 | Metallic Silver | `#C0C0C0` | `#E5E5E5` |
| 2 | **Gold** | 3–5 | Royal Gold | `#FFD700` | `#FFE666` |
| 3 | **Diamond** | 6–9 | Ice Blue | `#B9F2FF` | `#E0F9FF` |
| 4 | **Ruby** | 10–19 | Deep Ruby Red | `#E0115F` | `#FF4D8D` |
| 5 | **Kryptonite** | 20+ | Electric Lilac | `#C8A2FF` | `#E2CCFF` |

---

## How Counting Works

- **Only `Accepted` verdicts count.** Wrong Answer, Time Limit Exceeded, Runtime Error, Compilation Error, Memory Limit Exceeded, Failed, and Pending submissions are strictly excluded.
- **Total Accepted submissions per day.** Every individual Accepted submission counts as `1` — including repeated Accepted submissions for the same problem.
- **Deduplicated strictly by submission ID.** Identical submission records returned across pagination or re-syncs are deduplicated by submission ID, never by problem slug or title.
- **Metadata preserved.** Problem slugs (`title_slug` / `titleSlug`) are kept on stored submission records for metadata purposes only and are never used to collapse daily counts.
- **Timezone-accurate.** LeetCode's `submissionCalendar` uses **UTC midnight** Unix timestamps. GemStreak defaults to `UTC (LeetCode)` to match LeetCode's displayed heatmap exactly, with an optional `Local Browser` setting in the popup.

---

## Architecture

```text
GemStreak/
├── manifest.json                 # Chrome Manifest V3 (minimal permissions)
├── background.js                 # Service worker: sync orchestration & state broadcasts
├── content.js                    # LeetCode heatmap observer, live AC detection & toast UI
├── content.css                   # Scoped gemstone SVG styles, legend, tooltip & toast
├── popup.html                    # Dark-themed achievement dashboard popup
├── popup.css                     # Design system & gemstone card themes
├── popup.js                      # Popup state binding, sync controls & settings
├── scripts/
│   ├── constants.js              # Exact gemstone tiers, HEX colors, API & storage keys
│   ├── dateUtils.js              # Timezone-safe YYYY-MM-DD math, streaks & date parsing
│   ├── achievementEngine.js      # Pure ID dedup, Accepted submission counts, tiers & stats
│   ├── storageManager.js         # chrome.storage.local wrapper & toast dedup tracking
│   ├── submissionService.js      # LeetCode GraphQL + /api/submissions/ integration
│   ├── heatmapManager.js         # Multi-strategy SVG heatmap detection & safe styling
│   └── generate_icons.py         # Dev script used to generate crisp PNG icons
├── assets/
│   └── icons/
│       ├── icon.svg
│       ├── icon16.png
│       ├── icon32.png
│       ├── icon48.png
│       └── icon128.png
├── tests/
│   ├── achievementEngine.test.js # Threshold, dedup, status & cross-day tests
│   ├── dateUtils.test.js         # Timezone midnight, leap year, streak & parser tests
│   ├── heatmapManager.test.js    # Grid mapping, alignment verification & restore tests
│   ├── storageManager.test.js    # Local storage & notification dedup tests
│   └── submissionService.test.js # Auth, pagination & fallback honesty tests
└── README.md
```

---

## Data Sources & Privacy

GemStreak runs **100% locally in your browser** with no external backend, no analytics, and no credential collection.

| Endpoint | Purpose | Coverage |
|---|---|---|
| `POST https://leetcode.com/graphql` (`globalData`) | Checks `userStatus { username, isSignedIn }` using your active browser session | Session check |
| `POST https://leetcode.com/graphql` (`userProfileCalendar`) | Fetches `activeYears`, `streak`, `totalActiveDays`, and UTC `submissionCalendar` for alignment checks | Calendar metadata only (never treated as Accepted submission count) |
| `GET https://leetcode.com/api/submissions/?offset=&limit=20&lastkey=` | Fetches historical submissions with `status_display`, `title_slug`, and `timestamp` | Full paginated history when accessible |
| `POST https://leetcode.com/graphql` (`recentAcSubmissions`) | Lightweight fallback when `/api/submissions/` returns 403/error | Partial (~20 most recent ACs; explicitly labeled in UI) |

### Required Permissions

- **`storage`**: Stores compact accepted submission metadata (`id`, `slug`, `title`, `timestamp`), cached calendar counts, user preferences, and toast deduplication keys in `chrome.storage.local`.
- **`host_permissions`: `https://leetcode.com/*`**: Allows the background worker to call LeetCode's same-origin endpoints using your existing browser session (`credentials: 'include'`) and lets the content script customize your LeetCode profile heatmap.

No passwords, session cookies, CSRF tokens, or solution source code are ever read, stored, or transmitted.

---

## Installation (Chrome & Microsoft Edge Developer Mode)

1. Open Google Chrome (`chrome://extensions/`) or Microsoft Edge (`edge://extensions/`).
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `GemStreak` folder containing `manifest.json`.
5. Sign in to [leetcode.com](https://leetcode.com) in the same browser profile.
6. Click the **GemStreak** extension icon to run your initial sync, then open your LeetCode profile page (`https://leetcode.com/u/<your-username>/`) to view your gemstone heatmap.
7. For complete historical gemstone counts beyond the initial incremental batch, open **Settings** in the popup and click **Full History Sync**.

---

## History Sync Engine (v1.3.0)

GemStreak uses a **two-phase, checkpointed, resumable** sync engine against LeetCode's existing session-authenticated endpoints:

1. **Head Catch-Up:** Scans from `offset=0` until encountering already-cached Accepted submission IDs, keeping new solves up to date with minimal requests.
2. **Resumable Tail Backfill:** Persists `syncCheckpoint` (`nextOffset`, `lastKey`, `pagesCompleted`, `recordsRetrieved`, `seenPageSignatures`) to `chrome.storage.local` **after every single page**. Interrupted syncs (Pause, HTTP `429`, network drop, or service worker sleep) resume directly from the last saved offset via **Resume Sync**.
3. **Pagination Safety & Honest Statuses:**
   - Only sends `lastkey` when returned cleanly by the immediately preceding page (no stale cursor reuse).
   - Halts safely on repeating page signatures (cursor loops).
   - Never marks history **Complete** if an empty page arrives while `has_next` was `true`.
   - Cross-checks oldest synced Accepted submission date against `userProfileCalendar` (`activeYears` + earliest active UTC date) to flag potential gaps honestly.
   - Uses polite request pacing (`1100ms`) and true exponential backoff with jitter + `Retry-After` support (`1.8s → 3.6s → 7.2s → 14.4s`).
   - Exact sync statuses in popup: **Not Started**, **Syncing**, **Complete**, **Partial**, **Failed**.

---

## Automated Testing Report

Run the full unit test suite with Node.js (v18+ built-in test runner, zero external dependencies):

```bash
node --test tests/*.test.js
```

**Verified test coverage (53/53 passing):**
- Exact hex color values and strict 5-tier ascending order (`Silver → Gold → Diamond → Ruby → Kryptonite`) with zero gaps or overlaps.
- Threshold boundaries for `0`, `1`, `2`, `3`, `4`, `5`, `6`, `9`, `10`, `19`, `20`, and `50` Accepted submissions.
- Next-tier progress messages using Accepted submission wording (`0 → "1 more Accepted submission to unlock SILVER."`).
- Repeated Accepted submissions count separately: same problem ×1 = `1` (Silver), ×3 = `3` (Gold), `A+A+B+C` = `4` (Gold), 3 distinct problems ×1 = `3` (Gold).
- Duplicate records with the same submission ID count only once (both in `mergeSubmissions` and `analyzeSubmissions`).
- Cross-day Accepted submissions count on each respective day.
- Missing/null/malformed data handling and verdict filtering (excludes `Wrong Answer`, `TLE`, `RE`, `CE`, `MLE`, `Failed`, and `Pending`).
- Timezone midnight boundaries across `UTC`, `Asia/Kolkata` (`UTC+5:30`), and `America/Los_Angeles` (`UTC-8`).
- Leap year (`2024` = 366 days vs `2026` = 365 days), DST-safe day arithmetic, and streak calculations.
- Heatmap SVG detection, `submissionCalendar` alignment verification, all 5 exact color applications, and non-destructive style snapshot/restore.
- Local storage persistence, notification deduplication, and mocked API auth/pagination/fallback sync flows.

---

## Known Limitations & Honest Verification Notes

1. **Live Chrome / LeetCode E2E verification:** During development in this environment, Chrome remote debugging (`DevToolsActivePort`) was not enabled, so automated live inspection/testing against an authenticated `leetcode.com` tab could not be executed. The extension's syntax, manifest integrity, pure logic, DOM styling restoration, and mocked API flows were verified via Node.js tests. Please test on your logged-in `leetcode.com/u/<username>/` profile after loading unpacked in Chrome.
2. **LeetCode `/api/submissions/` rate limits & pagination caps:** LeetCode may occasionally return HTTP `429` or `403` during deep historical syncs. GemStreak paces requests politely (`350ms`), applies backoff retries, persists partial progress safely, falls back to `recentAcSubmissionList` (~20 recent ACs) when necessary, and always marks incomplete data explicitly as **Partial history** in both the popup and the heatmap legend.
3. **Other users' profile pages:** Because LeetCode does not expose another user's full historical Accepted submission log publicly, GemStreak only customizes the signed-in user's own profile heatmap to avoid displaying inaccurate or mismatched colors.
4. **Timezone vs. LeetCode's native SVG grid:** Switching timezone mode to `Local Browser` recalculates popup statistics and day buckets in your local timezone, while LeetCode's native heatmap grid itself renders UTC days. Keep `UTC (LeetCode)` selected for exact cell-by-cell alignment.
5. **Domain scope:** Restricted strictly to `https://leetcode.com/*` (`leetcode.cn` is not included by default).
