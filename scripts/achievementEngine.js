/**
 * GemStreak — Achievement Engine.
 *
 * Pure, deterministic logic that:
 * 1. Filters strictly for Accepted submissions (excluding WA/TLE/RE/CE/MLE/Pending/Failed).
 * 2. Deduplicates identical submission records strictly by submission ID (never by problem slug).
 * 3. Counts every individual Accepted submission per calendar day — including repeated
 *    Accepted submissions for the same problem.
 * 4. Maps daily total Accepted submission counts to the exact 5 gemstone tiers.
 * 5. Computes historical tier counts, total Accepted submissions, and streaks.
 */
(function (root, factory) {
  let constants;
  let dateUtils;
  if (typeof module !== 'undefined' && module.exports) {
    constants = require('./constants.js');
    dateUtils = require('./dateUtils.js');
  } else {
    constants = root.GemStreak.constants;
    dateUtils = root.GemStreak.dateUtils;
  }
  const api = factory(constants, dateUtils);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.achievementEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (constants, dateUtils) {
  'use strict';

  const { TIERS, TIER_BY_ID, NONE_TIER, ACCEPTED_STATUS } = constants;

  /**
   * Determine the exact gemstone tier for a daily total Accepted submission count.
   * Returns a tier descriptor from constants (none, gold, diamond, ruby, kryptonite, obsidian).
   */
  function getTierForCount(acceptedCount) {
    const count = Number.isFinite(acceptedCount) ? Math.floor(acceptedCount) : 0;
    if (count < 1) {
      return NONE_TIER;
    }
    for (const tier of TIERS) {
      if (count >= tier.min) {
        return tier;
      }
    }
    return NONE_TIER;
  }

  /**
   * Get the next tier above a given daily total Accepted submission count, plus
   * how many more Accepted submissions are needed to reach it.
   */
  function getNextTierProgress(acceptedCount) {
    const count = Math.max(0, Number.isFinite(acceptedCount) ? Math.floor(acceptedCount) : 0);
    const current = getTierForCount(count);

    if (current.id === 'obsidian') {
      return {
        current,
        next: null,
        remaining: 0,
        progressPct: 100,
        message: 'Ultimate gemstone tier unlocked.',
      };
    }

    const orderedAsc = constants.TIERS_ASCENDING; // gold, diamond, ruby, kryptonite, obsidian
    const next =
      current.id === 'none'
        ? orderedAsc[0]
        : orderedAsc.find((t) => t.rank === current.rank + 1) || null;

    if (!next) {
      return {
        current,
        next: null,
        remaining: 0,
        progressPct: 100,
        message: 'Ultimate gemstone tier unlocked.',
      };
    }

    const floor = current.id === 'none' ? 0 : current.min;
    const span = Math.max(1, next.min - floor);
    const remaining = Math.max(0, next.min - count);
    const progressPct = Math.min(100, Math.max(0, Math.round(((count - floor) / span) * 100)));
    const noun = remaining === 1 ? 'Accepted submission' : 'Accepted submissions';

    return {
      current,
      next,
      remaining,
      progressPct,
      message: `${remaining} more ${noun} to unlock ${next.name}.`,
    };
  }

  /**
   * Return true only if a submission record represents a verified Accepted verdict
   * (excluding Pending, Wrong Answer, TLE, Runtime Error, MLE, Compilation Error, etc.).
   */
  function isAcceptedSubmission(sub) {
    if (!sub || typeof sub !== 'object') return false;

    // Exclude pending submissions explicitly if the API supplies is_pending / isPending.
    if (sub.is_pending === true || sub.isPending === true) return false;
    if (typeof sub.is_pending === 'string' && sub.is_pending.toLowerCase() === 'pending') return false;
    if (typeof sub.isPending === 'string' && sub.isPending.toLowerCase() === 'pending') return false;

    const status = sub.statusDisplay ?? sub.status_display ?? sub.status ?? '';
    if (typeof status !== 'string') return false;
    return status.trim().toLowerCase() === ACCEPTED_STATUS.toLowerCase();
  }

  /**
   * Extract a stable canonical problem identifier (preferring LeetCode title_slug / titleSlug).
   * Returns null if no reliable identifier is available.
   */
  function extractProblemSlug(sub) {
    if (!sub || typeof sub !== 'object') return null;
    const raw = sub.titleSlug || sub.title_slug || sub.questionSlug || sub.slug || '';
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim().toLowerCase();
    }
    // Fallback only if titleSlug is genuinely absent (normalized title).
    const title = sub.title || '';
    if (typeof title === 'string' && title.trim()) {
      return title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    }
    return null;
  }

  /**
   * Extract normalized Unix timestamp in milliseconds from a submission record.
   */
  function extractTimestampMs(sub) {
    if (!sub || typeof sub !== 'object') return null;
    return dateUtils.normalizeTimestampMs(sub.timestamp);
  }

  /**
   * Normalize a raw LeetCode submission record (from /api/submissions/ or
   * recentAcSubmissionList) into a compact, privacy-safe stored record.
   * Never stores source code, cookies, or personal tokens.
   */
  function normalizeSubmission(sub) {
    if (!isAcceptedSubmission(sub)) return null;
    const slug = extractProblemSlug(sub);
    const timestampMs = extractTimestampMs(sub);
    if (!slug || timestampMs === null) return null;

    const id = sub.id !== undefined && sub.id !== null ? String(sub.id) : `${slug}_${timestampMs}`;
    return {
      id,
      slug,
      title: typeof sub.title === 'string' && sub.title.trim() ? sub.title.trim() : slug,
      timestamp: Math.floor(timestampMs / 1000), // Unix seconds
      statusDisplay: ACCEPTED_STATUS,
    };
  }

  /**
   * Deduplicate accepted submission records by stable ID (falling back to slug+timestamp),
   * sorted newest-first.
   */
  function mergeSubmissions(existingList = [], incomingList = []) {
    const byId = new Map();
    const put = (raw) => {
      const normalized = normalizeSubmission(raw);
      if (!normalized) return;
      if (!byId.has(normalized.id)) {
        byId.set(normalized.id, normalized);
      }
    };
    for (const item of existingList || []) put(item);
    for (const item of incomingList || []) put(item);

    return Array.from(byId.values()).sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Aggregate individual Accepted submissions by calendar day (deduplicated strictly
   * by submission ID, NEVER by problem slug or title) and compute complete
   * achievement statistics for the specified timezone mode.
   *
   * Returns:
   * {
   *   timeZone,
   *   todayKey,
   *   today: { dateKey, acceptedCount, acceptedSubmissions, tier, progress, problems },
   *   daily: { [dateKey]: { dateKey, acceptedCount, acceptedSubmissions, tierId, slugs } },
   *   totals: {
   *     goldDays, diamondDays, rubyDays, kryptoniteDays, obsidianDays,
   *     totalGemDays, totalAcceptedSubmissions, activeDays,
   *     currentStreak, longestStreak
   *   },
   *   highestDay: { dateKey, acceptedCount, tierId } | null
   * }
   */
  function analyzeSubmissions(submissions, options = {}) {
    const timeZoneMode = options.timeZoneMode || 'UTC';
    const timeZone = dateUtils.resolveTimeZone(timeZoneMode);
    const todayKey =
      options.todayKey && dateUtils.isValidDateKey(options.todayKey)
        ? options.todayKey
        : dateUtils.getTodayKey(timeZone, options.nowMs);

    const dayBuckets = new Map(); // dateKey -> { acceptedCount: number, slugs: Set, titleBySlug: Map }
    let totalAcceptedSubmissions = 0;

    // Track seen submission IDs so duplicate records from pagination/sync never double-count.
    // Problem slugs are intentionally NOT deduplicated for counting.
    const seenIds = new Set();

    for (const raw of submissions || []) {
      const sub = normalizeSubmission(raw);
      if (!sub) continue;
      if (seenIds.has(sub.id)) continue;
      seenIds.add(sub.id);

      const dateKey = dateUtils.toDateKey(sub.timestamp, timeZone);
      if (!dateKey) continue;

      totalAcceptedSubmissions += 1;

      if (!dayBuckets.has(dateKey)) {
        dayBuckets.set(dateKey, {
          acceptedCount: 0,
          slugs: new Set(),
          titleBySlug: new Map(),
        });
      }
      const bucket = dayBuckets.get(dateKey);
      bucket.acceptedCount += 1;
      bucket.slugs.add(sub.slug);
      if (!bucket.titleBySlug.has(sub.slug)) {
        bucket.titleBySlug.set(sub.slug, sub.title);
      }
    }

    const daily = {};
    const tierCounts = {
      gold: 0,
      diamond: 0,
      ruby: 0,
      kryptonite: 0,
      obsidian: 0,
    };
    let highestDay = null;

    const sortedDateKeys = Array.from(dayBuckets.keys()).sort();
    for (const dateKey of sortedDateKeys) {
      const bucket = dayBuckets.get(dateKey);
      const acceptedCount = bucket.acceptedCount;
      const tier = getTierForCount(acceptedCount);

      if (tier.id !== 'none') {
        tierCounts[tier.id] += 1;
      }

      if (
        !highestDay ||
        acceptedCount > highestDay.acceptedCount ||
        (acceptedCount === highestDay.acceptedCount && dateKey > highestDay.dateKey)
      ) {
        highestDay = { dateKey, acceptedCount, tierId: tier.id };
      }

      daily[dateKey] = {
        dateKey,
        acceptedCount,
        acceptedSubmissions: acceptedCount,
        tierId: tier.id,
        slugs: Array.from(bucket.slugs),
      };
    }

    const streaks = dateUtils.computeStreaks(sortedDateKeys, todayKey);
    const todayBucket = dayBuckets.get(todayKey);
    const todayAcceptedCount = todayBucket ? todayBucket.acceptedCount : 0;
    const todayProblems = todayBucket
      ? Array.from(todayBucket.slugs).map((slug) => ({
          slug,
          title: todayBucket.titleBySlug.get(slug) || slug,
        }))
      : [];
    const todayProgress = getNextTierProgress(todayAcceptedCount);

    return {
      timeZone,
      todayKey,
      today: {
        dateKey: todayKey,
        acceptedCount: todayAcceptedCount,
        acceptedSubmissions: todayAcceptedCount,
        tier: todayProgress.current,
        progress: todayProgress,
        problems: todayProblems,
      },
      daily,
      totals: {
        goldDays: tierCounts.gold,
        diamondDays: tierCounts.diamond,
        rubyDays: tierCounts.ruby,
        kryptoniteDays: tierCounts.kryptonite,
        obsidianDays: tierCounts.obsidian,
        totalGemDays:
          tierCounts.gold +
          tierCounts.diamond +
          tierCounts.ruby +
          tierCounts.kryptonite +
          tierCounts.obsidian,
        totalAcceptedSubmissions,
        activeDays: sortedDateKeys.length,
        currentStreak: streaks.currentStreak,
        longestStreak: streaks.longestStreak,
      },
      highestDay,
    };
  }

  /**
   * Look up a tier descriptor safely by id.
   */
  function getTierById(tierId) {
    return TIER_BY_ID[tierId] || NONE_TIER;
  }

  return Object.freeze({
    getTierForCount,
    getNextTierProgress,
    getTierById,
    isAcceptedSubmission,
    extractProblemSlug,
    extractTimestampMs,
    normalizeSubmission,
    mergeSubmissions,
    analyzeSubmissions,
  });
});
