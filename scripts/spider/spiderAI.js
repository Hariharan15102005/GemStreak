/**
 * GemStreak Spider — 13-State Behavioural AI State Machine.
 *
 * Exact required behavioural states:
 *   1. EXPLORING
 *   2. SEARCHING_FOR_ANCHORS
 *   3. TESTING_ANCHORS
 *   4. TRAVELLING
 *   5. BUILDING_ANCHORS
 *   6. BUILDING_RADIAL_THREADS
 *   7. BUILDING_SPIRAL_THREADS
 *   8. REINFORCING_WEB
 *   9. RESTING
 *  10. IDLE
 *  11. THREATENED
 *  12. ESCAPING
 *  13. REPAIRING_NEST
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STATES = Object.freeze({
    EXPLORING: 'EXPLORING',
    SEARCHING_FOR_ANCHORS: 'SEARCHING_FOR_ANCHORS',
    TESTING_ANCHORS: 'TESTING_ANCHORS',
    TRAVELLING: 'TRAVELLING',
    BUILDING_ANCHORS: 'BUILDING_ANCHORS',
    BUILDING_RADIAL_THREADS: 'BUILDING_RADIAL_THREADS',
    BUILDING_SPIRAL_THREADS: 'BUILDING_SPIRAL_THREADS',
    REINFORCING_WEB: 'REINFORCING_WEB',
    RESTING: 'RESTING',
    IDLE: 'IDLE',
    THREATENED: 'THREATENED',
    ESCAPING: 'ESCAPING',
    REPAIRING_NEST: 'REPAIRING_NEST',
  });

  function mapPhaseToBuildState(phase) {
    switch (phase) {
      case 'EXPLORE':
        return STATES.SEARCHING_FOR_ANCHORS;
      case 'OUTER_FRAME':
      case 'MAIN_ANCHORS':
        return STATES.BUILDING_ANCHORS;
      case 'RADIALS':
        return STATES.BUILDING_RADIAL_THREADS;
      case 'SPIRALS':
        return STATES.BUILDING_SPIRAL_THREADS;
      case 'REINFORCE':
        return STATES.REINFORCING_WEB;
      case 'FINALIZE':
        return STATES.REPAIRING_NEST;
      default:
        return STATES.IDLE;
    }
  }

  /**
   * Select the spider's next behavioural state from real environment/nest context.
   */
  function decideNextState(ctx, rng = Math.random) {
    const {
      currentState,
      threatened,
      arrivedAtEscape,
      arrivedAtTarget,
      nest,
      distToTarget = 0,
      idleRollExpired = false,
      hasDamagedThreads = false,
    } = ctx || {};

    // Threat interrupts construction/resting immediately (turn toward threat first).
    if (threatened && currentState !== STATES.THREATENED && currentState !== STATES.ESCAPING) {
      return STATES.THREATENED;
    }

    if (currentState === STATES.THREATENED) {
      return STATES.ESCAPING;
    }

    if (currentState === STATES.ESCAPING) {
      return arrivedAtEscape ? STATES.EXPLORING : STATES.ESCAPING;
    }

    // Active nest construction follows the real 10-minute elapsed-time blueprint.
    if (nest && !nest.complete) {
      const targetState = mapPhaseToBuildState(nest.phase);

      if (nest.phase === 'EXPLORE') {
        const sub = (nest.elapsedMs / Math.max(1, nest.durationMs)) * 600;
        if (sub < 22) return STATES.EXPLORING;
        if (sub < 44) return STATES.SEARCHING_FOR_ANCHORS;
        return STATES.TESTING_ANCHORS;
      }

      if (distToTarget > 26 && currentState !== targetState) {
        return STATES.TRAVELLING;
      }
      if (currentState === STATES.TRAVELLING && !arrivedAtTarget) {
        return STATES.TRAVELLING;
      }
      return targetState;
    }

    // Completed nest: natural living behaviours (never repetitive loops).
    if (hasDamagedThreads) return STATES.REPAIRING_NEST;
    if (!idleRollExpired && (currentState === STATES.IDLE || currentState === STATES.RESTING || currentState === STATES.EXPLORING)) {
      return currentState;
    }

    const r = rng();
    if (r < 0.28) return STATES.IDLE;
    if (r < 0.5) return STATES.RESTING;
    if (r < 0.72) return STATES.EXPLORING;
    if (r < 0.88) return STATES.REINFORCING_WEB;
    return STATES.REPAIRING_NEST;
  }

  return Object.freeze({
    STATES,
    mapPhaseToBuildState,
    decideNextState,
  });
});
