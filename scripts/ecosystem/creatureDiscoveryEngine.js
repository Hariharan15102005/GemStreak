/**
 * GemStreak Ecosystem — Mythical Creature Discovery & Navigation Engine.
 *
 * Drives the equipped mythical creature physically from its assigned home corner
 * toward the spider's ACTUAL current nest location (never assumes static corner!),
 * inspects the nest, confronts the spider, and smoothly returns home.
 *
 * Phases:
 *   IDLE -> DEPARTING -> SEARCHING -> DISCOVERING_NEST -> CONFRONTING -> VICTORY -> RETURNING -> IDLE
 *
 * Guarantees smooth non-teleporting motion matching creature locomotion type.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creatureDiscoveryEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PHASES = Object.freeze({
    IDLE: 'IDLE',
    DEPARTING: 'DEPARTING',
    SEARCHING: 'SEARCHING',
    DISCOVERING_NEST: 'DISCOVERING_NEST',
    CONFRONTING: 'CONFRONTING',
    VICTORY: 'VICTORY',
    RETURNING: 'RETURNING',
  });

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOut(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  function speedForLocomotion(locomotion) {
    switch (locomotion) {
      case 'flyer':
        return 250;
      case 'floater':
        return 210;
      case 'swimmer':
        return 220;
      default:
        return 170;
    }
  }

  function createDiscoveryJourney(options = {}) {
    const home = { x: Number((options.homePos && options.homePos.x) || 0), y: Number((options.homePos && options.homePos.y) || 0) };
    const target = { x: Number((options.targetPos && options.targetPos.x) || 0), y: Number((options.targetPos && options.targetPos.y) || 0) };
    const locomotion = options.locomotion || 'walker';
    const speed = speedForLocomotion(locomotion);

    // Stand slightly beside the nest rather than stacking dead-center on the spider.
    const approachOffset = target.x > home.x ? -82 : 82;
    const confrontPos = {
      x: Math.max(12, target.x + approachOffset),
      y: Math.max(12, target.y - 16),
    };

    const distOut = Math.hypot(confrontPos.x - home.x, confrontPos.y - home.y);
    const travelOutMs = clamp((distOut / speed) * 1000, 900, 2800);
    const travelBackMs = clamp((distOut / speed) * 1000, 900, 2800);

    let phase = PHASES.DEPARTING;
    let phaseMs = 0;
    let pos = { x: home.x, y: home.y };
    let facing = confrontPos.x >= home.x ? 1 : -1;

    const DURATIONS = {
      DEPARTING: 380,
      SEARCHING: travelOutMs,
      DISCOVERING_NEST: 850,
      CONFRONTING: 4200,
      VICTORY: 1300,
      RETURNING: travelBackMs,
    };

    function step(dtMs) {
      const d = Math.max(0, Number(dtMs || 16));
      phaseMs += d;
      let phaseChanged = false;

      if (phase === PHASES.DEPARTING) {
        if (phaseMs >= DURATIONS.DEPARTING) {
          phase = PHASES.SEARCHING;
          phaseMs = 0;
          phaseChanged = true;
        }
      } else if (phase === PHASES.SEARCHING) {
        const p = easeInOut(phaseMs / DURATIONS.SEARCHING);
        const arcLift = locomotion === 'flyer' || locomotion === 'floater' ? Math.sin(p * Math.PI) * -42 : 0;
        pos = {
          x: lerp(home.x, confrontPos.x, p),
          y: lerp(home.y, confrontPos.y, p) + arcLift,
        };
        facing = confrontPos.x >= home.x ? 1 : -1;
        if (phaseMs >= DURATIONS.SEARCHING) {
          pos = { ...confrontPos };
          phase = PHASES.DISCOVERING_NEST;
          phaseMs = 0;
          phaseChanged = true;
        }
      } else if (phase === PHASES.DISCOVERING_NEST) {
        pos = { ...confrontPos };
        if (phaseMs >= DURATIONS.DISCOVERING_NEST) {
          phase = PHASES.CONFRONTING;
          phaseMs = 0;
          phaseChanged = true;
        }
      } else if (phase === PHASES.CONFRONTING) {
        pos = { ...confrontPos };
        if (phaseMs >= DURATIONS.CONFRONTING) {
          phase = PHASES.VICTORY;
          phaseMs = 0;
          phaseChanged = true;
        }
      } else if (phase === PHASES.VICTORY) {
        pos = { ...confrontPos };
        if (phaseMs >= DURATIONS.VICTORY) {
          phase = PHASES.RETURNING;
          phaseMs = 0;
          phaseChanged = true;
        }
      } else if (phase === PHASES.RETURNING) {
        const p = easeInOut(phaseMs / DURATIONS.RETURNING);
        const arcLift = locomotion === 'flyer' || locomotion === 'floater' ? Math.sin(p * Math.PI) * -32 : 0;
        pos = {
          x: lerp(confrontPos.x, home.x, p),
          y: lerp(confrontPos.y, home.y, p) + arcLift,
        };
        facing = home.x >= confrontPos.x ? 1 : -1;
        if (phaseMs >= DURATIONS.RETURNING) {
          pos = { ...home };
          phase = PHASES.IDLE;
          phaseMs = 0;
          phaseChanged = true;
        }
      }

      return {
        phase,
        phaseChanged,
        done: phase === PHASES.IDLE,
        position: { ...pos },
        facing,
        locomotion,
        confrontPos: { ...confrontPos },
      };
    }

    return Object.freeze({
      step,
      getPhase: () => phase,
      getPosition: () => ({ ...pos }),
      getFacing: () => facing,
      getHomePos: () => ({ ...home }),
      getConfrontPos: () => ({ ...confrontPos }),
    });
  }

  return Object.freeze({
    PHASES,
    speedForLocomotion,
    createDiscoveryJourney,
  });
});
