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
      id: 'kryptonite',
      name: 'KRYPTONITE',
      label: 'Kryptonite',
      colorName: 'Electric Lilac',
      min: 20,
      max: Infinity,
      primary: '#C8A2FF',
      accent: '#E2CCFF',
      surface: 'rgba(200, 162, 255, 0.24)',
      glow: 'rgba(200, 162, 255, 0.48)',
      text: '#EDE9FE',
      rank: 5,
    }),
    Object.freeze({
      id: 'ruby',
      name: 'RUBY',
      label: 'Ruby',
      colorName: 'Deep Ruby Red',
      min: 10,
      max: 19,
      primary: '#E0115F',
      accent: '#FF4D8D',
      surface: 'rgba(224, 17, 95, 0.26)',
      glow: 'rgba(224, 17, 95, 0.42)',
      text: '#FDA4AF',
      rank: 4,
    }),
    Object.freeze({
      id: 'diamond',
      name: 'DIAMOND',
      label: 'Diamond',
      colorName: 'Ice Blue',
      min: 6,
      max: 9,
      primary: '#B9F2FF',
      accent: '#E0F9FF',
      surface: 'rgba(185, 242, 255, 0.20)',
      glow: 'rgba(185, 242, 255, 0.38)',
      text: '#CFFAFE',
      rank: 3,
    }),
    Object.freeze({
      id: 'gold',
      name: 'GOLD',
      label: 'Gold',
      colorName: 'Royal Gold',
      min: 3,
      max: 5,
      primary: '#FFD700',
      accent: '#FFE666',
      surface: 'rgba(255, 215, 0, 0.20)',
      glow: 'rgba(255, 215, 0, 0.36)',
      text: '#FEF08A',
      rank: 2,
    }),
    Object.freeze({
      id: 'silver',
      name: 'SILVER',
      label: 'Silver',
      colorName: 'Metallic Silver',
      min: 1,
      max: 2,
      primary: '#C0C0C0',
      accent: '#E5E5E5',
      surface: 'rgba(192, 192, 192, 0.20)',
      glow: 'rgba(192, 192, 192, 0.34)',
      text: '#E5E7EB',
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
    SPIDER_NEST: 'gemstreak_spider_nest',
    BATTLE_STATE: 'gemstreak_battle_state',
    ECOSYSTEM_STATE: 'gemstreak_ecosystem_state',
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
