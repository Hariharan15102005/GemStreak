/**
 * GemStreak Battle — Strict User-Controlled Battle Permission Manager.
 *
 * Non-negotiable invariants:
 * - Default state is ALWAYS peaceful: `battlePermission = false`, `battleActive = false`.
 * - ONLY an explicit user click directly on the spider (`explicitSpiderClick === true`)
 *   may authorize a battle. Proximity, random events, scrolling, DOM mutations,
 *   and AI ticks are unconditionally rejected.
 * - Single controlled entry point: `requestBattlePermission(ctx)`.
 * - Protects equipped creatures during preview, evolution, or active interactions.
 * - Resets `battlePermission = false` and `battleActive = false` after every battle.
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

    /**
     * Single controlled authorization gate for initiating a mythical creature vs spider battle.
     */
    function requestBattlePermission(ctx = {}) {
      if (ctx.explicitSpiderClick !== true) {
        return { allowed: false, reason: 'not_explicit_click' };
      }
      if (battleActive) {
        return { allowed: false, reason: 'battle_already_active' };
      }
      if (ctx.isPreviewMode === true) {
        return {
          allowed: false,
          reason: 'preview_mode',
          message: 'Exit preview mode to challenge the spider.',
        };
      }
      if (!ctx.hasEquippedCreature) {
        return {
          allowed: false,
          reason: 'no_equipped_creature',
          message: 'Equip a mythical creature to challenge the spider!',
        };
      }
      if (ctx.creatureIsSpider === true) {
        return {
          allowed: false,
          reason: 'same_species',
          message: 'Equip a mythical creature to challenge the spider!',
        };
      }
      if (ctx.creatureVisible === false) {
        return {
          allowed: false,
          reason: 'creature_hidden',
          message: 'Enable your mythical creature to challenge the spider!',
        };
      }
      if (ctx.isEvolving === true) {
        return {
          allowed: false,
          reason: 'creature_evolving',
          message: 'Your guardian is evolving — try again shortly.',
        };
      }
      if (ctx.isProtectedInteraction === true) {
        return {
          allowed: false,
          reason: 'creature_busy',
          message: 'Your guardian is busy — try again in a moment.',
        };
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
