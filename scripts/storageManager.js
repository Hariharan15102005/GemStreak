/**
 * GemStreak — chrome.storage.local abstraction.
 * Stores only compact accepted submission metadata, calendar counts, UI settings,
 * and toast deduplication keys. Never stores passwords, tokens, or cookies.
 */
(function (root, factory) {
  let constants;
  if (typeof module !== 'undefined' && module.exports) {
    constants = require('./constants.js');
  } else {
    constants = root.GemStreak.constants;
  }
  const api = factory(constants);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.storageManager = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (constants) {
  'use strict';

  const { STORAGE_KEYS, SCHEMA_VERSION, DEFAULT_SETTINGS } = constants;

  function getStorageArea() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  function storageGet(keys) {
    const area = getStorageArea();
    if (!area) return Promise.resolve({});
    return new Promise((resolve, reject) => {
      area.get(keys, (items) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(items || {});
      });
    });
  }

  function storageSet(items) {
    const area = getStorageArea();
    if (!area) return Promise.resolve();
    return new Promise((resolve, reject) => {
      area.set(items, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  function storageRemove(keys) {
    const area = getStorageArea();
    if (!area) return Promise.resolve();
    return new Promise((resolve, reject) => {
      area.remove(keys, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  function userKey(username) {
    return `${STORAGE_KEYS.USERS_PREFIX}${String(username || '').trim().toLowerCase()}`;
  }

  function createEmptyCheckpoint() {
    return {
      hasMore: false,
      nextOffset: 0,
      lastKey: '',
      pagesCompleted: 0,
      recordsRetrieved: 0,
      // Keep page signatures bounded so we can detect repeating/stuck cursors even across resumes.
      seenPageSignatures: [],
      // Records IDs encountered during backfill to distinguish new head records from tail overlap.
      lastKnownOldestId: null,
      lastBackfillError: null,
      interruptedAt: null,
    };
  }

  function createEmptySyncMeta() {
    return {
      status: constants.SYNC_STATUS.NOT_STARTED, // 'not_started' | 'syncing' | 'complete' | 'partial' | 'failed'
      source: null, // 'api_submissions' | 'recent_ac' | null
      historyComplete: false,
      canResume: false,
      lastSyncedAt: null,
      lastSuccessfulSyncAt: null,
      lastFullSyncAt: null,
      oldestSyncedTimestamp: null,
      newestSyncedTimestamp: null,
      earliestCalendarDate: null,
      calendarGapDetected: false,
      pagesFetched: 0, // Back-compat alias for pagesCompleted
      pagesCompleted: 0,
      recordsRetrieved: 0,
      acceptedRecordsCount: 0,
      retryStatus: null, // e.g., { attempt, maxRetries, waitMs, reason }
      lastError: null,
      notice: null,
      unauthenticated: false,
    };
  }

  function createEmptyUserRecord(username) {
    return {
      username,
      submissions: [], // Compact accepted records: { id, slug, title, timestamp, statusDisplay }
      submissionCalendar: {}, // Raw LeetCode UTC calendar totals (coverage cross-check & alignment)
      activeYears: [],
      leetCodeStreak: null,
      leetCodeTotalActiveDays: null,
      lifetimeUniqueSolved: null, // Authoritative LeetCode submitStatsGlobal All count
      lifetimeSolvedSource: null, // 'leetcode_stats' | 'synced_fallback' | null
      selectedCreatureId: null, // User's equipped creature (validated against unlocked set)
      syncCheckpoint: createEmptyCheckpoint(),
      syncMeta: createEmptySyncMeta(),
    };
  }

  async function ensureSchema() {
    const items = await storageGet([STORAGE_KEYS.VERSION]);
    if (items[STORAGE_KEYS.VERSION] !== SCHEMA_VERSION) {
      // Raw accepted submission records are preserved intact and recalculated dynamically
      // by achievementEngine using total Accepted submissions (deduplicated by ID only).
      await storageSet({ [STORAGE_KEYS.VERSION]: SCHEMA_VERSION });
    }
  }

  async function getSettings() {
    const items = await storageGet([STORAGE_KEYS.SETTINGS]);
    return {
      ...DEFAULT_SETTINGS,
      ...(items[STORAGE_KEYS.SETTINGS] || {}),
    };
  }

  async function saveSettings(patch) {
    const current = await getSettings();
    const next = {
      ...current,
      ...(patch || {}),
    };
    await storageSet({ [STORAGE_KEYS.SETTINGS]: next });
    return next;
  }

  async function getActiveUsername() {
    const items = await storageGet([STORAGE_KEYS.ACTIVE_USER]);
    return items[STORAGE_KEYS.ACTIVE_USER] || null;
  }

  async function setActiveUsername(username) {
    if (!username) {
      await storageRemove([STORAGE_KEYS.ACTIVE_USER]);
      return null;
    }
    await storageSet({ [STORAGE_KEYS.ACTIVE_USER]: username });
    return username;
  }

  async function getUserData(username) {
    if (!username) return null;
    const key = userKey(username);
    const items = await storageGet([key]);
    const existing = items[key];
    if (!existing) {
      return createEmptyUserRecord(username);
    }
    const base = createEmptyUserRecord(username);
    const mergedMeta = {
      ...base.syncMeta,
      ...(existing.syncMeta || {}),
    };
    // Migrate legacy v1/v2 status labels cleanly without losing cached submissions.
    if (mergedMeta.status === 'idle') {
      mergedMeta.status =
        existing.submissions && existing.submissions.length > 0
          ? constants.SYNC_STATUS.PARTIAL
          : constants.SYNC_STATUS.NOT_STARTED;
    } else if (mergedMeta.status === 'error' || mergedMeta.status === 'unauthenticated') {
      mergedMeta.unauthenticated = mergedMeta.status === 'unauthenticated';
      mergedMeta.status = constants.SYNC_STATUS.FAILED;
    }
    return {
      ...base,
      ...existing,
      syncCheckpoint: {
        ...base.syncCheckpoint,
        ...(existing.syncCheckpoint || {}),
      },
      syncMeta: mergedMeta,
    };
  }

  async function saveUserData(userData) {
    if (!userData || !userData.username) {
      throw new Error('Cannot save user data without a username.');
    }
    const key = userKey(userData.username);
    await storageSet({ [key]: userData });
    return userData;
  }

  async function clearUserData(username) {
    if (!username) return;
    await storageRemove([userKey(username)]);
  }

  async function getNotifiedAchievements() {
    const items = await storageGet([STORAGE_KEYS.NOTIFIED_ACHIEVEMENTS]);
    const map = items[STORAGE_KEYS.NOTIFIED_ACHIEVEMENTS];
    return map && typeof map === 'object' ? map : {};
  }

  async function markAchievementNotified(username, dateKey, tierId) {
    if (!username || !dateKey || !tierId || tierId === 'none') return false;
    const key = `${String(username).toLowerCase()}:${dateKey}:${tierId}`;
    const map = await getNotifiedAchievements();
    if (map[key]) return false;

    // Keep the dedup map bounded to the last ~400 entries.
    const entries = Object.entries(map);
    const next = {};
    const keep = entries.slice(-399);
    for (const [k, v] of keep) next[k] = v;
    next[key] = Date.now();
    await storageSet({ [STORAGE_KEYS.NOTIFIED_ACHIEVEMENTS]: next });
    return true;
  }

  async function hasAchievementBeenNotified(username, dateKey, tierId) {
    if (!username || !dateKey || !tierId || tierId === 'none') return true;
    const key = `${String(username).toLowerCase()}:${dateKey}:${tierId}`;
    const map = await getNotifiedAchievements();
    return Boolean(map[key]);
  }

  async function hasEvolutionBeenNotified(username, creatureId) {
    if (!username || !creatureId) return true;
    const items = await storageGet([STORAGE_KEYS.NOTIFIED_EVOLUTIONS]);
    const map = items[STORAGE_KEYS.NOTIFIED_EVOLUTIONS];
    if (!map || typeof map !== 'object') return false;
    return Boolean(map[`${String(username).toLowerCase()}:${creatureId}`]);
  }

  async function markEvolutionNotified(username, creatureId) {
    if (!username || !creatureId) return false;
    const items = await storageGet([STORAGE_KEYS.NOTIFIED_EVOLUTIONS]);
    const map =
      items[STORAGE_KEYS.NOTIFIED_EVOLUTIONS] && typeof items[STORAGE_KEYS.NOTIFIED_EVOLUTIONS] === 'object'
        ? { ...items[STORAGE_KEYS.NOTIFIED_EVOLUTIONS] }
        : {};
    const key = `${String(username).toLowerCase()}:${creatureId}`;
    if (map[key]) return false;
    map[key] = Date.now();
    await storageSet({ [STORAGE_KEYS.NOTIFIED_EVOLUTIONS]: map });
    return true;
  }

  async function getCompanionState() {
    const items = await storageGet([STORAGE_KEYS.COMPANION_STATE]);
    const raw = items[STORAGE_KEYS.COMPANION_STATE];
    if (!raw || typeof raw !== 'object') return null;
    return raw;
  }

  async function saveCompanionState(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.creatureId) return;
    await storageSet({
      [STORAGE_KEYS.COMPANION_STATE]: {
        creatureId: String(snapshot.creatureId),
        zoneId: String(snapshot.zoneId || 'br'),
        facing: snapshot.facing === -1 ? -1 : 1,
        state: String(snapshot.state || 'IDLE'),
        lastSpecialAt: Number(snapshot.lastSpecialAt || 0),
        updatedAt: Date.now(),
      },
    });
  }

  return Object.freeze({
    createEmptyCheckpoint,
    createEmptySyncMeta,
    createEmptyUserRecord,
    ensureSchema,
    getSettings,
    saveSettings,
    getActiveUsername,
    setActiveUsername,
    getUserData,
    saveUserData,
    clearUserData,
    getNotifiedAchievements,
    markAchievementNotified,
    hasAchievementBeenNotified,
    hasEvolutionBeenNotified,
    markEvolutionNotified,
    getCompanionState,
    saveCompanionState,
  });
});
