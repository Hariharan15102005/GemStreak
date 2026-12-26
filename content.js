/**
 * GemStreak — LeetCode Content Script.
 *
 * Responsibilities:
 * 1. Safely applies gemstone colors to the logged-in user's activity heatmap.
 * 2. Never applies the logged-in user's data onto another user's profile page.
 * 3. Re-applies cleanly across Next.js SPA navigations, tab switches, year dropdown
 *    changes, and DOM re-renders using a single guarded, debounced MutationObserver.
 * 4. Watches problem pages (/problems/<slug>/) for newly Accepted verdicts to trigger
 *    an incremental background sync without requiring a page reload.
 * 5. Displays subtle, deduplicated gemstone unlock toast notifications.
 */
(function () {
  'use strict';

  // Guard top-level window only so embedded iframes never spawn duplicate companions.
  if (typeof window !== 'undefined' && window !== window.top) {
    return;
  }

  const GS = globalThis.GemStreak;
  if (!GS || !GS.constants || !GS.heatmapManager || !GS.achievementEngine) {
    return;
  }

  const { constants, heatmapManager, storageManager, dateUtils, creatureStage } = GS;
  const { MESSAGES, TIER_BY_ID } = constants;

  const RESERVED_PROFILE_PATHS = new Set([
    'problems',
    'problemset',
    'contest',
    'discuss',
    'explore',
    'interview',
    'store',
    'subscribe',
    'accounts',
    'profile',
    'progress',
    'submissions',
    'list',
    'studyplan',
    'study-plan',
    'tag',
    'company',
    'circle',
    'articles',
    'premium',
  ]);

  let currentState = null;
  let lastUrl = location.href;
  let mutationObserver = null;
  let applyTimer = null;
  let submitCheckTimer = null;
  let lastObservedAcceptedKey = null;
  let yearCalendarCache = new Map(); // `${username}:${year}` -> submissionCalendar map
  let toastDismissTimer = null;

  /**
   * Parse the viewed username from a LeetCode profile URL.
   * Supports both `/u/<username>/` and legacy `/<username>/`.
   * Returns null if not on a profile page.
   */
  function getProfileUsernameFromPath(pathname = location.pathname) {
    const clean = String(pathname || '').replace(/\/+$/, '');
    const uMatch = /^\/u\/([^/]+)$/i.exec(clean);
    if (uMatch) {
      return decodeURIComponent(uMatch[1]);
    }
    const rootMatch = /^\/([^/]+)$/.exec(clean);
    if (rootMatch) {
      const seg = rootMatch[1].toLowerCase();
      if (!RESERVED_PROFILE_PATHS.has(seg) && !seg.includes('.')) {
        return decodeURIComponent(rootMatch[1]);
      }
    }
    return null;
  }

  /**
   * Check whether the current page is the signed-in user's own profile page.
   */
  function shouldCustomizeCurrentPage() {
    if (!currentState || !currentState.username) return false;
    const viewedUser = getProfileUsernameFromPath();
    if (!viewedUser) return false;
    return viewedUser.toLowerCase() === currentState.username.toLowerCase();
  }

  /**
   * Check whether current page is a problem solving page.
   */
  function getCurrentProblemSlug() {
    const match = /^\/problems\/([^/]+)/i.exec(location.pathname || '');
    return match ? match[1].toLowerCase() : null;
  }

  /**
   * Render a crisp inline SVG gemstone icon for achievement toasts.
   */
  function getGemSvg(tierId, accentColor, primaryColor) {
    if (tierId === 'kryptonite') {
      return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <polygon points="8,2 16,2 21.5,7.5 21.5,16.5 16,22 8,22 2.5,16.5 2.5,7.5" fill="${primaryColor}" stroke="${accentColor}" stroke-width="1.6"/>
        <polygon points="9.5,5.5 14.5,5.5 18.5,9.5 18.5,14.5 14.5,18.5 9.5,18.5 5.5,14.5 5.5,9.5" fill="${accentColor}" fill-opacity="0.3"/>
        <polyline points="8,2 12,12 16,2" fill="none" stroke="${accentColor}" stroke-opacity="0.7" stroke-width="0.95"/>
        <polyline points="8,22 12,12 16,22" fill="none" stroke="${accentColor}" stroke-opacity="0.55" stroke-width="0.95"/>
      </svg>`;
    }
    if (tierId === 'ruby') {
      return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <polygon points="12,1.5 20.5,6.5 20.5,17.5 12,22.5 3.5,17.5 3.5,6.5" fill="${primaryColor}" stroke="${accentColor}" stroke-width="1.6"/>
        <polygon points="12,5 17,8 17,16 12,19 7,16 7,8" fill="${accentColor}" fill-opacity="0.32"/>
        <polyline points="12,1.5 12,22.5" stroke="${accentColor}" stroke-opacity="0.55" stroke-width="1"/>
        <polyline points="3.5,6.5 20.5,17.5" stroke="${accentColor}" stroke-opacity="0.45" stroke-width="1"/>
      </svg>`;
    }
    if (tierId === 'diamond') {
      return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <polygon points="7,3 17,3 21.5,9.5 12,21.5 2.5,9.5" fill="${primaryColor}" stroke="${accentColor}" stroke-width="1.6"/>
        <polyline points="2.5,9.5 21.5,9.5" stroke="${accentColor}" stroke-width="1.1"/>
        <polyline points="7,3 12,9.5 17,3" fill="none" stroke="${accentColor}" stroke-opacity="0.8" stroke-width="1.1"/>
        <polyline points="7,9.5 12,21.5 17,9.5" fill="none" stroke="${accentColor}" stroke-opacity="0.5" stroke-width="1"/>
      </svg>`;
    }
    if (tierId === 'gold') {
      return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <polygon points="12,2 20,9.5 12,22 4,9.5" fill="${primaryColor}" stroke="${accentColor}" stroke-width="1.6"/>
        <polyline points="4,9.5 20,9.5" stroke="${accentColor}" stroke-width="1.1"/>
        <polyline points="12,2 8.5,9.5 12,22 15.5,9.5 12,2" fill="none" stroke="${accentColor}" stroke-opacity="0.7" stroke-width="1"/>
      </svg>`;
    }
    // Silver
    return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <polygon points="12,2.5 19.5,12 12,21.5 4.5,12" fill="${primaryColor}" stroke="${accentColor}" stroke-width="1.6"/>
      <polygon points="12,6.5 15.8,12 12,17.5 8.2,12" fill="${accentColor}" fill-opacity="0.3"/>
    </svg>`;
  }

  /**
   * Show a subtle, non-intrusive achievement toast notification.
   * Respects prefers-reduced-motion via CSS and gives Kryptonite the most distinctive reveal.
   */
  function showAchievementToast(unlock) {
    if (!unlock || !unlock.tierId) return;
    if (currentState && currentState.settings && !currentState.settings.showToasts) return;

    const tier = TIER_BY_ID[unlock.tierId];
    if (!tier || tier.id === 'none') return;

    const existing = document.getElementById('gemstreak-toast');
    if (existing) existing.remove();
    if (toastDismissTimer) {
      clearTimeout(toastDismissTimer);
      toastDismissTimer = null;
    }

    const toast = document.createElement('div');
    toast.id = 'gemstreak-toast';
    toast.className = `gemstreak-toast gemstreak-toast--${tier.id}`;
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.style.setProperty('--gs-accent', tier.accent);
    toast.style.setProperty('--gs-primary', tier.primary);
    toast.style.setProperty('--gs-glow', tier.glow);
    toast.style.setProperty('--gs-text', tier.text);

    const dateLabel = unlock.dateKey ? dateUtils.formatDisplayDate(unlock.dateKey) : 'Today';
    const count = unlock.acceptedCount || 0;
    const noun = count === 1 ? 'Accepted submission' : 'Accepted submissions';
    const subtitle =
      tier.id === 'kryptonite'
        ? `${count} ${noun} · Ultimate tier unlocked`
        : `${count} ${noun} · ${dateLabel}`;

    toast.innerHTML =
      `<div class="gemstreak-toast-icon">${getGemSvg(tier.id, tier.accent, tier.primary)}</div>` +
      `<div class="gemstreak-toast-body">` +
      `  <div class="gemstreak-toast-eyebrow">GEMSTREAK ACHIEVEMENT</div>` +
      `  <div class="gemstreak-toast-title">${tier.name} UNLOCKED</div>` +
      `  <div class="gemstreak-toast-sub">${subtitle}</div>` +
      `</div>` +
      `<button type="button" class="gemstreak-toast-close" aria-label="Dismiss notification">&times;</button>`;

    const dismiss = () => {
      toast.classList.remove('is-visible');
      setTimeout(() => {
        if (toast.parentElement) toast.remove();
      }, 280);
    };

    toast.querySelector('.gemstreak-toast-close').addEventListener('click', dismiss);
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('is-visible');
    });

    const durationMs = tier.id === 'kryptonite' ? 7600 : tier.id === 'ruby' ? 5600 : 4800;
    toastDismissTimer = setTimeout(dismiss, durationMs);
  }

  /**
   * Fetch & cache a specific year's submissionCalendar for alignment verification.
   */
  function requestYearCalendar(username, year) {
    const key = `${username.toLowerCase()}:${year}`;
    if (yearCalendarCache.has(key)) return;
    yearCalendarCache.set(key, null); // in-flight marker

    chrome.runtime.sendMessage(
      { type: MESSAGES.GET_PROFILE_CALENDAR, username, year },
      (response) => {
        if (chrome.runtime.lastError) return;
        if (response && response.ok && response.calendar && response.calendar.submissionCalendar) {
          yearCalendarCache.set(key, response.calendar.submissionCalendar);
          scheduleApply(60);
        }
      }
    );
  }

  /**
   * Run heatmap customization safely and idempotently.
   */
  function applyNow() {
    if (!currentState) return;
    const settings = currentState.settings || {};

    // Global living companion runs on ALL LeetCode pages (not gated to profile or heatmap setting).
    if (creatureStage && currentState.evolution) {
      creatureStage.syncStage(currentState.evolution, settings, location.pathname);
    }

    // Heatmap customization stays strictly on the signed-in user's own profile page.
    if (!settings.enabled || !shouldCustomizeCurrentPage()) {
      heatmapManager.restoreAll(document);
      return;
    }

    const found = heatmapManager.findHeatmapSvg(document);
    if (!found) return;

    const headingInfo = heatmapManager.parseHeatmapHeading(found.headingText);
    let calendarForAlignment = currentState.submissionCalendar || {};

    if (headingInfo.mode === 'year' && headingInfo.year) {
      const key = `${currentState.username.toLowerCase()}:${headingInfo.year}`;
      if (yearCalendarCache.has(key)) {
        const cached = yearCalendarCache.get(key);
        if (cached) calendarForAlignment = cached;
      } else {
        requestYearCalendar(currentState.username, headingInfo.year);
      }
    }

    const analysis = currentState.analysis || { daily: {}, timeZone: settings.timezoneMode || 'UTC' };

    heatmapManager.applyHeatmap({
      doc: document,
      enabled: settings.enabled,
      daily: analysis.daily || {},
      submissionCalendar: calendarForAlignment,
      timeZone: analysis.timeZone || settings.timezoneMode || 'UTC',
      showLegend: settings.showLegend !== false,
      historyComplete: Boolean(currentState.syncMeta && currentState.syncMeta.historyComplete),
      source: currentState.syncMeta ? currentState.syncMeta.source : null,
      isTooltipEnabled: () =>
        Boolean(currentState && currentState.settings && currentState.settings.showTooltip !== false),
    });
  }

  function scheduleApply(delayMs = 180) {
    if (applyTimer) {
      clearTimeout(applyTimer);
    }
    applyTimer = setTimeout(() => {
      applyTimer = null;
      applyNow();
    }, delayMs);
  }

  /**
   * Lightweight check on /problems/<slug>/ pages to detect a newly Accepted verdict
   * in the submission result panel without polling APIs continuously.
   */
  function checkForAcceptedVerdict() {
    const slug = getCurrentProblemSlug();
    if (!slug) return;

    const resultEl = document.querySelector('[data-e2e-locator="submission-result"]');
    if (!resultEl) return;
    const text = (resultEl.textContent || '').trim();
    if (!/^Accepted\b/i.test(text)) return;

    // Combine slug + submission URL path (submission ID changes per submit) so each new AC triggers once.
    const key = `${slug}:${location.pathname}`;
    if (lastObservedAcceptedKey === key) return;
    lastObservedAcceptedKey = key;

    chrome.runtime.sendMessage({ type: MESSAGES.SUBMISSION_DETECTED, slug }, (res) => {
      if (chrome.runtime.lastError) return;
      if (res && res.state) {
        currentState = res.state;
      }
      if (res && res.unlockedAchievement) {
        showAchievementToast(res.unlockedAchievement);
      }
    });
  }

  function scheduleSubmissionCheck() {
    if (!getCurrentProblemSlug()) return;
    if (submitCheckTimer) clearTimeout(submitCheckTimer);
    submitCheckTimer = setTimeout(() => {
      submitCheckTimer = null;
      checkForAcceptedVerdict();
    }, 350);
  }

  /**
   * Detect Next.js SPA route transitions cleanly.
   */
  function checkUrlChange() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      scheduleApply(300);
      scheduleSubmissionCheck();
    }
  }

  /**
   * Start a single guarded MutationObserver for DOM updates & SPA route changes.
   */
  function startObserver() {
    if (mutationObserver) return;
    mutationObserver = new MutationObserver((mutations) => {
      checkUrlChange();

      // Ignore mutations caused exclusively by GemStreak's own tooltip/legend/toast.
      let relevant = false;
      for (const m of mutations) {
        const target = m.target;
        if (target && target.nodeType === 1) {
          if (
            target.id === 'gemstreak-hover-tooltip' ||
            target.id === 'gemstreak-toast' ||
            target.id === 'gemstreak-creature-stage' ||
            target.id === 'gemstreak-evolution-overlay' ||
            (target.closest &&
              (target.closest('#gemstreak-toast') ||
                target.closest('#gemstreak-hover-tooltip') ||
                target.closest('#gemstreak-creature-stage') ||
                target.closest('#gemstreak-evolution-overlay') ||
                target.closest('[data-gemstreak-legend="1"]')))
          ) {
            continue;
          }
          // Skip attribute updates from our own styling writes.
          if (
            m.type === 'attributes' &&
            m.attributeName &&
            m.attributeName.startsWith('data-gemstreak-')
          ) {
            continue;
          }
        }
        relevant = true;
        break;
      }

      if (!relevant) return;

      if (shouldCustomizeCurrentPage()) {
        scheduleApply(220);
      }
      if (getCurrentProblemSlug()) {
        scheduleSubmissionCheck();
      }
    });

    mutationObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    window.addEventListener('popstate', checkUrlChange, { passive: true });
    window.addEventListener('visibilitychange', () => {
      if (creatureStage) {
        creatureStage.setPaused(document.hidden);
        if (document.hidden && typeof creatureStage.flushPersist === 'function') {
          creatureStage.flushPersist();
        }
      }
      if (!document.hidden && shouldCustomizeCurrentPage()) {
        scheduleApply(200);
      }
    });
    window.addEventListener('pagehide', () => {
      if (creatureStage && typeof creatureStage.flushPersist === 'function') {
        creatureStage.flushPersist();
      }
    });
  }

  /**
   * Direct local-storage fallback so the companion mounts on EVERY LeetCode page
   * immediately even if the MV3 service worker is cold-starting or asleep.
   */
  async function loadFallbackFromStorage() {
    if (currentState) return;
    try {
      const settings = await storageManager.getSettings();
      const username = await storageManager.getActiveUsername();
      let lifetimeSolved = 0;
      let selectedCreatureId = null;
      if (username) {
        const userData = await storageManager.getUserData(username);
        if (userData) {
          selectedCreatureId = userData.selectedCreatureId || null;
          if (typeof userData.lifetimeUniqueSolved === 'number') {
            lifetimeSolved = userData.lifetimeUniqueSolved;
          } else if (Array.isArray(userData.submissions)) {
            lifetimeSolved = new Set(userData.submissions.map((s) => s.slug).filter(Boolean)).size;
          }
        }
      }
      if (!currentState && GS.creatures && creatureStage) {
        const evolution = GS.creatures.computeEvolution(lifetimeSolved, selectedCreatureId);
        creatureStage.syncStage(evolution, settings, location.pathname);
      }
    } catch (_) {
      // Non-fatal: background message response will initialize state shortly.
    }
  }

  /**
   * Fetch initial state from the background service worker.
   */
  function loadInitialState() {
    // Immediately ensure the creature appears on every LeetCode page without waiting on worker wake.
    loadFallbackFromStorage();

    chrome.runtime.sendMessage(
      { type: MESSAGES.GET_STATE, refreshIfStale: true },
      (response) => {
        if (chrome.runtime.lastError || !response || !response.ok) {
          loadFallbackFromStorage();
          return;
        }
        currentState = response.state;
        scheduleApply(50);
      }
    );
  }

  // Listen for direct broadcasts from background.js.
  chrome.runtime.onMessage.addListener((message) => {
    if (!message) return;
    if (message.type === MESSAGES.RESET_CREATURE_POSITION && creatureStage) {
      creatureStage.resetPosition();
      return;
    }
    if (message.type !== MESSAGES.STATE_UPDATED) return;
    if (message.payload) {
      currentState = message.payload;
      scheduleApply(80);
    }
    if (message.unlockedAchievement) {
      showAchievementToast(message.unlockedAchievement);
    }
    if (message.unlockedEvolution && creatureStage) {
      creatureStage.showEvolutionCinematic(message.unlockedEvolution);
    }
  });

  // Backup reactivity: re-read state if settings or cached user data change in storage.
  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      const keys = Object.keys(changes);
      // Ignore frequent companion, spider nest & battle metadata snapshots so they never trigger GET_STATE loops.
      if (
        keys.some(
          (k) =>
            k.startsWith('gemstreak_') &&
            k !== constants.STORAGE_KEYS.COMPANION_STATE &&
            k !== constants.STORAGE_KEYS.SPIDER_NEST &&
            k !== constants.STORAGE_KEYS.BATTLE_STATE &&
            k !== constants.STORAGE_KEYS.ECOSYSTEM_STATE
        )
      ) {
        chrome.runtime.sendMessage({ type: MESSAGES.GET_STATE }, (response) => {
          if (chrome.runtime.lastError || !response || !response.ok) return;
          currentState = response.state;
          scheduleApply(100);
        });
      }
    });
  }

  // Initialize cleanly.
  startObserver();
  loadInitialState();
})();
