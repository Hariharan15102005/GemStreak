/**
 * GemStreak Spider — Separate Persistent Nest Identity & Relocation Manager.
 *
 * Exposes read-only nest metadata for discovery without coupling spider internals
 * to the mythical creature controller, and manages smooth relocation strategies
 * (preserve old nest during travel, then gradually dismantle/fade while rebuilding).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderNestManager = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function computeNestBounds(nest) {
    if (!nest || !nest.cluster) {
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }
    const { cx, cy, radius } = nest.cluster;
    return {
      left: Math.round(cx - radius),
      top: Math.round(cy - radius),
      right: Math.round(cx + radius),
      bottom: Math.round(cy + radius),
      width: Math.round(radius * 2),
      height: Math.round(radius * 2),
    };
  }

  /**
   * Build a clean, serializable discovery descriptor exposing the spider's actual
   * live coordinates and nest geometry to the ecosystem discovery engine.
   */
  function buildDiscoveryInfo(nest, moverState, aiState, relocationStrategy = 'fade_after_travel') {
    const cluster = (nest && nest.cluster) || { sectorId: 'tr', cx: 0, cy: 0, radius: 0, anchors: [] };
    return {
      spiderPosition: {
        x: Math.round((moverState && moverState.x) || cluster.cx || 0),
        y: Math.round((moverState && moverState.y) || cluster.cy || 0),
      },
      nestId: (nest && nest.nestId) || null,
      nestPosition: {
        x: Math.round(cluster.cx || 0),
        y: Math.round(cluster.cy || 0),
        sectorId: cluster.sectorId || 'tr',
      },
      nestBounds: computeNestBounds(nest),
      spiderState: aiState || 'EXPLORING',
      anchors: (cluster.anchors || []).map((a) => ({
        id: a.id,
        x: Math.round(a.x),
        y: Math.round(a.y),
        kind: a.kind,
      })),
      progressPct: (nest && nest.progressPct) || 0,
      complete: Boolean(nest && nest.complete),
      relocationStrategy,
    };
  }

  /**
   * Create a relocation transition descriptor keeping the old nest visible while
   * the spider travels to the new safe corner.
   */
  function beginRelocation(oldNest, strategy = 'fade_after_travel') {
    if (!oldNest) return null;
    oldNest.abandoned = true;
    oldNest.relocating = true;
    oldNest.relocationStrategy = strategy;
    oldNest.alpha = 1;
    return oldNest;
  }

  function stepRelocationFade(oldNest, dtSec, strategy = 'fade_after_travel') {
    if (!oldNest) return null;
    if (strategy === 'keep_intact') {
      return oldNest;
    }
    // Dismantle gently after spider departs so visual continuity feels natural.
    oldNest.alpha = Math.max(0, Number(oldNest.alpha === undefined ? 1 : oldNest.alpha) - dtSec * 0.28);
    return oldNest.alpha <= 0.01 ? null : oldNest;
  }

  return Object.freeze({
    computeNestBounds,
    buildDiscoveryInfo,
    beginRelocation,
    stepRelocationFade,
  });
});
