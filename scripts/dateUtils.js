/**
 * GemStreak — Timezone-safe date utilities for LeetCode calendar mapping.
 *
 * LeetCode's submissionCalendar maps UTC midnight Unix timestamps (seconds)
 * to daily submission totals. Defaulting to 'UTC' guarantees exact alignment
 * with LeetCode's calendar grid; users may optionally switch to 'local' or an
 * explicit IANA timezone.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.dateUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const MONTH_NAMES = Object.freeze([
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ]);
  const MONTH_INDEX = Object.freeze({
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
  });

  // Cache Intl.DateTimeFormat instances for performance on large submission histories.
  const formatterCache = new Map();

  function getDateFormatter(timeZone) {
    const tz = resolveTimeZone(timeZone);
    if (!formatterCache.has(tz)) {
      formatterCache.set(
        tz,
        new Intl.DateTimeFormat('en-CA', {
          timeZone: tz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        })
      );
    }
    return formatterCache.get(tz);
  }

  /**
   * Resolve a timezone mode ('UTC', 'local', or IANA string) to a valid IANA name.
   */
  function resolveTimeZone(timeZoneMode) {
    if (!timeZoneMode || timeZoneMode === 'UTC' || timeZoneMode === 'utc') {
      return 'UTC';
    }
    if (timeZoneMode === 'local') {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch (_) {
        return 'UTC';
      }
    }
    // Validate custom IANA timezone string gracefully.
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: timeZoneMode });
      return timeZoneMode;
    } catch (_) {
      return 'UTC';
    }
  }

  /**
   * Normalize a Unix timestamp (seconds or milliseconds, string or number) to ms.
   * Returns null if invalid.
   */
  function normalizeTimestampMs(rawTimestamp) {
    if (rawTimestamp === null || rawTimestamp === undefined || rawTimestamp === '') {
      return null;
    }
    const num = Number(rawTimestamp);
    if (!Number.isFinite(num) || num <= 0) {
      return null;
    }
    // Unix seconds for dates between 1970 and 2286 are < 1e10; ms are >= 1e12.
    return num < 1e11 ? Math.round(num * 1000) : Math.round(num);
  }

  /**
   * Convert a timestamp (Unix seconds, ms, or Date) into a 'YYYY-MM-DD' date key
   * in the given timezone.
   */
  function toDateKey(input, timeZoneMode = 'UTC') {
    let ms;
    if (input instanceof Date) {
      ms = input.getTime();
    } else if (typeof input === 'string' && DATE_KEY_RE.test(input.trim())) {
      return input.trim();
    } else {
      ms = normalizeTimestampMs(input);
    }
    if (ms === null || !Number.isFinite(ms)) {
      return null;
    }

    const tz = resolveTimeZone(timeZoneMode);
    if (tz === 'UTC') {
      const d = new Date(ms);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    const parts = getDateFormatter(tz).formatToParts(new Date(ms));
    const map = {};
    for (const part of parts) {
      if (part.type === 'year' || part.type === 'month' || part.type === 'day') {
        map[part.type] = part.value;
      }
    }
    if (!map.year || !map.month || !map.day) {
      return null;
    }
    return `${map.year.padStart(4, '0')}-${map.month.padStart(2, '0')}-${map.day.padStart(2, '0')}`;
  }

  /**
   * Get today's date key in the selected timezone.
   */
  function getTodayKey(timeZoneMode = 'UTC', nowMs = Date.now()) {
    return toDateKey(nowMs, timeZoneMode);
  }

  /**
   * Return true if the string is a valid YYYY-MM-DD calendar date.
   */
  function isValidDateKey(dateKey) {
    if (typeof dateKey !== 'string') return false;
    const match = DATE_KEY_RE.exec(dateKey);
    if (!match) return false;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }

  /**
   * Convert a valid YYYY-MM-DD date key to UTC midnight milliseconds.
   */
  function dateKeyToUtcMs(dateKey) {
    if (!isValidDateKey(dateKey)) return null;
    const [y, m, d] = dateKey.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }

  /**
   * Add (or subtract) calendar days to a YYYY-MM-DD date key using pure UTC
   * arithmetic so DST transitions never skip or duplicate a calendar day.
   */
  function addDays(dateKey, deltaDays) {
    const ms = dateKeyToUtcMs(dateKey);
    if (ms === null) return null;
    const next = new Date(ms + Math.round(deltaDays) * 86400000);
    const y = next.getUTCFullYear();
    const m = String(next.getUTCMonth() + 1).padStart(2, '0');
    const d = String(next.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /**
   * Signed difference in whole calendar days: b - a.
   */
  function diffDays(dateKeyA, dateKeyB) {
    const msA = dateKeyToUtcMs(dateKeyA);
    const msB = dateKeyToUtcMs(dateKeyB);
    if (msA === null || msB === null) return null;
    return Math.round((msB - msA) / 86400000);
  }

  /**
   * Day of week (0 = Sun ... 6 = Sat) for a YYYY-MM-DD date key.
   */
  function getDayOfWeek(dateKey) {
    const ms = dateKeyToUtcMs(dateKey);
    if (ms === null) return null;
    return new Date(ms).getUTCDay();
  }

  /**
   * Number of days in a given month (month is 0-indexed: 0 = Jan, 11 = Dec).
   */
  function getDaysInMonth(year, monthIndex) {
    return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  }

  /**
   * Return true if the given Gregorian year is a leap year.
   */
  function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  /**
   * Format a YYYY-MM-DD key into a friendly label, e.g., "Dec 23, 2026".
   */
  function formatDisplayDate(dateKey) {
    if (!isValidDateKey(dateKey)) return '';
    const [y, m, d] = dateKey.split('-').map(Number);
    return `${MONTH_NAMES[m - 1]} ${d}, ${y}`;
  }

  /**
   * Try to parse human-readable date strings from SVG tooltips / aria-labels
   * (e.g., "2026-12-23", "Dec 23, 2026", "5 submissions on Dec 23, 2026",
   * "December 23, 2026", "23 Dec 2026").
   */
  function parseDateFromText(text) {
    if (!text || typeof text !== 'string') return null;

    // 1. ISO date anywhere in string.
    const isoMatch = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
    if (isoMatch) {
      const candidate = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
      if (isValidDateKey(candidate)) return candidate;
    }

    // 2. "Dec 23, 2026" or "December 23 2026"
    const mdyMatch = /\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(text);
    if (mdyMatch) {
      const monthIdx = MONTH_INDEX[mdyMatch[1].toLowerCase()];
      if (monthIdx !== undefined) {
        const candidate = `${mdyMatch[3]}-${String(monthIdx + 1).padStart(2, '0')}-${mdyMatch[2].padStart(2, '0')}`;
        if (isValidDateKey(candidate)) return candidate;
      }
    }

    // 3. "23 Dec 2026"
    const dmyMatch = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/.exec(text);
    if (dmyMatch) {
      const monthIdx = MONTH_INDEX[dmyMatch[2].toLowerCase()];
      if (monthIdx !== undefined) {
        const candidate = `${dmyMatch[3]}-${String(monthIdx + 1).padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
        if (isValidDateKey(candidate)) return candidate;
      }
    }

    return null;
  }

  /**
   * Generate an ordered array of YYYY-MM-DD keys from startKey to endKey inclusive.
   */
  function listDateKeys(startKey, endKey) {
    const startMs = dateKeyToUtcMs(startKey);
    const endMs = dateKeyToUtcMs(endKey);
    if (startMs === null || endMs === null || startMs > endMs) return [];
    const total = Math.round((endMs - startMs) / 86400000) + 1;
    const out = new Array(total);
    for (let i = 0; i < total; i++) {
      const d = new Date(startMs + i * 86400000);
      out[i] = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    }
    return out;
  }

  /**
   * Return the YYYY-MM-DD keys for all days in a given year.
   */
  function listYearDateKeys(year) {
    return listDateKeys(`${year}-01-01`, `${year}-12-31`);
  }

  /**
   * Compute current and longest consecutive-day streaks from a sorted or unsorted
   * iterable of active YYYY-MM-DD date keys.
   * Current streak counts if the user solved today, or yesterday (grace window).
   */
  function computeStreaks(activeDateKeys, todayKey) {
    const uniqueSorted = Array.from(new Set(activeDateKeys)).filter(isValidDateKey).sort();
    if (uniqueSorted.length === 0) {
      return { currentStreak: 0, longestStreak: 0 };
    }

    let longestStreak = 1;
    let running = 1;
    for (let i = 1; i < uniqueSorted.length; i++) {
      if (diffDays(uniqueSorted[i - 1], uniqueSorted[i]) === 1) {
        running += 1;
        if (running > longestStreak) longestStreak = running;
      } else {
        running = 1;
      }
    }

    const activeSet = new Set(uniqueSorted);
    const refToday = isValidDateKey(todayKey) ? todayKey : getTodayKey('UTC');
    let cursor = activeSet.has(refToday) ? refToday : addDays(refToday, -1);
    let currentStreak = 0;
    while (cursor && activeSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }

    return { currentStreak, longestStreak };
  }

  /**
   * Convert LeetCode's submissionCalendar JSON string (or object) into a
   * Map<dateKey, totalSubmissionCount>. Always uses UTC because LeetCode keys
   * are UTC midnight Unix timestamps.
   */
  function parseSubmissionCalendar(rawCalendar, timeZoneMode = 'UTC') {
    const result = {};
    if (!rawCalendar) return result;
    let obj = rawCalendar;
    if (typeof rawCalendar === 'string') {
      try {
        obj = JSON.parse(rawCalendar);
      } catch (_) {
        return result;
      }
    }
    if (!obj || typeof obj !== 'object') return result;

    for (const [tsKey, rawCount] of Object.entries(obj)) {
      const count = Number(rawCount);
      if (!Number.isFinite(count) || count <= 0) continue;
      // LeetCode keys are UTC midnight; keep UTC unless caller explicitly passes another TZ.
      const dateKey = toDateKey(tsKey, timeZoneMode === 'UTC' ? 'UTC' : timeZoneMode);
      if (dateKey) {
        result[dateKey] = (result[dateKey] || 0) + count;
      }
    }
    return result;
  }

  /**
   * Short timezone display label for UI badges.
   */
  function getTimeZoneLabel(timeZoneMode = 'UTC') {
    const tz = resolveTimeZone(timeZoneMode);
    return tz === 'UTC' ? 'UTC (LeetCode)' : tz;
  }

  return Object.freeze({
    MONTH_NAMES,
    resolveTimeZone,
    normalizeTimestampMs,
    toDateKey,
    getTodayKey,
    isValidDateKey,
    dateKeyToUtcMs,
    addDays,
    diffDays,
    getDayOfWeek,
    getDaysInMonth,
    isLeapYear,
    formatDisplayDate,
    parseDateFromText,
    listDateKeys,
    listYearDateKeys,
    computeStreaks,
    parseSubmissionCalendar,
    getTimeZoneLabel,
  });
});
