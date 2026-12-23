/**
 * GemStreak — Core constants and gemstone achievement definitions.
 * Works in MV3 service worker (importScripts), content scripts, popup, and Node.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.constants = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TIERS = Object.freeze([
    Object.freeze({
      id: 'obsidian',
      name: 'OBSIDIAN',
      label: 'Obsidian',
      min: 20,
      max: Infinity,
      primary: '#51216F',
      accent: '#A855F7',
      surface: 'rgba(81, 33, 111, 0.34)',
      glow: 'rgba(168, 85, 247, 0.44)',
      text: '#D8B4FE',
      rank: 5,
    }),
    Object.freeze({
      id: 'kryptonite',
      name: 'KRYPTONITE',
      label: 'Kryptonite',
      min: 10,
      max: 19,
      primary: '#14532D',
      accent: '#22A447',
      surface: 'rgba(20, 83, 45, 0.28)',
      glow: 'rgba(34, 164, 71, 0.38)',
      text: '#7EE29A',
      rank: 4,
    }),
    Object.freeze({
      id: 'ruby',
      name: 'RUBY',
      label: 'Ruby',
      min: 6,
      max: 9,
      primary: '#780D2D',
      accent: '#B51645',
      surface: 'rgba(120, 13, 45, 0.28)',
      glow: 'rgba(181, 22, 69, 0.34)',
      text: '#F28BA8',
      rank: 3,
    }),
    Object.freeze({
      id: 'diamond',
      name: 'DIAMOND',
      label: 'Diamond',
      min: 3,
      max: 5,
      primary: '#075477',
      accent: '#168AAD',
      surface: 'rgba(7, 84, 119, 0.30)',
      glow: 'rgba(22, 138, 173, 0.34)',
      text: '#7DD3EC',
      rank: 2,
    }),
    Object.freeze({
      id: 'gold',
      name: 'GOLD',
      label: 'Gold',
      min: 1,
      max: 2,
      primary: '#806000',
      accent: '#D4AF37',
      surface: 'rgba(128, 96, 0, 0.26)',
      glow: 'rgba(212, 175, 55, 0.30)',
      text: '#F0D77B',
      rank: 1,
    }),
  ]);

  const NONE_TIER = Object.freeze({
    id: 'none',
    name: 'NONE',
    label: 'None',
    min: 0,
    max: 0,
    primary: null,
    accent: null,
    surface: 'rgba(255, 255, 255, 0.04)',
    glow: 'rgba(255, 255, 255, 0.08)',
    text: '#9CA3AF',
    rank: 0,
  });

  const TIER_BY_ID = Object.freeze(
    TIERS.reduce(
      (acc, tier) => {
        acc[tier.id] = tier;
        return acc;
      },
      { none: NONE_TIER }
    )
  );

  // Ordered ascending for progress bars and legend display.
  const TIERS_ASCENDING = Object.freeze([...TIERS].reverse());

  const STORAGE_KEYS = Object.freeze({
    VERSION: 'gemstreak_schema_version',
    SETTINGS: 'gemstreak_settings',
    ACTIVE_USER: 'gemstreak_active_user',
    USERS_PREFIX: 'gemstreak_user_',
    NOTIFIED_ACHIEVEMENTS: 'gemstreak_notified_achievements',
    NOTIFIED_EVOLUTIONS: 'gemstreak_notified_evolutions',
    COMPANION_STATE: 'gemstreak_companion_state',
  });

  const SCHEMA_VERSION = 4; // v4: adds 12-level mythical creature evolution & behaviour settings (keeps v3 submissions/checkpoints)

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    timezoneMode: 'UTC', // 'UTC' matches LeetCode submissionCalendar; 'local' uses browser TZ.
    showToasts: true,
    showTooltip: true,
    showLegend: true,
    creatureVisible: true,
    creatureRoaming: true,
    creatureInteractive: true,
    animationIntensity: 'normal', // 'low' | 'normal' | 'high'
    particleIntensity: 'normal', // 'low' | 'normal' | 'high'
    reducedEffects: false,
    evolutionNotifications: true,
    // Audio settings (strictly default muted per browser autoplay & UX safety!)
    soundEnabled: false,
    soundMuted: true,
    masterVolume: 0.35,
    creatureSoundIntensity: 0.7,
    ambientSoundEnabled: false,
    specialSoundEnabled: true,
  });

  const SYNC_STATUS = Object.freeze({
    NOT_STARTED: 'not_started',
    SYNCING: 'syncing',
    COMPLETE: 'complete',
    PARTIAL: 'partial',
    FAILED: 'failed',
  });

  const API = Object.freeze({
    BASE_URL: 'https://leetcode.com',
    GRAPHQL_URL: 'https://leetcode.com/graphql',
    SUBMISSIONS_URL: 'https://leetcode.com/api/submissions/',
    PAGE_SIZE: 20,
    // Polite pacing between pages to minimize LeetCode HTTP 429 rate-limiting.
    REQUEST_DELAY_MS: 1100,
    // True exponential backoff base (1.8s -> 3.6s -> 7.2s -> 14.4s + jitter).
    BACKOFF_BASE_MS: 1800,
    BACKOFF_MAX_MS: 30000,
    MAX_RETRIES: 4,
    // Per-run page limits (checkpoint persists after every page so users can Resume anytime).
    INCREMENTAL_MAX_PAGES: 20,
    FULL_SYNC_BATCH_PAGES: 100,
    CACHE_TTL_MS: 10 * 60 * 1000,
    SUBMIT_COOLDOWN_MS: 12 * 1000,
  });

  const ACCEPTED_STATUS = 'Accepted';

  const MESSAGES = Object.freeze({
    GET_STATE: 'GEMSTREAK_GET_STATE',
    SYNC_NOW: 'GEMSTREAK_SYNC_NOW',
    FULL_SYNC: 'GEMSTREAK_FULL_SYNC',
    RESUME_SYNC: 'GEMSTREAK_RESUME_SYNC',
    STOP_SYNC: 'GEMSTREAK_STOP_SYNC',
    UPDATE_SETTINGS: 'GEMSTREAK_UPDATE_SETTINGS',
    MARK_NOTIFIED: 'GEMSTREAK_MARK_NOTIFIED',
    SUBMISSION_DETECTED: 'GEMSTREAK_SUBMISSION_DETECTED',
    STATE_UPDATED: 'GEMSTREAK_STATE_UPDATED',
    RESET_CACHE: 'GEMSTREAK_RESET_CACHE',
    GET_PROFILE_CALENDAR: 'GEMSTREAK_GET_PROFILE_CALENDAR',
    SELECT_CREATURE: 'GEMSTREAK_SELECT_CREATURE',
    RESET_CREATURE_POSITION: 'GEMSTREAK_RESET_CREATURE_POSITION',
  });

  return Object.freeze({
    TIERS,
    TIERS_ASCENDING,
    TIER_BY_ID,
    NONE_TIER,
    STORAGE_KEYS,
    SCHEMA_VERSION,
    DEFAULT_SETTINGS,
    SYNC_STATUS,
    API,
    ACCEPTED_STATUS,
    MESSAGES,
  });
});
