/**
 * GemStreak Spider — 18-State Finite Behavioural State Machine.
 *
 * Exact required states:
 *  1. EXPLORING          7. DESCENDING        13. ALERT
 *  2. SEARCHING          8. ATTACHING_SILK    14. THREATENED
 *  3. TESTING_SURFACE    9. BUILDING_NEST     15. ESCAPING
 *  4. SELECTING_ANCHORS 10. INSPECTING_NEST   16. SETTLING
 *  5. CRAWLING          11. RESTING           17. REBUILDING
 *  6. CLIMBING          12. IDLE              18. REPAIRING_NEST
 *
 * Never triggers battles autonomously; peaceful coexistence is the permanent default.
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
    SEARCHING: 'SEARCHING',
    TESTING_SURFACE: 'TESTING_SURFACE',
    SELECTING_ANCHORS: 'SELECTING_ANCHORS',
    CRAWLING: 'CRAWLING',
    CLIMBING: 'CLIMBING',
    DESCENDING: 'DESCENDING',
    ATTACHING_SILK: 'ATTACHING_SILK',
    BUILDING_NEST: 'BUILDING_NEST',
    INSPECTING_NEST: 'INSPECTING_NEST',
    RESTING: 'RESTING',
    IDLE: 'IDLE',
    ALERT: 'ALERT',
    THREATENED: 'THREATENED',
    ESCAPING: 'ESCAPING',
    SETTLING: 'SETTLING',
    REBUILDING: 'REBUILDING',
    REPAIRING_NEST: 'REPAIRING_NEST',
  });

  function mapPhaseToBuildState(phase, isRebuilding = false) {
    if (isRebuilding && (phase === 'EXPLORE' || phase === 'OUTER_FRAME')) {
      return STATES.REBUILDING;
    }
    switch (phase) {
      case 'EXPLORE':
        return STATES.SEARCHING;
      case 'OUTER_FRAME':
      case 'MAIN_ANCHORS':
        return STATES.ATTACHING_SILK;
      case 'RADIALS':
      case 'SPIRALS':
        return STATES.BUILDING_NEST;
      case 'REINFORCE':
        return STATES.INSPECTING_NEST;
      case 'FINALIZE':
        return STATES.REPAIRING_NEST;
      default:
        return STATES.SETTLING;
    }
  }

  /**
   * Finite state transition function driven strictly by environment, nest progress,
   * locomotion geometry, and user disturbance (never initiates combat).
   */
  function decideNextState(ctx, rng = Math.random) {
    const {
      currentState,
      approachingCursor = false,
      threatened = false,
      arrivedAtEscape = false,
      arrivedAtTarget = false,
      nest = null,
      distToTarget = 0,
      dyToTarget = 0,
      idleRollExpired = false,
      hasDamagedThreads = false,
      isRebuilding = false,
    } = ctx || {};

    // Explicit threat always interrupts peacefully into ALERT -> THREATENED -> ESCAPING.
    if (threatened && currentState !== STATES.THREATENED && currentState !== STATES.ESCAPING) {
      return STATES.THREATENED;
    }
    if (approachingCursor && currentState !== STATES.ALERT && currentState !== STATES.THREATENED && currentState !== STATES.ESCAPING) {
      return STATES.ALERT;
    }
    if (currentState === STATES.ALERT) {
      return threatened ? STATES.THREATENED : approachingCursor ? STATES.ALERT : STATES.EXPLORING;
    }
    if (currentState === STATES.THREATENED) {
      return STATES.ESCAPING;
    }
    if (currentState === STATES.ESCAPING) {
      return arrivedAtEscape ? (isRebuilding ? STATES.REBUILDING : STATES.SETTLING) : STATES.ESCAPING;
    }

    // Progressive 10-minute nest construction cycle.
    if (nest && !nest.complete) {
      if (nest.phase === 'EXPLORE') {
        const sub = (nest.elapsedMs / Math.max(1, nest.durationMs)) * 600;
        if (isRebuilding && sub < 30) return STATES.REBUILDING;
        if (sub < 15) return STATES.EXPLORING;
        if (sub < 30) return STATES.SEARCHING;
        if (sub < 46) return STATES.TESTING_SURFACE;
        return STATES.SELECTING_ANCHORS;
      }

      if (distToTarget > 28 && currentState !== STATES.BUILDING_NEST && currentState !== STATES.ATTACHING_SILK) {
        if (dyToTarget < -32) return STATES.CLIMBING;
        if (dyToTarget > 32) return STATES.DESCENDING;
        return STATES.CRAWLING;
      }
      if (
        (currentState === STATES.CRAWLING || currentState === STATES.CLIMBING || currentState === STATES.DESCENDING) &&
        !arrivedAtTarget
      ) {
        return currentState;
      }
      return mapPhaseToBuildState(nest.phase, isRebuilding);
    }

    // Completed nest: natural peaceful living behaviours.
    if (hasDamagedThreads) return STATES.REPAIRING_NEST;
    if (
      !idleRollExpired &&
      (currentState === STATES.IDLE ||
        currentState === STATES.RESTING ||
        currentState === STATES.SETTLING ||
        currentState === STATES.INSPECTING_NEST)
    ) {
      return currentState;
    }

    const r = rng();
    if (r < 0.24) return STATES.IDLE;
    if (r < 0.44) return STATES.RESTING;
    if (r < 0.62) return STATES.INSPECTING_NEST;
    if (r < 0.78) return STATES.EXPLORING;
    if (r < 0.9) return STATES.SETTLING;
    return STATES.REPAIRING_NEST;
  }

  return Object.freeze({
    STATES,
    mapPhaseToBuildState,
    decideNextState,
  });
});
