/**
 * GemStreak — Resumable History Sync Engine for LeetCode.
 *
 * Architecture highlights:
 * - Uses ONLY the user's existing logged-in browser session (credentials: 'include').
 *   Never collects passwords, reads raw cookies, or bypasses LeetCode restrictions.
 * - Counts EVERY Accepted submission individually; deduplicates strictly by
 *   unique submission ID (never by problem slug or title).
 * - Checkpoints progress AFTER EVERY PAGE to chrome.storage.local so interrupted
 *   syncs (network drop, 429, pause, or service worker sleep) resume seamlessly
 *   without losing already-retrieved history.
 * - Two-phase sync:
 *     Phase 1 (head): incremental catch-up from offset 0 until reaching known IDs.
 *     Phase 2 (backfill): resumes from checkpoint.nextOffset / lastKey until
 *       LeetCode explicitly returns has_next === false.
 * - Cycle & false-completion protection:
 *     - Detects repeated page signatures (cursor stall / duplicate page loop).
 *     - Never marks history complete if an empty page appears while previous
 *       page reported has_next === true.
 *     - Cross-checks oldest synced submission date against LeetCode's
 *       userProfileCalendar (activeYears & earliest active UTC day).
 * - True exponential backoff with jitter + Retry-After header support for
 *   network errors, HTTP 429, and HTTP 5xx server errors.
 */
(function (root, factory) {
  let constants;
  let dateUtils;
  let achievementEngine;
  let storageManager;
  if (typeof module !== 'undefined' && module.exports) {
    constants = require('./constants.js');
    dateUtils = require('./dateUtils.js');
    achievementEngine = require('./achievementEngine.js');
    storageManager = require('./storageManager.js');
  } else {
    constants = root.GemStreak.constants;
    dateUtils = root.GemStreak.dateUtils;
    achievementEngine = root.GemStreak.achievementEngine;
    storageManager = root.GemStreak.storageManager;
  }
  const api = factory(constants, dateUtils, achievementEngine, storageManager);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.submissionService = api;
})(
  typeof globalThis !== 'undefined' ? globalThis : this,
  function (constants, dateUtils, achievementEngine, storageManager) {
    'use strict';

    const { API, SYNC_STATUS } = constants;

    const QUERY_GLOBAL_DATA = `
      query globalData {
        userStatus {
          username
          isSignedIn
          avatar
        }
      }
    `;

    const QUERY_USER_CALENDAR = `
      query userProfileCalendar($username: String!, $year: Int) {
        matchedUser(username: $username) {
          userCalendar(year: $year) {
            activeYears
            streak
            totalActiveDays
            submissionCalendar
          }
        }
      }
    `;

    const QUERY_RECENT_AC = `
      query recentAcSubmissions($username: String!, $limit: Int!) {
        recentAcSubmissionList(username: $username, limit: $limit) {
          id
          title
          titleSlug
          timestamp
        }
      }
    `;

    const QUERY_USER_SOLVED_STATS = `
      query userProblemsSolved($username: String!) {
        matchedUser(username: $username) {
          submitStatsGlobal {
            acSubmissionNum {
              difficulty
              count
            }
          }
        }
      }
    `;

    /**
     * Abort-aware sleep so Pause/Stop cancels pending backoff waits immediately.
     */
    function sleep(ms, signal) {
      if (ms <= 0) return Promise.resolve();
      return new Promise((resolve, reject) => {
        if (signal && signal.aborted) {
          const err = new Error('Sync paused by user.');
          err.code = 'ABORTED';
          reject(err);
          return;
        }
        const timer = setTimeout(() => {
          if (signal) signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          clearTimeout(timer);
          const err = new Error('Sync paused by user.');
          err.code = 'ABORTED';
          reject(err);
        };
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
      });
    }

    function createAbortError() {
      const err = new Error('Sync paused by user.');
      err.code = 'ABORTED';
      return err;
    }

    /**
     * Parse Retry-After header (supports seconds integer or HTTP date string).
     */
    function parseRetryAfterMs(headerVal) {
      if (!headerVal) return null;
      const secs = Number(headerVal);
      if (Number.isFinite(secs) && secs > 0) {
        return Math.min(Math.round(secs * 1000), API.BACKOFF_MAX_MS);
      }
      const dateMs = Date.parse(headerVal);
      if (Number.isFinite(dateMs)) {
        const delta = dateMs - Date.now();
        if (delta > 0) {
          return Math.min(delta, API.BACKOFF_MAX_MS);
        }
      }
      return null;
    }

    /**
     * True exponential backoff with jitter: base * 2^(attempt-1) + [0..400ms], capped at BACKOFF_MAX_MS.
     */
    function computeBackoffMs(attempt, retryAfterHeader = null, baseMs = API.BACKOFF_BASE_MS) {
      const fromHeader = parseRetryAfterMs(retryAfterHeader);
      if (fromHeader !== null) return fromHeader;
      const exp = baseMs * Math.pow(2, Math.max(0, attempt - 1));
      const jitter = Math.floor(Math.random() * 400);
      return Math.min(Math.round(exp + jitter), API.BACKOFF_MAX_MS);
    }

    /**
     * Build a deterministic signature for a fetched page to detect cursor loops / stuck offsets.
     */
    function buildPageSignature(items) {
      if (!Array.isArray(items) || items.length === 0) return 'empty';
      const ids = items
        .map((item) => {
          if (item && item.id !== undefined && item.id !== null) return String(item.id);
          return `${item && item.title_slug ? item.title_slug : ''}:${item && item.timestamp ? item.timestamp : ''}`;
        })
        .join(',');
      return `${items.length}:${ids}`;
    }

    /**
     * Fetch wrapper with exponential backoff retry for network errors, HTTP 429, and HTTP 5xx.
     */
    async function fetchWithRetry(url, options = {}, config = {}) {
      const maxRetries =
        typeof config.maxRetries === 'number' ? config.maxRetries : API.MAX_RETRIES;
      const baseMs = typeof config.baseMs === 'number' ? config.baseMs : API.BACKOFF_BASE_MS;
      const signal = config.signal || null;
      const onRetry = typeof config.onRetry === 'function' ? config.onRetry : null;

      let attempt = 0;
      while (true) {
        if (signal && signal.aborted) {
          throw createAbortError();
        }

        let response;
        try {
          response = await fetch(url, {
            credentials: 'include',
            cache: 'no-store',
            ...options,
            signal: signal || options.signal,
          });
        } catch (networkErr) {
          if (networkErr && networkErr.name === 'AbortError') {
            throw createAbortError();
          }
          if (signal && signal.aborted) {
            throw createAbortError();
          }
          if (attempt < maxRetries) {
            attempt += 1;
            const waitMs = computeBackoffMs(attempt, null, baseMs);
            if (onRetry) {
              onRetry({ attempt, maxRetries, waitMs, reason: 'Network error' });
            }
            await sleep(waitMs, signal);
            continue;
          }
          const err = new Error('Network error while contacting LeetCode.');
          err.cause = networkErr;
          err.code = 'NETWORK_ERROR';
          throw err;
        }

        if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
          const reason =
            response.status === 429
              ? 'Rate limited (HTTP 429)'
              : `Server error (HTTP ${response.status})`;
          if (attempt < maxRetries) {
            attempt += 1;
            const retryAfter = response.headers ? response.headers.get('Retry-After') : null;
            const waitMs = computeBackoffMs(attempt, retryAfter, baseMs);
            if (onRetry) {
              onRetry({ attempt, maxRetries, waitMs, reason });
            }
            await sleep(waitMs, signal);
            continue;
          }
          const err = new Error(
            response.status === 429
              ? 'LeetCode rate-limited requests (HTTP 429). Progress saved — resume shortly.'
              : `LeetCode returned HTTP ${response.status}. Progress saved — retry shortly.`
          );
          err.status = response.status;
          err.code = response.status === 429 ? 'RATE_LIMITED' : 'SERVER_ERROR';
          throw err;
        }

        return response;
      }
    }

    async function graphqlRequest(query, variables = {}, retryConfig = {}) {
      const response = await fetchWithRetry(
        API.GRAPHQL_URL,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ query, variables }),
        },
        retryConfig
      );

      if (!response.ok) {
        const err = new Error(`LeetCode GraphQL returned HTTP ${response.status}.`);
        err.status = response.status;
        err.code =
          response.status === 401 || response.status === 403 ? 'UNAUTHENTICATED' : 'HTTP_ERROR';
        throw err;
      }

      const payload = await response.json();
      if (payload.errors && payload.errors.length > 0 && !payload.data) {
        const err = new Error(payload.errors[0].message || 'LeetCode GraphQL query error.');
        err.code = 'GRAPHQL_ERROR';
        throw err;
      }
      return payload.data || {};
    }

    async function fetchUserStatus(retryConfig = {}) {
      const data = await graphqlRequest(QUERY_GLOBAL_DATA, {}, retryConfig);
      const status = data && data.userStatus ? data.userStatus : null;
      if (!status || !status.isSignedIn || !status.username) {
        return { isSignedIn: false, username: null, avatar: null };
      }
      return {
        isSignedIn: true,
        username: String(status.username),
        avatar: status.avatar || null,
      };
    }

    /**
     * Fetch LeetCode's UTC submissionCalendar for a username and optional year.
     * Used strictly for heatmap alignment & historical coverage verification —
     * NEVER treated as Accepted submission count.
     */
    async function fetchUserCalendar(username, year = null, retryConfig = {}) {
      if (!username) return null;
      const variables = year ? { username, year: Number(year) } : { username };
      const data = await graphqlRequest(QUERY_USER_CALENDAR, variables, retryConfig);
      const cal = data && data.matchedUser ? data.matchedUser.userCalendar : null;
      if (!cal) return null;

      return {
        activeYears: Array.isArray(cal.activeYears) ? cal.activeYears : [],
        streak: typeof cal.streak === 'number' ? cal.streak : null,
        totalActiveDays: typeof cal.totalActiveDays === 'number' ? cal.totalActiveDays : null,
        submissionCalendar: dateUtils.parseSubmissionCalendar(cal.submissionCalendar, 'UTC'),
      };
    }

    /**
     * Fetch LeetCode's authoritative lifetime unique solved count (All difficulties).
     * Strictly separate from daily total Accepted submissions used by the gemstone heatmap.
     */
    async function fetchUserSolvedStats(username, retryConfig = {}) {
      if (!username) return null;
      const data = await graphqlRequest(QUERY_USER_SOLVED_STATS, { username }, retryConfig);
      const list =
        data &&
        data.matchedUser &&
        data.matchedUser.submitStatsGlobal &&
        Array.isArray(data.matchedUser.submitStatsGlobal.acSubmissionNum)
          ? data.matchedUser.submitStatsGlobal.acSubmissionNum
          : null;
      if (!list) return null;
      const allRow = list.find((row) => row && String(row.difficulty).toLowerCase() === 'all');
      if (!allRow || !Number.isFinite(Number(allRow.count))) return null;
      return Math.max(0, Math.floor(Number(allRow.count)));
    }

    /**
     * Fetch the public recentAcSubmissionList fallback (~20 most recent ACs).
     * Always marked as partial coverage.
     */
    async function fetchRecentAcSubmissions(username, limit = 20, retryConfig = {}) {
      if (!username) return [];
      const data = await graphqlRequest(QUERY_RECENT_AC, { username, limit }, retryConfig);
      const list =
        data && Array.isArray(data.recentAcSubmissionList) ? data.recentAcSubmissionList : [];
      return list.map((item) => ({
        id: item.id,
        title: item.title,
        titleSlug: item.titleSlug,
        timestamp: item.timestamp,
        statusDisplay: 'Accepted',
      }));
    }

    /**
     * Fetch one page from LeetCode's authenticated /api/submissions/ endpoint.
     *
     * Important pagination detail:
     * Only send `lastkey` when the caller holds a non-empty cursor returned by the
     * immediately preceding page — never recycle a stale cursor from an older page.
     */
    async function fetchSubmissionsPage(offset, limit, lastKey = '', retryConfig = {}) {
      const params = new URLSearchParams({
        offset: String(offset),
        limit: String(limit),
      });
      if (lastKey) {
        params.set('lastkey', String(lastKey));
      }
      const url = `${API.SUBMISSIONS_URL}?${params.toString()}`;
      const response = await fetchWithRetry(
        url,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        },
        retryConfig
      );

      if (response.status === 401 || response.status === 403) {
        const err = new Error(
          'LeetCode denied access to submission history (HTTP ' +
            response.status +
            '). Confirm you are signed in to leetcode.com.'
        );
        err.status = response.status;
        err.code = 'FORBIDDEN';
        throw err;
      }

      if (!response.ok) {
        const err = new Error(`LeetCode submissions API returned HTTP ${response.status}.`);
        err.status = response.status;
        err.code = 'HTTP_ERROR';
        throw err;
      }

      const contentType = response.headers ? response.headers.get('content-type') || '' : '';
      if (contentType && !contentType.includes('application/json')) {
        const err = new Error('LeetCode returned a non-JSON response (possible sign-in redirect).');
        err.code = 'INVALID_RESPONSE';
        throw err;
      }

      const data = await response.json();
      if (!data || !Array.isArray(data.submissions_dump)) {
        const err = new Error('Unexpected response format from /api/submissions/.');
        err.code = 'INVALID_FORMAT';
        throw err;
      }

      // Inspect actual response shape cleanly (do not reuse stale cursors).
      const returnedLastKey =
        typeof data.last_key === 'string' && data.last_key.trim()
          ? data.last_key.trim()
          : '';

      return {
        items: data.submissions_dump,
        hasNext: Boolean(data.has_next),
        lastKey: returnedLastKey,
      };
    }

    /**
     * Find the earliest active YYYY-MM-DD key inside a parsed submissionCalendar map.
     */
    function getEarliestCalendarDate(submissionCalendar) {
      if (!submissionCalendar || typeof submissionCalendar !== 'object') return null;
      const keys = Object.keys(submissionCalendar)
        .filter((k) => Number(submissionCalendar[k]) > 0 && dateUtils.isValidDateKey(k))
        .sort();
      return keys.length > 0 ? keys[0] : null;
    }

    /**
     * Compare oldest synced Accepted submission date against LeetCode's calendar.
     * Note: a day in submissionCalendar may contain only WA/TLE submissions, so
     * a small gap isn't proof of missing ACs, whereas a missing *entire active year*
     * or > 30 days behind the earliest active calendar date signals potential gap!
     */
    function evaluateCalendarCoverage(oldestSyncedTs, earliestCalendarDate, activeYears) {
      if (!earliestCalendarDate) {
        return { calendarGapDetected: false, coverageNote: null };
      }
      if (!oldestSyncedTs) {
        return {
          calendarGapDetected: true,
          coverageNote: `LeetCode calendar shows activity back to ${dateUtils.formatDisplayDate(earliestCalendarDate)}, but no Accepted submissions are cached yet.`,
        };
      }
      const oldestKey = dateUtils.toDateKey(oldestSyncedTs, 'UTC');
      if (!oldestKey) {
        return { calendarGapDetected: false, coverageNote: null };
      }
      const gapDays = dateUtils.diffDays(earliestCalendarDate, oldestKey);
      if (gapDays !== null && gapDays > 30) {
        return {
          calendarGapDetected: true,
          coverageNote: `Calendar shows activity back to ${dateUtils.formatDisplayDate(earliestCalendarDate)}, while cached Accepted submissions reach ${dateUtils.formatDisplayDate(oldestKey)}. Older history may be inaccessible via /api/submissions/.`,
        };
      }
      // Also check if activeYears includes an earlier year not covered by oldestKey.
      if (Array.isArray(activeYears) && activeYears.length > 0) {
        const minYear = Math.min(...activeYears.filter((y) => Number.isFinite(Number(y))));
        const oldestYear = Number(oldestKey.slice(0, 4));
        if (Number.isFinite(minYear) && Number.isFinite(oldestYear) && oldestYear > minYear) {
          return {
            calendarGapDetected: true,
            coverageNote: `Account shows active year ${minYear}, while cached Accepted submissions reach ${oldestYear}.`,
          };
        }
      }
      return { calendarGapDetected: false, coverageNote: null };
    }

    /**
     * Synchronize the signed-in user's LeetCode Accepted submissions with
     * per-page checkpointing, resumable backfill, exponential backoff retries,
     * cycle detection, and honest coverage verification.
     *
     * @param {Object} options
     * @param {'incremental'|'full'|'resume'} [options.mode='incremental']
     * @param {AbortSignal} [options.signal]
     * @param {Function} [options.onProgress] - Receives live syncMeta snapshot updates.
     * @param {number} [options.requestDelayMs] - Override pacing delay (for testing).
     * @param {number} [options.backoffBaseMs] - Override retry backoff base (for testing).
     * @param {number} [options.maxPages] - Override per-run page budget (for testing).
     */
    async function syncCurrentUser(options = {}) {
      const mode =
        options.mode || (options.fullSync ? 'full' : 'incremental');
      const signal = options.signal || null;
      const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
      const requestDelayMs =
        typeof options.requestDelayMs === 'number' ? options.requestDelayMs : API.REQUEST_DELAY_MS;
      const backoffBaseMs =
        typeof options.backoffBaseMs === 'number' ? options.backoffBaseMs : API.BACKOFF_BASE_MS;

      const retryConfigBase = {
        signal,
        baseMs: backoffBaseMs,
        maxRetries: API.MAX_RETRIES,
      };

      // Step 1: Verify active LeetCode session.
      let status;
      try {
        status = await fetchUserStatus(retryConfigBase);
      } catch (err) {
        if (err && err.code === 'ABORTED') {
          return {
            ok: false,
            status: SYNC_STATUS.PARTIAL,
            username: null,
            userData: null,
            message: 'Sync paused.',
          };
        }
        return {
          ok: false,
          status: SYNC_STATUS.FAILED,
          username: null,
          userData: null,
          message: err && err.message ? err.message : 'Unable to verify LeetCode session.',
        };
      }

      if (!status.isSignedIn || !status.username) {
        const activeUser = await storageManager.getActiveUsername();
        if (activeUser) {
          const prev = await storageManager.getUserData(activeUser);
          prev.syncMeta = {
            ...prev.syncMeta,
            status: SYNC_STATUS.FAILED,
            unauthenticated: true,
            retryStatus: null,
            lastError: 'Not signed in to leetcode.com in this browser.',
            notice: 'Sign in to leetcode.com in this browser, then retry sync.',
          };
          await storageManager.saveUserData(prev);
        }
        return {
          ok: false,
          status: SYNC_STATUS.FAILED,
          unauthenticated: true,
          username: null,
          userData: null,
          message: 'Sign in to leetcode.com in this browser to sync your Accepted submissions.',
        };
      }

      const username = status.username;
      await storageManager.setActiveUsername(username);
      const userData = await storageManager.getUserData(username);

      // Copy working state so every checkpoint saves atomically.
      let mergedSubmissions = achievementEngine.mergeSubmissions(userData.submissions, []);
      const storedAcceptedIds = new Set(mergedSubmissions.map((s) => String(s.id)));
      let checkpoint =
        mode === 'full' && options.restart === true
          ? storageManager.createEmptyCheckpoint()
          : {
              ...storageManager.createEmptyCheckpoint(),
              ...(userData.syncCheckpoint || {}),
              seenPageSignatures: Array.isArray(
                userData.syncCheckpoint && userData.syncCheckpoint.seenPageSignatures
              )
                ? [...userData.syncCheckpoint.seenPageSignatures]
                : [],
            };

      const prevMeta = userData.syncMeta || storageManager.createEmptySyncMeta();
      let pagesCompleted = Number(checkpoint.pagesCompleted || prevMeta.pagesCompleted || 0);
      let recordsRetrieved = Number(checkpoint.recordsRetrieved || prevMeta.recordsRetrieved || 0);
      const runPageBudget =
        typeof options.maxPages === 'number'
          ? options.maxPages
          : mode === 'full' || mode === 'resume'
            ? API.FULL_SYNC_BATCH_PAGES
            : API.INCREMENTAL_MAX_PAGES;
      let pagesThisRun = 0;

      const makeTimestampBounds = (subs) => {
        if (!subs || subs.length === 0) return { oldestTs: null, newestTs: null };
        return { newestTs: subs[0].timestamp, oldestTs: subs[subs.length - 1].timestamp };
      };

      const emitAndPersist = async (metaPatch, extra = {}) => {
        const bounds = makeTimestampBounds(mergedSubmissions);
        userData.submissions = mergedSubmissions;
        userData.syncCheckpoint = checkpoint;
        userData.syncMeta = {
          ...userData.syncMeta,
          oldestSyncedTimestamp: bounds.oldestTs,
          newestSyncedTimestamp: bounds.newestTs,
          pagesCompleted,
          pagesFetched: pagesCompleted,
          recordsRetrieved,
          acceptedRecordsCount: mergedSubmissions.length,
          unauthenticated: false,
          ...metaPatch,
        };
        await storageManager.saveUserData(userData);
        onProgress({ userData, syncMeta: userData.syncMeta, ...extra });
      };

      // Mark Syncing immediately.
      await emitAndPersist({
        status: SYNC_STATUS.SYNCING,
        retryStatus: null,
        lastError: null,
        notice:
          mode === 'resume'
            ? `Resuming sync from offset ${checkpoint.nextOffset}...`
            : mode === 'full'
              ? 'Starting full history sync...'
              : 'Checking for new Accepted submissions...',
      });

      const makeRetryConfig = (phaseLabel) => ({
        signal,
        baseMs: backoffBaseMs,
        maxRetries: API.MAX_RETRIES,
        onRetry: ({ attempt, maxRetries, waitMs, reason }) => {
          emitAndPersist({
            status: SYNC_STATUS.SYNCING,
            retryStatus: { attempt, maxRetries, waitMs, reason, phase: phaseLabel },
            notice: `${reason}. Retrying (${attempt}/${maxRetries}) in ${Math.max(1, Math.round(waitMs / 1000))}s...`,
          }).catch(() => {});
        },
      });

      // Step 2: Best-effort calendar fetch (current year + rolling + earliest active year for coverage check).
      let mergedCalendar = { ...(userData.submissionCalendar || {}) };
      let activeYears = Array.isArray(userData.activeYears) ? [...userData.activeYears] : [];
      try {
        const currentYear = new Date().getUTCFullYear();
        const latest = await fetchUserCalendar(username, currentYear, retryConfigBase);
        if (latest) {
          activeYears = latest.activeYears.length > 0 ? latest.activeYears : activeYears;
          mergedCalendar = { ...mergedCalendar, ...latest.submissionCalendar };
          userData.leetCodeStreak = latest.streak;
          userData.leetCodeTotalActiveDays = latest.totalActiveDays;

          // Fetch rolling calendar for heatmap alignment.
          try {
            const rolling = await fetchUserCalendar(username, null, retryConfigBase);
            if (rolling && rolling.submissionCalendar) {
              mergedCalendar = { ...mergedCalendar, ...rolling.submissionCalendar };
            }
          } catch (_) {
            // Non-fatal.
          }

          // Fetch earliest active year so coverage gap check reflects full account history.
          if (activeYears.length > 0) {
            const earliestYear = Math.min(...activeYears.filter((y) => Number.isFinite(Number(y))));
            if (Number.isFinite(earliestYear) && earliestYear < currentYear) {
              try {
                const earliestCal = await fetchUserCalendar(username, earliestYear, retryConfigBase);
                if (earliestCal && earliestCal.submissionCalendar) {
                  mergedCalendar = { ...mergedCalendar, ...earliestCal.submissionCalendar };
                }
              } catch (_) {
                // Non-fatal.
              }
            }
          }
          userData.activeYears = activeYears;
          userData.submissionCalendar = mergedCalendar;
        }
      } catch (err) {
        if (err && err.code === 'ABORTED') {
          await emitAndPersist({
            status: mergedSubmissions.length > 0 ? SYNC_STATUS.PARTIAL : SYNC_STATUS.NOT_STARTED,
            canResume: checkpoint.hasMore,
            retryStatus: null,
            notice: 'Sync paused before fetching submissions.',
          });
          return {
            ok: false,
            status: userData.syncMeta.status,
            username,
            userData,
            message: 'Sync paused.',
          };
        }
        // Non-fatal: submissions sync can continue without calendar metadata.
      }

      const earliestCalendarDate = getEarliestCalendarDate(mergedCalendar);

      // Best-effort authoritative lifetime unique solved count (for Creature Evolution).
      // Never overwrite a previously verified leetcode_stats count with a smaller incomplete fallback.
      try {
        const officialSolved = await fetchUserSolvedStats(username, retryConfigBase);
        if (typeof officialSolved === 'number' && officialSolved >= 0) {
          userData.lifetimeUniqueSolved = officialSolved;
          userData.lifetimeSolvedSource = 'leetcode_stats';
        }
      } catch (err) {
        if (err && err.code === 'ABORTED') {
          await emitAndPersist({
            status: mergedSubmissions.length > 0 ? SYNC_STATUS.PARTIAL : SYNC_STATUS.NOT_STARTED,
            canResume: checkpoint.hasMore,
            retryStatus: null,
            notice: 'Sync paused.',
          });
          return {
            ok: false,
            status: userData.syncMeta.status,
            username,
            userData,
            message: 'Sync paused.',
          };
        }
        // Non-fatal: falls back to distinct slugs in synced Accepted records.
      }
      let apiError = null;
      let usedFallback = false;
      let pausedByUser = false;
      let paginationIssue = null;
      let reachedVerifiedEnd = false;
      let headCaughtUp = false;

      // Helper to merge a single page and update ID sets immediately.
      const ingestPageItems = (items) => {
        let alreadyKnownAccepted = 0;
        let acceptedOnPage = 0;
        for (const item of items) {
          if (achievementEngine.isAcceptedSubmission(item)) {
            acceptedOnPage += 1;
            const idStr =
              item && item.id !== undefined && item.id !== null ? String(item.id) : null;
            if (idStr && storedAcceptedIds.has(idStr)) {
              alreadyKnownAccepted += 1;
            }
          }
        }
        const beforeLen = mergedSubmissions.length;
        mergedSubmissions = achievementEngine.mergeSubmissions(mergedSubmissions, items);
        for (const sub of mergedSubmissions) {
          storedAcceptedIds.add(String(sub.id));
        }
        const newlyAdded = mergedSubmissions.length - beforeLen;
        return { newlyAdded, acceptedOnPage, alreadyKnownAccepted };
      };

      const recordPageSignature = (sig) => {
        if (!checkpoint.seenPageSignatures.includes(sig)) {
          checkpoint.seenPageSignatures.push(sig);
          // Keep bounded to the most recent 600 signatures.
          if (checkpoint.seenPageSignatures.length > 600) {
            checkpoint.seenPageSignatures = checkpoint.seenPageSignatures.slice(-600);
          }
        }
      };

      try {
        // ------------------------------------------------------------------
        // PHASE 1: Head Catch-Up (skipped on explicit 'resume' when checkpoint is mid-backfill).
        // ------------------------------------------------------------------
        const runHeadPhase = mode !== 'resume' || !checkpoint.hasMore;
        const hadExistingHistory = mergedSubmissions.length > 0;
        if (runHeadPhase) {
          let headOffset = 0;
          let headLastKey = '';
          let headPreviousHasNext = false;
          const headSeenSigs = new Set();

          while (pagesThisRun < runPageBudget) {
            const page = await fetchSubmissionsPage(
              headOffset,
              API.PAGE_SIZE,
              headLastKey,
              makeRetryConfig('head')
            );
            pagesThisRun += 1;
            pagesCompleted += 1;
            recordsRetrieved += page.items.length;

            if (page.items.length === 0) {
              if (headPreviousHasNext) {
                paginationIssue = `LeetCode returned an empty page at offset ${headOffset} while has_next was true.`;
                checkpoint.hasMore = true;
                checkpoint.nextOffset = headOffset;
                checkpoint.lastKey = '';
              } else {
                reachedVerifiedEnd = true;
                checkpoint.hasMore = false;
                checkpoint.nextOffset = 0;
                checkpoint.lastKey = '';
              }
              break;
            }

            const sig = buildPageSignature(page.items);
            if (headSeenSigs.has(sig)) {
              paginationIssue = `Detected repeating submissions page at offset ${headOffset}. Stopping to avoid duplicate loop.`;
              checkpoint.hasMore = true;
              checkpoint.nextOffset = headOffset;
              checkpoint.lastKey = '';
              break;
            }
            headSeenSigs.add(sig);

            const stats = ingestPageItems(page.items);
            const nextOffset = headOffset + page.items.length;

            // Update checkpoint whenever head advances across fresh initial history.
            if (!hadExistingHistory || (mode === 'full' && options.restart === true)) {
              checkpoint.nextOffset = nextOffset;
              checkpoint.lastKey = page.lastKey || '';
              checkpoint.hasMore = page.hasNext;
              recordPageSignature(sig);
            }

            checkpoint.pagesCompleted = pagesCompleted;
            checkpoint.recordsRetrieved = recordsRetrieved;

            await emitAndPersist({
              status: SYNC_STATUS.SYNCING,
              source: 'api_submissions',
              retryStatus: null,
              notice: `Scanned page ${pagesCompleted} (${recordsRetrieved} records, ${mergedSubmissions.length} Accepted cached)...`,
            });

            if (!page.hasNext) {
              reachedVerifiedEnd = true;
              checkpoint.hasMore = false;
              checkpoint.nextOffset = 0;
              checkpoint.lastKey = '';
              break;
            }

            // On incremental catch-up with existing cache: once a page contains NO new Accepted
            // records and at least one known Accepted ID, head is caught up!
            // If backfill is still incomplete, Phase 2 immediately resumes from the tail checkpoint.
            if (
              hadExistingHistory &&
              !(mode === 'full' && options.restart === true) &&
              stats.newlyAdded === 0 &&
              stats.alreadyKnownAccepted > 0
            ) {
              headCaughtUp = true;
              break;
            }

            headPreviousHasNext = page.hasNext;
            headOffset = nextOffset;
            headLastKey = page.lastKey || '';

            if (pagesThisRun < runPageBudget) {
              await sleep(requestDelayMs, signal);
            }
          }

          // If we exited head loop purely because we hit the per-run page budget:
          if (
            pagesThisRun >= runPageBudget &&
            !reachedVerifiedEnd &&
            !headCaughtUp &&
            !paginationIssue
          ) {
            checkpoint.hasMore = true;
            if (!hadExistingHistory || (mode === 'full' && options.restart === true)) {
              checkpoint.nextOffset = headOffset;
              checkpoint.lastKey = headLastKey;
            }
          }
        }

        // ------------------------------------------------------------------
        // PHASE 2: Resumable Tail Backfill (runs whenever checkpoint.hasMore is true).
        // ------------------------------------------------------------------
        if (
          !reachedVerifiedEnd &&
          !paginationIssue &&
          checkpoint.hasMore &&
          pagesThisRun < runPageBudget
        ) {
          let tailOffset = Math.max(0, Number(checkpoint.nextOffset || 0));
          let tailLastKey = checkpoint.lastKey || '';
          let tailPreviousHasNext = true;
          const tailSeenSigs = new Set(checkpoint.seenPageSignatures);

          while (pagesThisRun < runPageBudget) {
            if (pagesThisRun > 0) {
              await sleep(requestDelayMs, signal);
            }

            const page = await fetchSubmissionsPage(
              tailOffset,
              API.PAGE_SIZE,
              tailLastKey,
              makeRetryConfig('backfill')
            );
            pagesThisRun += 1;
            pagesCompleted += 1;
            recordsRetrieved += page.items.length;

            if (page.items.length === 0) {
              if (tailPreviousHasNext) {
                paginationIssue = `LeetCode returned an empty page at offset ${tailOffset} while has_next was true (possible server pagination cap).`;
                checkpoint.hasMore = false; // Cannot advance further reliably; keep partial honest.
                checkpoint.nextOffset = tailOffset;
                checkpoint.lastKey = '';
              } else {
                reachedVerifiedEnd = true;
                checkpoint.hasMore = false;
                checkpoint.nextOffset = 0;
                checkpoint.lastKey = '';
              }
              break;
            }

            const sig = buildPageSignature(page.items);
            if (tailSeenSigs.has(sig)) {
              // On a resumed sync, a page shifted by 1–2 new submissions may collide slightly —
              // only abort if exact full page signature repeats.
              paginationIssue = `Detected duplicate page at offset ${tailOffset}. Pagination halted to prevent loops.`;
              checkpoint.hasMore = true;
              checkpoint.nextOffset = tailOffset;
              checkpoint.lastKey = '';
              break;
            }
            tailSeenSigs.add(sig);
            recordPageSignature(sig);

            ingestPageItems(page.items);

            const nextOffset = tailOffset + page.items.length;
            checkpoint.nextOffset = nextOffset;
            checkpoint.lastKey = page.lastKey || '';
            checkpoint.hasMore = page.hasNext;
            checkpoint.pagesCompleted = pagesCompleted;
            checkpoint.recordsRetrieved = recordsRetrieved;

            await emitAndPersist({
              status: SYNC_STATUS.SYNCING,
              source: 'api_submissions',
              retryStatus: null,
              notice: `Backfilling history (offset ${tailOffset}, ${mergedSubmissions.length} Accepted cached)...`,
            });

            if (!page.hasNext) {
              reachedVerifiedEnd = true;
              checkpoint.hasMore = false;
              checkpoint.nextOffset = 0;
              checkpoint.lastKey = '';
              break;
            }

            tailPreviousHasNext = page.hasNext;
            tailOffset = nextOffset;
            tailLastKey = page.lastKey || '';
          }
        }
      } catch (err) {
        if (err && err.code === 'ABORTED') {
          pausedByUser = true;
          checkpoint.interruptedAt = new Date().toISOString();
          checkpoint.hasMore = checkpoint.hasMore || !reachedVerifiedEnd;
        } else {
          apiError = err;
          checkpoint.lastBackfillError = err ? err.message : 'Unknown error';
          checkpoint.interruptedAt = new Date().toISOString();

          // Fallback ONLY when /api/submissions/ yielded zero cached records so far.
          if (mergedSubmissions.length === 0) {
            try {
              const recent = await fetchRecentAcSubmissions(username, 20, retryConfigBase);
              if (recent.length > 0) {
                ingestPageItems(recent);
                recordsRetrieved += recent.length;
                usedFallback = true;
                checkpoint.hasMore = true;
              }
            } catch (_) {
              // Keep original apiError.
            }
          }
        }
      }

      // ------------------------------------------------------------------
      // Final Honest Status Classification (NEVER mark Complete when uncertain).
      // ------------------------------------------------------------------
      const bounds = makeTimestampBounds(mergedSubmissions);
      const coverage = evaluateCalendarCoverage(
        bounds.oldestTs,
        earliestCalendarDate,
        activeYears
      );
      const nowIso = new Date().toISOString();

      const priorVerifiedComplete =
        prevMeta.historyComplete &&
        !checkpoint.hasMore &&
        !coverage.calendarGapDetected &&
        !paginationIssue;

      const historyVerifiedComplete = Boolean(
        !usedFallback &&
          !apiError &&
          !pausedByUser &&
          !paginationIssue &&
          !coverage.calendarGapDetected &&
          (reachedVerifiedEnd || (headCaughtUp && priorVerifiedComplete))
      );

      let finalStatus;
      let source = usedFallback
        ? 'recent_ac'
        : pagesThisRun > 0 || prevMeta.source === 'api_submissions'
          ? 'api_submissions'
          : prevMeta.source;
      let lastError = null;
      let notice = null;
      let canResume = false;

      if (apiError && mergedSubmissions.length === 0) {
        finalStatus = SYNC_STATUS.FAILED;
        lastError = apiError.message;
        notice = apiError.message;
        canResume = true;
      } else if (usedFallback) {
        finalStatus = SYNC_STATUS.PARTIAL;
        lastError = apiError ? apiError.message : null;
        notice =
          'Using recent Accepted submissions fallback (~20 latest ACs only). /api/submissions/ was unavailable.';
        canResume = true;
      } else if (pausedByUser) {
        finalStatus = mergedSubmissions.length > 0 ? SYNC_STATUS.PARTIAL : SYNC_STATUS.NOT_STARTED;
        canResume = checkpoint.hasMore;
        notice = `Sync paused at offset ${checkpoint.nextOffset}. Click Resume Sync to continue.`;
      } else if (apiError) {
        finalStatus = SYNC_STATUS.PARTIAL;
        lastError = apiError.message;
        canResume = true;
        notice = `Interrupted at offset ${checkpoint.nextOffset}: ${apiError.message}`;
      } else if (paginationIssue) {
        finalStatus = SYNC_STATUS.PARTIAL;
        lastError = paginationIssue;
        canResume = checkpoint.hasMore;
        notice = paginationIssue;
      } else if (historyVerifiedComplete) {
        finalStatus = SYNC_STATUS.COMPLETE;
        canResume = false;
        notice = null;
      } else if (checkpoint.hasMore) {
        finalStatus = SYNC_STATUS.PARTIAL;
        canResume = true;
        notice = `Batch finished (${mergedSubmissions.length} Accepted cached, offset ${checkpoint.nextOffset}). Click Resume Sync to continue historical backfill.`;
      } else if (coverage.calendarGapDetected) {
        finalStatus = SYNC_STATUS.PARTIAL;
        canResume = false;
        notice = coverage.coverageNote;
      } else {
        finalStatus = SYNC_STATUS.PARTIAL;
        canResume = checkpoint.hasMore;
        notice = 'Historical coverage could not be fully verified.';
      }

      const isSuccessfulRun =
        finalStatus === SYNC_STATUS.COMPLETE ||
        (finalStatus === SYNC_STATUS.PARTIAL && !apiError && !usedFallback && !pausedByUser);

      await emitAndPersist({
        status: finalStatus,
        source,
        historyComplete: historyVerifiedComplete,
        canResume,
        lastSyncedAt: nowIso,
        lastSuccessfulSyncAt: isSuccessfulRun ? nowIso : prevMeta.lastSuccessfulSyncAt || null,
        lastFullSyncAt:
          historyVerifiedComplete && (reachedVerifiedEnd || !prevMeta.lastFullSyncAt)
            ? nowIso
            : prevMeta.lastFullSyncAt || null,
        earliestCalendarDate,
        calendarGapDetected: coverage.calendarGapDetected,
        retryStatus: null,
        lastError,
        notice,
      });

      return {
        ok: finalStatus !== SYNC_STATUS.FAILED,
        status: finalStatus,
        username,
        userData,
        message: notice || `Complete — ${mergedSubmissions.length} Accepted submissions synced.`,
      };
    }

    return Object.freeze({
      parseRetryAfterMs,
      computeBackoffMs,
      buildPageSignature,
      evaluateCalendarCoverage,
      fetchUserStatus,
      fetchUserCalendar,
      fetchUserSolvedStats,
      fetchRecentAcSubmissions,
      fetchSubmissionsPage,
      syncCurrentUser,
    });
  }
);
