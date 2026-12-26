/**
 * GemStreak Ecosystem — Master Two-Character Coordinator.
 *
 * Coordinates the TWO completely independent characters WITHOUT owning either
 * character's internal AI:
 *   1. Independent Spider (owns its nest, builds over ~10 min, prefers top-right)
 *   2. User's Equipped Mythical Creature (prefers bottom-right/bottom-left)
 *
 * Strict interaction rules:
 * - Default mode is permanently PEACEFUL.
 * - Clicking the SPIDER never initiates discovery or battle.
 * - Proximity, scrolling, nest building, idle animations, and reloads NEVER start battle.
 * - ONLY an explicit click on the equipped MYTHICAL CREATURE initiates:
 *     Discovery -> Inspect Nest -> Spider Alert -> Confrontation -> Spider Relocates w/ Nest -> Creature Returns Home.
 */
(function (root, factory) {
  let posMod, discMod, permMod, constants;
  if (typeof module !== 'undefined' && module.exports) {
    posMod = require('./characterPositionManager.js');
    discMod = require('./creatureDiscoveryEngine.js');
    permMod = require('../battle/battlePermissionManager.js');
    constants = require('../constants.js');
  } else {
    const GS = root.GemStreak || {};
    posMod = GS.characterPositionManager;
    discMod = GS.creatureDiscoveryEngine;
    permMod = GS.battlePermissionManager;
    constants = GS.constants;
  }
  const api = factory(posMod, discMod, permMod, constants);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.ecosystemController = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  posMod,
  discMod,
  permMod,
  constants
) {
  'use strict';

  const STORAGE_KEY =
    (constants && constants.STORAGE_KEYS && constants.STORAGE_KEYS.ECOSYSTEM_STATE) ||
    'gemstreak_ecosystem_state';

  function saveState(record) {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: record });
    } catch (_) {
      // ignore
    }
  }

  function createEcosystemController(options = {}) {
    const perm = permMod.createPermissionManager();
    const assigned = posMod.assignCorners({
      preferredSpiderCorner: options.preferredSpiderCorner || 'tr',
      preferredCreatureCorner: options.preferredCreatureCorner || 'br',
    });

    let activeJourney = null;
    let rafId = null;
    let lastTs = 0;
    let lastEncounterResult = null;
    let lastSpiderRelocation = null;
    let savedCreatureState = null;
    let creatureHandleRef = null;
    let spiderHandleRef = null;
    let vfxRef = options.animator || null;
    let activeCreatureRef = null;

    function finishJourney(aborted = false) {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (creatureHandleRef && typeof creatureHandleRef.restoreAfterDiscovery === 'function') {
        creatureHandleRef.restoreAfterDiscovery(savedCreatureState);
      }
      if (!aborted && activeCreatureRef) {
        lastEncounterResult = {
          outcome: 'CREATURE_VICTORY',
          creatureLabel: 'MYTHICAL CREATURE – VICTORY',
          spiderLabel: 'SPIDER – RETREATED',
          completedAt: Date.now(),
          spiderRelocation: lastSpiderRelocation,
        };
        saveState({
          spiderCorner: (lastSpiderRelocation && lastSpiderRelocation.sectorId) || assigned.spiderCorner,
          creatureCorner: assigned.creatureCorner,
          lastSpiderRelocation,
          lastEncounterResult,
          activeEncounter: false, // Always restore peaceful mode after reload!
        });
      }
      activeJourney = null;
      savedCreatureState = null;
      creatureHandleRef = null;
      spiderHandleRef = null;
      activeCreatureRef = null;
      perm.releaseBattle();
    }

    /**
     * ONLY valid entry point for initiating spider discovery & confrontation.
     */
    function handleCreatureClick(context = {}) {
      const check = perm.requestBattlePermission({
        explicitCreatureClick: context.explicitCreatureClick === true,
        explicitSpiderClick: context.explicitSpiderClick === true,
        hasEquippedCreature: Boolean(context.creature),
        creatureVisible: context.creatureVisible !== false,
        isPreviewMode: Boolean(context.isPreviewMode),
        isEvolving: Boolean(context.isEvolving),
        isProtectedInteraction: Boolean(context.isProtectedInteraction || activeJourney),
      });

      if (!check.allowed) {
        return { started: false, reason: check.reason, message: check.message || null };
      }

      const sHandle = context.spiderHandle || null;
      const cHandle = context.creatureHandle || null;
      if (!sHandle || typeof sHandle.getDiscoveryInfo !== 'function') {
        perm.releaseBattle();
        return { started: false, reason: 'spider_unavailable' };
      }

      const info = sHandle.getDiscoveryInfo();
      const homePos =
        cHandle && typeof cHandle.getPosition === 'function'
          ? cHandle.getPosition()
          : { x: 1000, y: 560 };

      let saved = null;
      if (cHandle && typeof cHandle.requestDiscoveryControl === 'function') {
        const granted = cHandle.requestDiscoveryControl();
        if (!granted || !granted.allowed) {
          perm.releaseBattle();
          return { started: false, reason: (granted && granted.reason) || 'control_denied' };
        }
        saved = granted.savedState || null;
      }

      activeCreatureRef = context.creature;
      creatureHandleRef = cHandle;
      spiderHandleRef = sHandle;
      savedCreatureState = saved;

      activeJourney = discMod.createDiscoveryJourney({
        homePos,
        targetPos: info.nestPosition || info.spiderPosition,
        locomotion: (context.creature && context.creature.locomotion) || 'walker',
      });

      lastTs = 0;
      if (options.manualTick !== true && typeof requestAnimationFrame === 'function') {
        const tick = (ts) => {
          if (!activeJourney) return;
          if (!lastTs) lastTs = ts;
          const dtMs = Math.min(80, Math.max(8, ts - lastTs));
          lastTs = ts;
          step(dtMs);
          if (activeJourney) rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      }

      return {
        started: true,
        phase: activeJourney.getPhase(),
        discoveredNestId: info.nestId,
        discoveredTarget: info.nestPosition || info.spiderPosition,
      };
    }

    function step(dtMs) {
      if (!activeJourney) return null;
      const ev = activeJourney.step(dtMs);

      // Move mythical creature smoothly along discovery/return path (zero teleport!).
      if (creatureHandleRef && typeof creatureHandleRef.setPosition === 'function') {
        creatureHandleRef.setPosition(ev.position.x, ev.position.y, ev.facing, ev.phase);
      }

      if (ev.phaseChanged && ev.phase === discMod.PHASES.DISCOVERING_NEST) {
        if (spiderHandleRef && typeof spiderHandleRef.onCreatureApproaching === 'function') {
          spiderHandleRef.onCreatureApproaching(ev.position);
        }
      }

      if (ev.phaseChanged && ev.phase === discMod.PHASES.CONFRONTING) {
        if (creatureHandleRef && typeof creatureHandleRef.triggerConfrontation === 'function') {
          creatureHandleRef.triggerConfrontation(activeCreatureRef);
        }
        if (vfxRef && activeCreatureRef && spiderHandleRef) {
          const spInfo = spiderHandleRef.getDiscoveryInfo();
          const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          vfxRef.fireSpecialStrike(ev.position, spInfo.spiderPosition, activeCreatureRef.energyAccent || '#FFD700', reduced);
        }
        // Trigger spider escape & nest relocation (always survives, relocates away from creature!)
        if (spiderHandleRef && typeof spiderHandleRef.relocateAwayFrom === 'function') {
          const reloc = spiderHandleRef.relocateAwayFrom(ev.position, assigned.creatureCorner);
          lastSpiderRelocation = reloc || lastSpiderRelocation;
        }
      }

      if (ev.phaseChanged && ev.phase === discMod.PHASES.VICTORY) {
        if (vfxRef && activeCreatureRef) {
          vfxRef.showNotice(
            'MYTHICAL CREATURE – VICTORY',
            'SPIDER – RETREATED',
            activeCreatureRef.energyAccent || '#FFD700',
            2600
          );
        }
      }

      if (ev.done) {
        finishJourney(false);
      }
      return ev;
    }

    function abort() {
      if (!activeJourney) {
        perm.releaseBattle();
        return;
      }
      finishJourney(true);
    }

    function destroy() {
      abort();
    }

    return Object.freeze({
      getAssignedCorners: () => ({ ...assigned }),
      getPermissionStatus: () => perm.getStatus(),
      getLastEncounterResult: () => lastEncounterResult,
      getLastSpiderRelocation: () => lastSpiderRelocation,
      isJourneyActive: () => Boolean(activeJourney),
      handleCreatureClick,
      step,
      abort,
      destroy,
    });
  }

  return Object.freeze({
    STORAGE_KEY,
    createEcosystemController,
  });
});
