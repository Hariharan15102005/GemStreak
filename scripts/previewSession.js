/**
 * GemStreak — Temporary Popup Preview Session Controller.
 *
 * Strictly separates TWO independent states inside the extension popup:
 *   1. previewState  — temporary, popup-only, allows ANY creature (locked or unlocked),
 *                      never mutates storage, progress, evolution, or LeetCode companion.
 *   2. equippedState — persistent (sourced from chrome.storage.local via background.js),
 *                      respects real unlock rules, only changes when the user explicitly
 *                      clicks Equip on an unlocked creature.
 *
 * Lifecycle guarantees:
 * - Rapid switching bumps `sessionSeq` and immediately disposes previous resources
 *   (renderer, behaviour controller, timers, audio, DOM) before mounting the next.
 * - Late-registered resources carrying a stale `seq` are disposed immediately.
 * - `dispose()` is idempotent and releases all temporary preview state & resources.
 * - Zero hardcoded creature IDs or names.
 */
(function (root, factory) {
  let creaturesMod = null;
  if (typeof module !== 'undefined' && module.exports) {
    creaturesMod = require('./creatures.js');
  } else if (root.GemStreak && root.GemStreak.creatures) {
    creaturesMod = root.GemStreak.creatures;
  }
  const api = factory(creaturesMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.previewSession = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (defaultCreaturesMod) {
  'use strict';

  function sanitizeSolved(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.floor(num);
  }

  function safeCall(fn) {
    if (typeof fn !== 'function') return;
    try {
      fn();
    } catch (_) {
      // Never let a single cleanup hook block remaining teardown hooks.
    }
  }

  function runResourceCleanup(resources) {
    if (!resources) return;
    safeCall(resources.clearTimers);
    safeCall(resources.stopAudio);
    safeCall(resources.destroyController);
    safeCall(resources.destroyRenderer);
    safeCall(resources.removeListeners);
    safeCall(resources.clearDom);
  }

  /**
   * Create an isolated temporary preview session for the popup showroom.
   *
   * @param {Object} [options]
   * @param {Object} [options.creaturesMod] - Optional creatures module override.
   * @param {Object} [options.initialEquipped] - Initial persistent equipped snapshot.
   */
  function createPreviewSession(options = {}) {
    const creaturesMod = options.creaturesMod || defaultCreaturesMod;
    if (!creaturesMod || !creaturesMod.CREATURE_BY_ID || !Array.isArray(creaturesMod.CREATURES)) {
      throw new Error('previewSession requires a valid creatures module.');
    }

    const defaultId = creaturesMod.CREATURES[0].id;

    // Persistent mirror (read-only reflection of real storage state; NEVER mutated by previewing).
    let equippedCreatureId = defaultId;
    let lifetimeUniqueSolved = 0;
    let unlockedIds = [defaultId];

    // Temporary preview state (exists ONLY while popup is open).
    let previewCreatureId = defaultId;
    let userSelectedPreview = false;
    let sessionSeq = 0;
    let activeResources = null;
    let disposed = false;

    function resolveValidId(id) {
      return id && creaturesMod.CREATURE_BY_ID[id] ? id : null;
    }

    function computeUnlockedIds(solved, providedIds) {
      const derived = creaturesMod.CREATURES
        .filter((c) => solved >= c.requiredSolved)
        .map((c) => c.id);
      if (!Array.isArray(providedIds) || providedIds.length === 0) return derived;
      // Preserve authoritative solved-based unlocks without letting preview leak into unlockedIds.
      const allowedSet = new Set(derived);
      const valid = providedIds.filter((id) => allowedSet.has(id));
      return valid.length > 0 ? valid : derived;
    }

    function syncEquipped(snapshot = {}) {
      if (disposed) return getViewState();

      const nextSolved = sanitizeSolved(
        snapshot.lifetimeUniqueSolved !== undefined ? snapshot.lifetimeUniqueSolved : lifetimeUniqueSolved
      );
      const nextUnlocked = computeUnlockedIds(nextSolved, snapshot.unlockedIds);
      const unlockedSet = new Set(nextUnlocked);

      const requestedId = resolveValidId(snapshot.equippedCreatureId);
      const fallbackEquipped =
        nextUnlocked.length > 0 ? nextUnlocked[nextUnlocked.length - 1] : defaultId;
      const nextEquipped =
        requestedId && unlockedSet.has(requestedId)
          ? requestedId
          : unlockedSet.has(equippedCreatureId)
            ? equippedCreatureId
            : fallbackEquipped;

      lifetimeUniqueSolved = nextSolved;
      unlockedIds = nextUnlocked;
      equippedCreatureId = nextEquipped;

      // Only follow equipped creature automatically when the user has not explicitly picked a preview.
      if (!userSelectedPreview) {
        previewCreatureId = equippedCreatureId;
      }

      return getViewState();
    }

    function releaseActiveResources() {
      const old = activeResources;
      activeResources = null;
      runResourceCleanup(old);
    }

    /**
     * Start a temporary preview for ANY valid creature (unlocked OR locked).
     * Never changes equippedCreatureId, unlockedIds, or lifetimeUniqueSolved.
     */
    function selectPreview(creatureId) {
      if (disposed) return { ok: false, reason: 'disposed', view: getViewState() };
      const validId = resolveValidId(creatureId);
      if (!validId) return { ok: false, reason: 'invalid', view: getViewState() };

      // Always cancel/dispose the prior preview session BEFORE mounting the next one.
      sessionSeq += 1;
      releaseActiveResources();

      previewCreatureId = validId;
      userSelectedPreview = true;

      return {
        ok: true,
        seq: sessionSeq,
        view: getViewState(),
      };
    }

    /**
     * Begin a fresh mount sequence (e.g., initial popup open) without altering equipped state.
     */
    function beginMount() {
      if (disposed) return { ok: false, reason: 'disposed', seq: sessionSeq };
      sessionSeq += 1;
      releaseActiveResources();
      return {
        ok: true,
        seq: sessionSeq,
        view: getViewState(),
      };
    }

    /**
     * Return the temporary preview back to the user's currently equipped creature.
     */
    function returnToEquipped() {
      if (disposed) return { ok: false, reason: 'disposed', view: getViewState() };
      sessionSeq += 1;
      releaseActiveResources();
      previewCreatureId = equippedCreatureId;
      userSelectedPreview = false;
      return {
        ok: true,
        seq: sessionSeq,
        view: getViewState(),
      };
    }

    /**
     * Attach cleanup callbacks for the currently mounted preview renderer/controller/timers.
     * If `seq` does not match the current active `sessionSeq` (or session is disposed),
     * the incoming resources are immediately disposed to prevent leaks during rapid switching.
     */
    function registerResources(seq, resources) {
      if (disposed || seq !== sessionSeq) {
        runResourceCleanup(resources);
        return false;
      }
      // Replace any previous bundle for this seq cleanly without dropping cleanup hooks.
      if (activeResources && activeResources !== resources) {
        releaseActiveResources();
      }
      activeResources = resources || null;
      return true;
    }

    function canEquipCreature(creatureId = previewCreatureId) {
      if (disposed) return { ok: false, reason: 'disposed' };
      const validId = resolveValidId(creatureId);
      if (!validId) return { ok: false, reason: 'invalid' };
      const unlockedSet = new Set(unlockedIds);
      if (!unlockedSet.has(validId)) return { ok: false, reason: 'locked' };
      if (validId === equippedCreatureId) return { ok: false, reason: 'already_equipped' };
      return { ok: true, creatureId: validId };
    }

    /**
     * Explicitly equip the currently previewed creature.
     * Only persists when unlocked AND not already equipped.
     */
    async function equipCurrentPreview(persistFn) {
      const check = canEquipCreature(previewCreatureId);
      if (!check.ok) return { ...check, view: getViewState() };
      if (typeof persistFn !== 'function') {
        return { ok: false, reason: 'missing_persist', view: getViewState() };
      }

      const targetId = check.creatureId;
      const result = await persistFn(targetId);
      if (!result || !result.ok) {
        return {
          ok: false,
          reason: (result && result.error) || 'persist_failed',
          result,
          view: getViewState(),
        };
      }

      if (!disposed) {
        // Sync updated equipped state from backend response if supplied, else reflect targetId.
        const nextEvo = result.state && result.state.evolution;
        if (nextEvo) {
          syncEquipped({
            equippedCreatureId: nextEvo.active && nextEvo.active.id,
            lifetimeUniqueSolved: nextEvo.lifetimeUniqueSolved,
            unlockedIds: nextEvo.unlockedIds,
          });
        } else {
          equippedCreatureId = targetId;
        }
        // Only clear temporary preview flag if the user didn't switch to another preview while awaiting.
        if (previewCreatureId === targetId) {
          userSelectedPreview = false;
        }
      }

      return { ok: true, creatureId: targetId, result, view: getViewState() };
    }

    function getViewState() {
      const unlockedSet = new Set(unlockedIds);
      const equippedCreature = creaturesMod.getCreatureById(equippedCreatureId);
      const previewCreature = creaturesMod.getCreatureById(previewCreatureId);
      const isUnlocked = unlockedSet.has(previewCreature.id);
      const isEquippedPreview = previewCreature.id === equippedCreature.id;
      const isPreviewing = !isEquippedPreview;
      const isLockedPreview = !isUnlocked;
      const canEquip = !disposed && isUnlocked && !isEquippedPreview;
      const remainingToUnlock = Math.max(0, previewCreature.requiredSolved - lifetimeUniqueSolved);

      // Unlocked preview uses the user's real earned evolution tier;
      // locked preview showcases Tier 1 Awakening without modifying real progress!
      const previewTier = isUnlocked
        ? creaturesMod.computeEvolutionTier(lifetimeUniqueSolved, previewCreature)
        : creaturesMod.EVOLUTION_TIERS[0];

      return Object.freeze({
        equippedCreatureId: equippedCreature.id,
        equippedCreature,
        previewCreatureId: previewCreature.id,
        previewCreature,
        previewTier,
        isPreviewing,
        isEquippedPreview,
        isLockedPreview,
        canEquip,
        remainingToUnlock,
        lifetimeUniqueSolved,
        unlockedIds: Object.freeze([...unlockedIds]),
        sessionSeq,
        disposed,
      });
    }

    /**
     * Idempotently tear down the temporary preview session when the popup closes.
     * Clears all registered resources and resets temporary preview state.
     */
    function dispose() {
      if (disposed) return false;
      disposed = true;
      sessionSeq += 1;
      releaseActiveResources();
      userSelectedPreview = false;
      previewCreatureId = equippedCreatureId;
      return true;
    }

    if (options.initialEquipped) {
      syncEquipped(options.initialEquipped);
    }

    return Object.freeze({
      syncEquipped,
      selectPreview,
      beginMount,
      returnToEquipped,
      registerResources,
      canEquipCreature,
      equipCurrentPreview,
      getViewState,
      getSessionSeq: () => sessionSeq,
      isDisposed: () => disposed,
      dispose,
    });
  }

  return Object.freeze({
    createPreviewSession,
  });
});
