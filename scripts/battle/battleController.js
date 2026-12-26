/**
 * GemStreak Battle — Master Battle Controller & Creature Protection Coordinator.
 *
 * Strictly enforces:
 * - Peaceful coexistence by default (never initiates combat automatically).
 * - Only explicit user clicks on the spider route into `requestBattleFromSpiderClick`.
 * - Requests permission from the creature controller BEFORE touching creature animation.
 * - Saves battle result metadata (`gemstreak_battle_state`) without ever resuming
 *   combat on page reload.
 * - Restores both creatures cleanly after completion and resets `battlePermission = false`.
 */
(function (root, factory) {
  let permMod, engineMod, animMod, constants;
  if (typeof module !== 'undefined' && module.exports) {
    permMod = require('./battlePermissionManager.js');
    engineMod = require('./creatureBattleEngine.js');
    animMod = require('./battleAnimation.js');
    constants = require('../constants.js');
  } else {
    const GS = root.GemStreak || {};
    permMod = GS.battlePermissionManager;
    engineMod = GS.creatureBattleEngine;
    animMod = GS.battleAnimation;
    constants = GS.constants;
  }
  const api = factory(permMod, engineMod, animMod, constants);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.battleController = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  permMod,
  engineMod,
  animMod,
  constants
) {
  'use strict';

  const STORAGE_KEY =
    (constants && constants.STORAGE_KEYS && constants.STORAGE_KEYS.BATTLE_STATE) ||
    'gemstreak_battle_state';

  function saveBattleRecord(record) {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: record });
    } catch (_) {
      // ignore
    }
  }

  function createBattleController(options = {}) {
    const perm = permMod.createPermissionManager();
    const vfx =
      options.animator ||
      (typeof document !== 'undefined' && animMod ? animMod.createAnimator(document.body) : null);

    let activeBattle = null;
    let rafId = null;
    let lastTs = 0;
    let strikeFired = false;
    let activeCreatureHandle = null;
    let activeSpiderHandle = null;
    let activeCreature = null;
    let lastResult = null;

    function finishBattle(result, aborted = false) {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      const savedState = activeBattle ? activeBattle.getSavedCreatureState() : null;
      if (activeCreatureHandle && typeof activeCreatureHandle.releaseBattleControl === 'function') {
        activeCreatureHandle.releaseBattleControl(savedState);
      }
      if (activeSpiderHandle && typeof activeSpiderHandle.onBattleEnd === 'function') {
        activeSpiderHandle.onBattleEnd();
      }

      if (result && !aborted) {
        lastResult = result;
        saveBattleRecord({
          lastBattleResult: result,
          lastBattleAt: result.completedAt,
          battleActive: false, // Always restore peaceful mode after reload!
        });
        if (vfx) {
          vfx.showNotice(
            result.creatureLabel,
            result.spiderLabel,
            (activeCreature && activeCreature.energyAccent) || '#FFD700',
            3200
          );
        }
      }

      activeBattle = null;
      activeCreatureHandle = null;
      activeSpiderHandle = null;
      activeCreature = null;
      strikeFired = false;
      perm.releaseBattle();
    }

    /**
     * Single controlled entry point invoked ONLY when the user explicitly clicks the spider.
     */
    function requestBattleFromSpiderClick(context = {}) {
      const check = perm.requestBattlePermission({
        explicitSpiderClick: context.explicitSpiderClick === true,
        hasEquippedCreature: Boolean(context.creature),
        creatureIsSpider: Boolean(context.creature && context.creature.specialEngine === 'web_weaver'),
        creatureVisible: context.creatureVisible !== false,
        isPreviewMode: Boolean(context.isPreviewMode),
        isEvolving: Boolean(context.isEvolving),
        isProtectedInteraction: Boolean(context.isProtectedInteraction),
      });

      if (!check.allowed) {
        if (check.message && vfx) {
          vfx.showNotice(check.message, '', '#CBD5E1', 2600);
        }
        return { started: false, reason: check.reason, message: check.message || null };
      }

      // Ask the creature controller for temporary animation ownership (never force!).
      const cHandle = context.creatureHandle || null;
      let savedState = null;
      if (cHandle && typeof cHandle.requestBattleControl === 'function') {
        const granted = cHandle.requestBattleControl();
        if (!granted || !granted.allowed) {
          perm.releaseBattle();
          if (vfx) {
            vfx.showNotice('Your guardian is busy — try again in a moment.', '', '#CBD5E1', 2200);
          }
          return { started: false, reason: (granted && granted.reason) || 'control_denied' };
        }
        savedState = granted.savedState || null;
      }

      activeCreature = context.creature;
      activeCreatureHandle = cHandle;
      activeSpiderHandle = context.spiderHandle || null;
      activeBattle = engineMod.createBattle(activeCreature, { savedCreatureState: savedState });
      strikeFired = false;
      lastTs = 0;

      if (activeSpiderHandle && typeof activeSpiderHandle.onBattleChallenge === 'function') {
        activeSpiderHandle.onBattleChallenge(context.pointer || null);
      }

      if (options.manualTick !== true && typeof requestAnimationFrame === 'function') {
        const tick = (ts) => {
          if (!activeBattle) return;
          if (!lastTs) lastTs = ts;
          const dtMs = Math.min(80, Math.max(8, ts - lastTs));
          lastTs = ts;
          stepBattle(dtMs);
          if (activeBattle) {
            rafId = requestAnimationFrame(tick);
          }
        };
        rafId = requestAnimationFrame(tick);
      }

      return {
        started: true,
        stage: activeBattle.getStage(),
        effect: activeBattle.getEffect(),
      };
    }

    function stepBattle(dtMs) {
      if (!activeBattle) return null;
      const ev = activeBattle.step(dtMs);

      if (ev.stageChanged && ev.stage === 'SPECIAL_ATTACK' && !strikeFired) {
        strikeFired = true;
        if (activeCreatureHandle && typeof activeCreatureHandle.triggerBattleSpecial === 'function') {
          activeCreatureHandle.triggerBattleSpecial(activeBattle.getEffect());
        }
        if (vfx && activeCreatureHandle && activeSpiderHandle) {
          const fromPt = activeCreatureHandle.getPosition ? activeCreatureHandle.getPosition() : null;
          const toPt = activeSpiderHandle.getPosition ? activeSpiderHandle.getPosition() : null;
          const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          vfx.fireSpecialStrike(fromPt, toPt, (activeCreature && activeCreature.energyAccent) || '#FFD700', reduced);
        }
      }

      if (ev.stageChanged && ev.stage === 'SPIDER_RETREAT') {
        if (activeSpiderHandle && typeof activeSpiderHandle.onBattleRetreat === 'function') {
          activeSpiderHandle.onBattleRetreat();
        }
      }

      if (ev.stageChanged && ev.stage === 'VICTORY') {
        if (activeCreatureHandle && typeof activeCreatureHandle.triggerBattleVictory === 'function') {
          activeCreatureHandle.triggerBattleVictory();
        }
      }

      if (ev.finished) {
        finishBattle(ev.result, false);
      }
      return ev;
    }

    function abort() {
      if (!activeBattle) {
        perm.releaseBattle();
        return;
      }
      finishBattle(null, true);
    }

    function destroy() {
      abort();
      if (vfx && typeof vfx.destroy === 'function') vfx.destroy();
    }

    return Object.freeze({
      requestBattleFromSpiderClick,
      stepBattle,
      getPermissionStatus: () => perm.getStatus(),
      getLastResult: () => lastResult,
      isBattleActive: () => Boolean(activeBattle),
      abort,
      destroy,
    });
  }

  return Object.freeze({
    STORAGE_KEY,
    createBattleController,
  });
});
