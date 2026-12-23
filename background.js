/**
 * GemStreak — MV3 Background Service Worker.
 * Orchestrates LeetCode syncs, caches accepted submissions in chrome.storage.local,
 * checks newly unlocked gemstone tiers, and broadcasts state updates to open tabs/popup.
 */
'use strict';

importScripts(
  'scripts/constants.js',
  'scripts/dateUtils.js',
  'scripts/achievementEngine.js',
  'scripts/creatures.js',
  'scripts/storageManager.js',
  'scripts/submissionService.js'
);

const { constants, achievementEngine, creatures, storageManager, submissionService } =
  globalThis.GemStreak;
const { MESSAGES, API } = constants;

let activeSyncPromise = null;
let activeSyncController = null;
let lastSubmissionTriggerMs = 0;

/**
 * Build the complete analyzed view payload returned to popup & content scripts.
 */
async function buildStatePayload() {
  await storageManager.ensureSchema();
  const settings = await storageManager.getSettings();
  const username = await storageManager.getActiveUsername();

  if (!username) {
    const emptyAnalysis = achievementEngine.analyzeSubmissions([], {
      timeZoneMode: settings.timezoneMode,
    });
    return {
      username: null,
      settings,
      syncMeta: storageManager.createEmptySyncMeta(),
      syncCheckpoint: storageManager.createEmptyCheckpoint(),
      submissionCalendar: {},
      activeYears: [],
      leetCodeStreak: null,
      leetCodeTotalActiveDays: null,
      lifetimeSolvedSource: null,
      evolution: creatures.computeEvolution(0, null),
      analysis: emptyAnalysis,
    };
  }

  const userData = await storageManager.getUserData(username);
  const analysis = achievementEngine.analyzeSubmissions(userData.submissions, {
    timeZoneMode: settings.timezoneMode,
  });

  // Authoritative lifetime unique solved count (separate from daily total Accepted submissions!).
  // Never replace verified leetcode_stats with an incomplete smaller synced fallback.
  const distinctSyncedSlugs = new Set((userData.submissions || []).map((s) => s.slug).filter(Boolean)).size;
  const hasOfficial =
    typeof userData.lifetimeUniqueSolved === 'number' &&
    userData.lifetimeSolvedSource === 'leetcode_stats';
  const lifetimeSolved = hasOfficial
    ? userData.lifetimeUniqueSolved
    : typeof userData.lifetimeUniqueSolved === 'number'
      ? Math.max(userData.lifetimeUniqueSolved, distinctSyncedSlugs)
      : distinctSyncedSlugs;
  const lifetimeSolvedSource = hasOfficial ? 'leetcode_stats' : 'synced_fallback';

  const evolution = creatures.computeEvolution(lifetimeSolved, userData.selectedCreatureId);

  return {
    username: userData.username,
    settings,
    syncMeta: userData.syncMeta,
    syncCheckpoint: userData.syncCheckpoint,
    submissionCalendar: userData.submissionCalendar || {},
    activeYears: userData.activeYears || [],
    leetCodeStreak: userData.leetCodeStreak,
    leetCodeTotalActiveDays: userData.leetCodeTotalActiveDays,
    lifetimeSolvedSource,
    evolution,
    analysis,
  };
}

/**
 * Broadcast updated state to all open LeetCode tabs (best-effort, ignores closed receivers).
 */
async function broadcastStateUpdate(payload, extra = {}) {
  const message = {
    type: MESSAGES.STATE_UPDATED,
    payload,
    ...extra,
  };

  // Notify popup or extension pages if listening.
  try {
    chrome.runtime.sendMessage(message, () => {
      void chrome.runtime.lastError;
    });
  } catch (_) {
    // Ignore when no extension page is open.
  }

  // Notify active LeetCode tabs directly.
  try {
    const tabs = await chrome.tabs.query({ url: 'https://leetcode.com/*' });
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        chrome.tabs.sendMessage(tab.id, message, () => {
          void chrome.runtime.lastError;
        });
      }
    }
  } catch (_) {
    // Non-fatal: tabs permission is not required for query with host_permissions on MV3,
    // and content scripts also listen to chrome.storage.onChanged as a reliable backup.
  }
}

/**
 * Deduplicated, abortable, checkpointed sync runner.
 */
async function runSync({ mode = 'incremental', restart = false, reason = 'manual' } = {}) {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const controller = new AbortController();
  activeSyncController = controller;

  activeSyncPromise = (async () => {
    const beforeState = await buildStatePayload();
    const prevTodayTierRank =
      beforeState.username && beforeState.analysis && beforeState.analysis.today
        ? beforeState.analysis.today.tier.rank
        : 0;
    const prevTodayKey =
      beforeState.analysis && beforeState.analysis.todayKey
        ? beforeState.analysis.todayKey
        : null;
    const prevEvolutionLevel =
      beforeState.username && beforeState.evolution ? beforeState.evolution.evolutionLevel : 0;
    const prevCreatureId =
      beforeState.username && beforeState.evolution && beforeState.evolution.highestUnlocked
        ? beforeState.evolution.highestUnlocked.id
        : null;

    let lastBroadcastMs = 0;
    const result = await submissionService.syncCurrentUser({
      mode,
      restart,
      signal: controller.signal,
      onProgress: () => {
        // Throttle live UI progress broadcasts to avoid flooding tabs/popup.
        const now = Date.now();
        if (now - lastBroadcastMs >= 250) {
          lastBroadcastMs = now;
          buildStatePayload()
            .then((snap) => broadcastStateUpdate(snap))
            .catch(() => {});
        }
      },
    });
    const afterState = await buildStatePayload();

    // Detect if today crossed into a NEW higher gemstone achievement tier.
    let unlockedAchievement = null;
    if (
      result.ok &&
      afterState.username &&
      afterState.settings.showToasts &&
      afterState.analysis &&
      afterState.analysis.today
    ) {
      const today = afterState.analysis.today;
      if (today.tier.id !== 'none') {
        const sameDayUpgrade =
          prevTodayKey === today.dateKey && today.tier.rank > prevTodayTierRank;
        const freshDayUnlock =
          reason === 'submission' && today.tier.rank > 0;
        const alreadyNotified = await storageManager.hasAchievementBeenNotified(
          afterState.username,
          today.dateKey,
          today.tier.id
        );

        if (!alreadyNotified && (sameDayUpgrade || freshDayUnlock || prevTodayKey !== today.dateKey)) {
          // Avoid blasting historical toast on very first install if user already solved earlier today;
          // still notify on live submission or real tier upgrade!
          if (sameDayUpgrade || reason === 'submission') {
            await storageManager.markAchievementNotified(
              afterState.username,
              today.dateKey,
              today.tier.id
            );
            unlockedAchievement = {
              dateKey: today.dateKey,
              tierId: today.tier.id,
              acceptedCount: today.acceptedCount,
            };
          } else {
            // Seed notification record on initial baseline sync so we don't repeat old achievements.
            await storageManager.markAchievementNotified(
              afterState.username,
              today.dateKey,
              today.tier.id
            );
          }
        }
      }
    }

    // Detect newly unlocked Creature Evolution (deduplicated so it never replays!).
    let unlockedEvolution = null;
    if (
      result.ok &&
      afterState.username &&
      afterState.settings.evolutionNotifications &&
      afterState.evolution &&
      afterState.evolution.highestUnlocked
    ) {
      const highest = afterState.evolution.highestUnlocked;
      const alreadySeen = await storageManager.hasEvolutionBeenNotified(
        afterState.username,
        highest.id
      );
      if (!alreadySeen) {
        if (prevEvolutionLevel > 0 && afterState.evolution.evolutionLevel > prevEvolutionLevel) {
          await storageManager.markEvolutionNotified(afterState.username, highest.id);
          unlockedEvolution = {
            creatureId: highest.id,
            previousCreatureId: prevCreatureId,
            lifetimeUniqueSolved: afterState.evolution.lifetimeUniqueSolved,
            nextCreatureName: afterState.evolution.next ? afterState.evolution.next.name : null,
            remaining: afterState.evolution.remaining,
          };
        } else if (prevEvolutionLevel === 0) {
          // Baseline seed on first sync so we don't ambush returning players with an old evolution.
          await storageManager.markEvolutionNotified(afterState.username, highest.id);
        }
      }
    }

    await broadcastStateUpdate(afterState, { unlockedAchievement, unlockedEvolution });

    return {
      ok: result.ok,
      status: result.status,
      message: result.message,
      state: afterState,
      unlockedAchievement,
      unlockedEvolution,
    };
  })();

  try {
    return await activeSyncPromise;
  } catch (err) {
    const fallbackState = await buildStatePayload();
    return {
      ok: false,
      status: constants.SYNC_STATUS.FAILED,
      message: err && err.message ? err.message : 'Unexpected sync error.',
      state: fallbackState,
      unlockedAchievement: null,
    };
  } finally {
    activeSyncPromise = null;
    activeSyncController = null;
  }
}

/**
 * Determine if cached data is stale enough to auto-refresh.
 */
function isCacheStale(state) {
  if (!state.username || !state.syncMeta || !state.syncMeta.lastSyncedAt) {
    return true;
  }
  const ageMs = Date.now() - Date.parse(state.syncMeta.lastSyncedAt);
  return !Number.isFinite(ageMs) || ageMs > API.CACHE_TTL_MS;
}

chrome.runtime.onInstalled.addListener(() => {
  storageManager.ensureSchema().catch(() => {});
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  (async () => {
    switch (message.type) {
      case MESSAGES.GET_STATE: {
        const state = await buildStatePayload();
        // Optional silent refresh when caller requests it and cache is stale.
        if (message.refreshIfStale && isCacheStale(state) && !activeSyncPromise) {
          runSync({ mode: 'incremental', reason: 'auto' }).catch(() => {});
        }
        sendResponse({ ok: true, state });
        break;
      }

      case MESSAGES.SYNC_NOW: {
        const result = await runSync({ mode: 'incremental', reason: 'manual' });
        sendResponse(result);
        break;
      }

      case MESSAGES.FULL_SYNC: {
        const result = await runSync({ mode: 'full', restart: true, reason: 'manual_full' });
        sendResponse(result);
        break;
      }

      case MESSAGES.RESUME_SYNC: {
        const result = await runSync({ mode: 'resume', reason: 'resume' });
        sendResponse(result);
        break;
      }

      case MESSAGES.STOP_SYNC: {
        if (activeSyncController) {
          activeSyncController.abort();
        }
        sendResponse({ ok: true, stopping: Boolean(activeSyncController) });
        break;
      }

      case MESSAGES.SUBMISSION_DETECTED: {
        const now = Date.now();
        if (now - lastSubmissionTriggerMs < API.SUBMIT_COOLDOWN_MS) {
          sendResponse({ ok: true, throttled: true });
          break;
        }
        lastSubmissionTriggerMs = now;
        // Brief pause so LeetCode finishes indexing the newly accepted submission.
        await new Promise((r) => setTimeout(r, 1500));
        const result = await runSync({ mode: 'incremental', reason: 'submission' });
        sendResponse(result);
        break;
      }

      case MESSAGES.UPDATE_SETTINGS: {
        await storageManager.saveSettings(message.patch || {});
        const state = await buildStatePayload();
        await broadcastStateUpdate(state);
        sendResponse({ ok: true, state });
        break;
      }

      case MESSAGES.MARK_NOTIFIED: {
        if (message.username && message.dateKey && message.tierId) {
          await storageManager.markAchievementNotified(
            message.username,
            message.dateKey,
            message.tierId
          );
        }
        sendResponse({ ok: true });
        break;
      }

      case MESSAGES.GET_PROFILE_CALENDAR: {
        if (!message.username) {
          sendResponse({ ok: false, calendar: null });
          break;
        }
        const cal = await submissionService.fetchUserCalendar(
          message.username,
          message.year || null
        );
        sendResponse({ ok: Boolean(cal), calendar: cal });
        break;
      }

      case MESSAGES.SELECT_CREATURE: {
        const username = await storageManager.getActiveUsername();
        if (!username || !message.creatureId) {
          sendResponse({ ok: false, error: 'No active user or creature specified.' });
          break;
        }
        const before = await buildStatePayload();
        const unlocked = creatures.isCreatureUnlocked(
          message.creatureId,
          before.evolution ? before.evolution.lifetimeUniqueSolved : 0
        );
        if (!unlocked) {
          sendResponse({ ok: false, error: 'This creature is still locked.' });
          break;
        }
        const userData = await storageManager.getUserData(username);
        userData.selectedCreatureId = message.creatureId;
        await storageManager.saveUserData(userData);
        const state = await buildStatePayload();
        await broadcastStateUpdate(state);
        sendResponse({ ok: true, state });
        break;
      }

      case MESSAGES.RESET_CREATURE_POSITION: {
        try {
          const tabs = await chrome.tabs.query({ url: 'https://leetcode.com/*' });
          for (const tab of tabs) {
            if (tab.id !== undefined) {
              chrome.tabs.sendMessage(tab.id, { type: MESSAGES.RESET_CREATURE_POSITION }, () => {
                void chrome.runtime.lastError;
              });
            }
          }
        } catch (_) {
          // ignore
        }
        sendResponse({ ok: true });
        break;
      }

      case MESSAGES.RESET_CACHE: {
        const username = await storageManager.getActiveUsername();
        if (username) {
          await storageManager.clearUserData(username);
        }
        const state = await buildStatePayload();
        await broadcastStateUpdate(state);
        sendResponse({ ok: true, state });
        break;
      }

      default:
        sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
        break;
    }
  })().catch((err) => {
    sendResponse({
      ok: false,
      error: err && err.message ? err.message : 'Service worker error.',
    });
  });

  // Keep message channel open for async sendResponse.
  return true;
});
