'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// In-memory chrome.storage.local mock
const mockStore = {};
function resetMockStore() {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
}

global.chrome = {
  runtime: { lastError: null },
  storage: {
    local: {
      get(keys, cb) {
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of list) {
          if (k in mockStore) out[k] = structuredClone(mockStore[k]);
        }
        cb(out);
      },
      set(items, cb) {
        for (const [k, v] of Object.entries(items)) {
          mockStore[k] = structuredClone(v);
        }
        cb();
      },
      remove(keys, cb) {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const k of list) delete mockStore[k];
        cb();
      },
    },
  },
};

function makeJsonResponse(body, status = 200, extraHeaders = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        const key = name.toLowerCase();
        if (key === 'content-type') return 'application/json';
        return extraHeaders[key] ?? null;
      },
    },
    async json() {
      return body;
    },
  };
}

function makeGraphqlHandler(username, calendarOverrides = {}, recentAc = []) {
  return (opts) => {
    const body = JSON.parse(opts.body);
    if (body.query.includes('globalData')) {
      return makeJsonResponse({
        data: { userStatus: { username, isSignedIn: Boolean(username), avatar: null } },
      });
    }
    if (body.query.includes('userProfileCalendar')) {
      return makeJsonResponse({
        data: {
          matchedUser: {
            userCalendar: {
              activeYears: calendarOverrides.activeYears || [2026],
              streak: calendarOverrides.streak ?? 2,
              totalActiveDays: calendarOverrides.totalActiveDays ?? 5,
              submissionCalendar: calendarOverrides.submissionCalendar || '{}',
            },
          },
        },
      });
    }
    if (body.query.includes('recentAcSubmissions')) {
      return makeJsonResponse({ data: { recentAcSubmissionList: recentAc } });
    }
    if (body.query.includes('userProblemsSolved')) {
      return makeJsonResponse({
        data: {
          matchedUser: {
            submitStatsGlobal: {
              acSubmissionNum: [
                { difficulty: 'All', count: calendarOverrides.solvedAll ?? 2250 },
                { difficulty: 'Easy', count: 500 },
              ],
            },
          },
        },
      });
    }
    throw new Error('Unexpected GraphQL query');
  };
}

const submissionService = require('../scripts/submissionService.js');
const storageManager = require('../scripts/storageManager.js');
const achievementEngine = require('../scripts/achievementEngine.js');

test('computeBackoffMs increases exponentially and honors Retry-After', () => {
  const b1 = submissionService.computeBackoffMs(1, null, 100);
  const b2 = submissionService.computeBackoffMs(2, null, 100);
  const b3 = submissionService.computeBackoffMs(3, null, 100);
  assert.ok(b1 >= 100 && b1 < 550);
  assert.ok(b2 >= 200 && b2 < 650);
  assert.ok(b3 >= 400 && b3 < 850);
  assert.equal(submissionService.parseRetryAfterMs('3'), 3000);
  assert.equal(submissionService.computeBackoffMs(1, '5', 100), 5000);
  assert.equal(submissionService.parseRetryAfterMs('invalid'), null);
});

test('syncCurrentUser handles unauthenticated sessions cleanly', async () => {
  resetMockStore();
  global.fetch = async (url, opts) => {
    if (String(url).includes('/graphql')) return makeGraphqlHandler('')(opts);
    throw new Error(`Unexpected URL: ${url}`);
  };

  const res = await submissionService.syncCurrentUser({ requestDelayMs: 0, backoffBaseMs: 1 });
  assert.equal(res.ok, false);
  assert.equal(res.status, 'failed');
  assert.equal(res.unauthenticated, true);
});

test('full pagination counts repeated Accepted slugs and deduplicates identical submission IDs', async () => {
  resetMockStore();
  const ts = Math.floor(Date.UTC(2026, 11, 23, 8, 0, 0) / 1000);
  const cal = JSON.stringify({ [Math.floor(Date.UTC(2026, 11, 23) / 1000)]: 5 });
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) return makeGraphqlHandler('coder42', { submissionCalendar: cal })(opts);
    if (u.includes('/api/submissions/')) {
      if (u.includes('offset=0')) {
        return makeJsonResponse({
          has_next: true,
          last_key: 'k1',
          submissions_dump: [
            { id: 1, title: 'Two Sum', title_slug: 'two-sum', timestamp: ts, status_display: 'Accepted' },
            { id: 2, title: 'Two Sum', title_slug: 'two-sum', timestamp: ts - 10, status_display: 'Wrong Answer' },
          ],
        });
      }
      // Offset 2 repeats ID 1 (overlap) + adds two more Accepted records for 'two-sum'.
      return makeJsonResponse({
        has_next: false,
        last_key: '',
        submissions_dump: [
          { id: 1, title: 'Two Sum', title_slug: 'two-sum', timestamp: ts, status_display: 'Accepted' },
          { id: 3, title: 'Two Sum', title_slug: 'two-sum', timestamp: ts - 20, status_display: 'Accepted' },
          { id: 4, title: 'Two Sum', title_slug: 'two-sum', timestamp: ts - 30, status_display: 'Accepted' },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });

  assert.equal(res.ok, true);
  assert.equal(res.status, 'complete');
  assert.equal(res.userData.syncMeta.historyComplete, true);
  assert.equal(res.userData.syncMeta.canResume, false);
  assert.equal(res.userData.syncMeta.pagesCompleted, 2);
  assert.equal(res.userData.syncMeta.recordsRetrieved, 5);
  assert.equal(res.userData.submissions.length, 3); // IDs 1, 3, 4 (WA ID 2 & duplicate ID 1 excluded)

  // Recalculated achievement must be Diamond (3 Accepted submissions on same day).
  const analysis = achievementEngine.analyzeSubmissions(res.userData.submissions, {
    timeZoneMode: 'UTC',
    todayKey: '2026-12-23',
  });
  assert.equal(analysis.today.acceptedCount, 3);
  assert.equal(analysis.today.tier.id, 'diamond');
});

test('interrupted sync (HTTP 429) checkpoints page 1 and resumes cleanly from offset 2', async () => {
  resetMockStore();
  const ts = Math.floor(Date.UTC(2026, 11, 22, 10, 0, 0) / 1000);
  let failOffset2 = true;
  const seenOffsets = [];

  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) return makeGraphqlHandler('resumeUser')(opts);
    if (u.includes('/api/submissions/')) {
      const m = /offset=(\d+)/.exec(u);
      const off = m ? Number(m[1]) : 0;
      seenOffsets.push(off);
      if (off === 0) {
        return makeJsonResponse({
          has_next: true,
          last_key: 'cursor_p1',
          submissions_dump: [
            { id: 100, title: 'P1', title_slug: 'p1', timestamp: ts, status_display: 'Accepted' },
            { id: 101, title: 'P1', title_slug: 'p1', timestamp: ts - 10, status_display: 'Accepted' },
          ],
        });
      }
      if (off === 2 && failOffset2) {
        return makeJsonResponse({ error: 'Rate limited' }, 429);
      }
      return makeJsonResponse({
        has_next: false,
        last_key: '',
        submissions_dump: [
          { id: 102, title: 'P2', title_slug: 'p2', timestamp: ts - 86400, status_display: 'Accepted' },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  // Run 1: fails on offset 2 after retries, checkpoints page 1.
  const first = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });
  assert.equal(first.status, 'partial');
  assert.equal(first.userData.syncMeta.historyComplete, false);
  assert.equal(first.userData.syncMeta.canResume, true);
  assert.equal(first.userData.syncCheckpoint.nextOffset, 2);
  assert.equal(first.userData.submissions.length, 2);

  // Run 2: Resume picks up directly from offset 2 (skips offset 0!).
  failOffset2 = false;
  seenOffsets.length = 0;
  const resumed = await submissionService.syncCurrentUser({
    mode: 'resume',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });
  assert.deepEqual(seenOffsets, [2]);
  assert.equal(resumed.status, 'complete');
  assert.equal(resumed.userData.syncMeta.historyComplete, true);
  assert.equal(resumed.userData.syncMeta.canResume, false);
  assert.equal(resumed.userData.submissions.length, 3);
});

test('retries transient HTTP 500 error and records retry status', async () => {
  resetMockStore();
  const ts = Math.floor(Date.UTC(2026, 11, 23, 12, 0, 0) / 1000);
  let attempts = 0;
  const retryEvents = [];

  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) return makeGraphqlHandler('retryUser')(opts);
    if (u.includes('/api/submissions/')) {
      attempts += 1;
      if (attempts === 1) {
        return makeJsonResponse({ error: 'Server error' }, 503);
      }
      return makeJsonResponse({
        has_next: false,
        last_key: '',
        submissions_dump: [
          { id: 7, title: 'Ok', title_slug: 'ok', timestamp: ts, status_display: 'Accepted' },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
    onProgress: (snap) => {
      if (snap.syncMeta && snap.syncMeta.retryStatus) {
        retryEvents.push(snap.syncMeta.retryStatus);
      }
    },
  });

  assert.equal(res.status, 'complete');
  assert.equal(attempts, 2);
  assert.ok(retryEvents.length >= 1);
  assert.match(retryEvents[0].reason, /503/);
});

test('empty page while has_next is true NEVER marks history complete', async () => {
  resetMockStore();
  const ts = Math.floor(Date.UTC(2026, 11, 23, 12, 0, 0) / 1000);

  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) return makeGraphqlHandler('emptyTrapUser')(opts);
    if (u.includes('/api/submissions/')) {
      if (u.includes('offset=0')) {
        return makeJsonResponse({
          has_next: true,
          last_key: 'k1',
          submissions_dump: [
            { id: 1, title: 'A', title_slug: 'a', timestamp: ts, status_display: 'Accepted' },
          ],
        });
      }
      return makeJsonResponse({ has_next: false, last_key: '', submissions_dump: [] });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });

  assert.equal(res.status, 'partial');
  assert.equal(res.userData.syncMeta.historyComplete, false);
  assert.match(res.userData.syncMeta.lastError, /empty page/i);
});

test('repeating page signature halts loop safely and marks Partial', async () => {
  resetMockStore();
  const ts = Math.floor(Date.UTC(2026, 11, 23, 12, 0, 0) / 1000);

  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) return makeGraphqlHandler('loopUser')(opts);
    if (u.includes('/api/submissions/')) {
      return makeJsonResponse({
        has_next: true,
        last_key: 'stuck_cursor',
        submissions_dump: [
          { id: 55, title: 'Same', title_slug: 'same', timestamp: ts, status_display: 'Accepted' },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });

  assert.equal(res.status, 'partial');
  assert.equal(res.userData.syncMeta.historyComplete, false);
  assert.match(res.userData.syncMeta.lastError, /repeating/i);
  assert.equal(res.userData.submissions.length, 1);
});

test('calendar coverage gap prevents false Complete status', async () => {
  resetMockStore();
  const recentTs = Math.floor(Date.UTC(2026, 11, 23, 12, 0, 0) / 1000);
  const oldCalendarTs = Math.floor(Date.UTC(2024, 2, 10, 0, 0, 0) / 1000);

  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) {
      return makeGraphqlHandler('gapUser', {
        activeYears: [2024, 2026],
        submissionCalendar: JSON.stringify({ [oldCalendarTs]: 4 }),
      })(opts);
    }
    if (u.includes('/api/submissions/')) {
      return makeJsonResponse({
        has_next: false,
        last_key: '',
        submissions_dump: [
          { id: 1, title: 'A', title_slug: 'a', timestamp: recentTs, status_display: 'Accepted' },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });

  assert.equal(res.status, 'partial');
  assert.equal(res.userData.syncMeta.historyComplete, false);
  assert.equal(res.userData.syncMeta.calendarGapDetected, true);
});

test('incremental sync after Complete catches up new submission without re-scanning all history', async () => {
  resetMockStore();
  const baseTs = Math.floor(Date.UTC(2026, 11, 22, 12, 0, 0) / 1000);
  let includeNew = false;

  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) return makeGraphqlHandler('incUser')(opts);
    if (u.includes('/api/submissions/')) {
      if (!includeNew) {
        return makeJsonResponse({
          has_next: false,
          last_key: '',
          submissions_dump: [
            { id: 1, title: 'Old', title_slug: 'old', timestamp: baseTs, status_display: 'Accepted' },
          ],
        });
      }
      if (u.includes('offset=0')) {
        return makeJsonResponse({
          has_next: true,
          last_key: 'k_new',
          submissions_dump: [
            { id: 2, title: 'New', title_slug: 'new', timestamp: baseTs + 86400, status_display: 'Accepted' },
          ],
        });
      }
      return makeJsonResponse({
        has_next: true, // Even if more pages exist behind known ID 1, incremental stops cleanly!
        last_key: 'k_old',
        submissions_dump: [
          { id: 1, title: 'Old', title_slug: 'old', timestamp: baseTs, status_display: 'Accepted' },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const initial = await submissionService.syncCurrentUser({
    mode: 'full',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });
  assert.equal(initial.status, 'complete');

  includeNew = true;
  const inc = await submissionService.syncCurrentUser({
    mode: 'incremental',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });
  assert.equal(inc.status, 'complete');
  assert.equal(inc.userData.syncMeta.historyComplete, true);
  assert.equal(inc.userData.submissions.length, 2);
});

test('falls back to recentAcSubmissionList on HTTP 403 and marks Partial + resumable', async () => {
  resetMockStore();
  const ts = Math.floor(Date.UTC(2026, 11, 23, 9, 0, 0) / 1000);
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/graphql')) {
      return makeGraphqlHandler('fallbackUser', {}, [
        { id: '900', title: 'Valid Anagram', titleSlug: 'valid-anagram', timestamp: String(ts) },
      ])(opts);
    }
    if (u.includes('/api/submissions/')) {
      return makeJsonResponse({ error: 'Forbidden' }, 403);
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await submissionService.syncCurrentUser({
    mode: 'incremental',
    requestDelayMs: 0,
    backoffBaseMs: 1,
  });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'partial');
  assert.equal(res.userData.syncMeta.source, 'recent_ac');
  assert.equal(res.userData.syncMeta.historyComplete, false);
  assert.equal(res.userData.syncMeta.canResume, true);
  assert.equal(res.userData.submissions.length, 1);
  await storageManager.clearUserData('fallbackUser');
});
