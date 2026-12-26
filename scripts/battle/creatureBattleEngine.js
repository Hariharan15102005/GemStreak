/**
 * GemStreak Battle — 7-Stage Mythical Creature vs Spider Battle State Machine.
 *
 * Stages:
 *   1. CHALLENGE      — Spider notices challenge; creature turns ready; move to arena.
 *   2. STANDOFF       — Both face each other; spider raises front legs; creature charges.
 *   3. COMBAT         — Creature executes attacks; spider dodges, climbs & swings on silk.
 *   4. SPECIAL_ATTACK — Equipped creature performs its signature elemental effect.
 *   5. SPIDER_RETREAT — Spider shoots silk safety line and escapes alive to a new corner.
 *   6. VICTORY        — Creature holds victory pose; subtle result banner shown.
 *   7. RETURN         — Creature restores its EXACT original state & position; spider rebuilds.
 *
 * The spider ALWAYS survives and retreats alive.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creatureBattleEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STAGES = Object.freeze([
    Object.freeze({ id: 'CHALLENGE', durationMs: 900 }),
    Object.freeze({ id: 'STANDOFF', durationMs: 1100 }),
    Object.freeze({ id: 'COMBAT', durationMs: 1800 }),
    Object.freeze({ id: 'SPECIAL_ATTACK', durationMs: 1500 }),
    Object.freeze({ id: 'SPIDER_RETREAT', durationMs: 1300 }),
    Object.freeze({ id: 'VICTORY', durationMs: 1600 }),
    Object.freeze({ id: 'RETURN', durationMs: 900 }),
  ]);

  const TOTAL_DURATION_MS = STAGES.reduce((sum, s) => sum + s.durationMs, 0);

  /**
   * Map any creature's existing data-driven metadata (`particleType`, `clickAction.waveType`)
   * into a battle visual effect profile with zero hardcoded creature IDs.
   */
  function resolveEffectStyle(creature) {
    const pType = (creature && creature.particleType) || '';
    const wType = (creature && creature.clickAction && creature.clickAction.waveType) || '';
    const key = wType || pType || 'energy';

    if (key === 'flame' || key === 'embers') return { style: 'flame', label: 'Solar Flame Surge' };
    if (key === 'atomic') return { style: 'atomic', label: 'Atomic Energy Blast' };
    if (key === 'aqua' || key === 'bubbles') return { style: 'aqua', label: 'Tidal Surge' };
    if (key === 'stars' || key === 'cosmic') return { style: 'cosmic', label: 'Cosmic Star Burst' };
    if (key === 'void') return { style: 'shadow', label: 'Void Shadow Pulse' };
    if (key === 'divine') return { style: 'divine', label: 'Celestial Wave' };
    if (key === 'feathers') return { style: 'wind', label: 'Feather Gale' };
    if (key === 'quake' || key === 'impact' || key === 'dust') return { style: 'impact', label: 'Seismic Impact' };
    if (key === 'slash') return { style: 'slash', label: 'Blade Strike' };
    return { style: 'energy', label: 'Guardian Strike' };
  }

  function createBattle(creature, context = {}) {
    let stageIdx = 0;
    let stageElapsedMs = 0;
    let totalElapsedMs = 0;
    let finished = false;
    const effect = resolveEffectStyle(creature);
    const savedCreatureState = context.savedCreatureState || null;
    const startedAt = Date.now();

    function getStage() {
      return STAGES[stageIdx] || STAGES[STAGES.length - 1];
    }

    function step(dtMs) {
      if (finished) {
        return { finished: true, stage: 'COMPLETE', stageChanged: false, result: getResult() };
      }
      const d = Math.max(0, Number(dtMs || 16));
      stageElapsedMs += d;
      totalElapsedMs += d;
      let stageChanged = false;

      while (!finished && stageElapsedMs >= STAGES[stageIdx].durationMs) {
        stageElapsedMs -= STAGES[stageIdx].durationMs;
        if (stageIdx < STAGES.length - 1) {
          stageIdx += 1;
          stageChanged = true;
        } else {
          finished = true;
        }
      }

      const stage = getStage();
      return {
        finished,
        stage: finished ? 'COMPLETE' : stage.id,
        stageProgress: Math.min(1, stageElapsedMs / Math.max(1, stage.durationMs)),
        totalProgress: Math.min(1, totalElapsedMs / TOTAL_DURATION_MS),
        stageChanged,
        effect,
        result: finished ? getResult() : null,
      };
    }

    function getResult() {
      return {
        outcome: 'CREATURE_VICTORY',
        creatureLabel: 'MYTHICAL CREATURE – VICTORY',
        spiderLabel: 'SPIDER – RETREATED',
        effectStyle: effect.style,
        completedAt: Date.now(),
        durationMs: TOTAL_DURATION_MS,
      };
    }

    return Object.freeze({
      step,
      getStage: () => (finished ? 'COMPLETE' : getStage().id),
      isFinished: () => finished,
      getEffect: () => effect,
      getSavedCreatureState: () => savedCreatureState,
      getStartedAt: () => startedAt,
      getResult,
    });
  }

  return Object.freeze({
    STAGES,
    TOTAL_DURATION_MS,
    resolveEffectStyle,
    createBattle,
  });
});
