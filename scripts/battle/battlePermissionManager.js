/**
 * GemStreak Battle — Strict User-Controlled Discovery & Battle Permission Gate.
 *
 * Non-negotiable Two-Character Ecosystem rules:
 * - Default state is ALWAYS peaceful: `battlePermission = false`, `battleActive = false`.
 * - ONLY an explicit click on the equipped MYTHICAL CREATURE (`explicitCreatureClick === true`)
 *   authorizes spider discovery & confrontation.
 * - Clicking the SPIDER (`explicitSpiderClick`) NEVER starts a battle!
 * - Cursor proximity, scrolling, refresh, idle animations, and nest building NEVER start battle.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.battlePermissionManager = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createPermissionManager() {
    let battlePermission = false;
    let battleActive = false;

    function requestBattlePermission(ctx = {}) {
      if (ctx.explicitSpiderClick === true) {
        return { allowed: false, reason: 'spider_click_forbidden' };
      }
      if (ctx.explicitCreatureClick !== true) {
        return { allowed: false, reason: 'not_explicit_creature_click' };
      }
      if (battleActive) {
        return { allowed: false, reason: 'battle_already_active' };
      }
      if (ctx.isPreviewMode === true) {
        return { allowed: false, reason: 'preview_mode' };
      }
      if (!ctx.hasEquippedCreature) {
        return { allowed: false, reason: 'no_equipped_creature' };
      }
      if (ctx.creatureVisible === false) {
        return { allowed: false, reason: 'creature_hidden' };
      }
      if (ctx.isEvolving === true) {
        return { allowed: false, reason: 'creature_evolving' };
      }
      if (ctx.isProtectedInteraction === true) {
        return { allowed: false, reason: 'creature_busy' };
      }

      battlePermission = true;
      battleActive = true;
      return { allowed: true, reason: 'authorized' };
    }

    function releaseBattle() {
      battlePermission = false;
      battleActive = false;
    }

    function getStatus() {
      return {
        battlePermission,
        battleActive,
      };
    }

    return Object.freeze({
      requestBattlePermission,
      releaseBattle,
      getStatus,
    });
  }

  return Object.freeze({
    createPermissionManager,
  });
});
