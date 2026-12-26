/**
 * GemStreak Spider — Configurable Cursor Proximity & Touch Threat Detector.
 *
 * Avoids jittery false triggers on harmless page movement by enforcing:
 * - Configurable interaction radius (`threatRadiusPx`)
 * - Reaction delay (`reactionDelayMs`) before declaring a threat
 * - Cooldown (`cooldownMs`) between consecutive escapes
 * - Direct click/touch always triggers immediately
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderInteraction = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createDetector(options = {}) {
    let radiusPx = Math.max(24, Number(options.threatRadiusPx || 78));
    let sensitivity = Math.min(2, Math.max(0.3, Number(options.sensitivity || 1.0)));
    let reactionDelayMs = Math.max(0, Number(options.reactionDelayMs || 180));
    let cooldownMs = Math.max(400, Number(options.cooldownMs || 2200));

    let approachStartedAt = 0;
    let lastTriggerAt = -Infinity;
    let lastPointer = null;

    function updateConfig(patch = {}) {
      if (patch.threatRadiusPx !== undefined) radiusPx = Math.max(24, Number(patch.threatRadiusPx));
      if (patch.sensitivity !== undefined) sensitivity = Math.min(2, Math.max(0.3, Number(patch.sensitivity)));
      if (patch.reactionDelayMs !== undefined) reactionDelayMs = Math.max(0, Number(patch.reactionDelayMs));
      if (patch.cooldownMs !== undefined) cooldownMs = Math.max(400, Number(patch.cooldownMs));
    }

    function evaluateProximity(pointerPos, spiderPos, nowMs = Date.now()) {
      if (!pointerPos || !spiderPos) return { threatened: false, distance: Infinity };
      lastPointer = { x: pointerPos.x, y: pointerPos.y };
      const distance = Math.hypot(pointerPos.x - spiderPos.x, pointerPos.y - spiderPos.y);
      const effectiveRadius = radiusPx * sensitivity;

      if (distance > effectiveRadius) {
        approachStartedAt = 0;
        return { threatened: false, distance };
      }

      if (nowMs - lastTriggerAt < cooldownMs) {
        return { threatened: false, distance, onCooldown: true };
      }

      if (!approachStartedAt) {
        approachStartedAt = nowMs;
      }

      if (nowMs - approachStartedAt >= reactionDelayMs) {
        lastTriggerAt = nowMs;
        approachStartedAt = 0;
        return { threatened: true, distance, pointer: { ...lastPointer } };
      }

      return { threatened: false, distance, pending: true };
    }

    function triggerDirect(pointerPos, nowMs = Date.now()) {
      if (nowMs - lastTriggerAt < 350) {
        return { threatened: false, onCooldown: true };
      }
      lastTriggerAt = nowMs;
      approachStartedAt = 0;
      if (pointerPos) lastPointer = { x: pointerPos.x, y: pointerPos.y };
      return { threatened: true, direct: true, pointer: lastPointer ? { ...lastPointer } : null };
    }

    function reset() {
      approachStartedAt = 0;
    }

    return Object.freeze({
      updateConfig,
      evaluateProximity,
      triggerDirect,
      reset,
      getLastPointer: () => lastPointer,
    });
  }

  return Object.freeze({
    createDetector,
  });
});
