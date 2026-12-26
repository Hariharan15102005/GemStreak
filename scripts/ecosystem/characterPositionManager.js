/**
 * GemStreak Ecosystem — Non-Overlapping Corner & Position Manager.
 *
 * Guarantees the independent Spider (prefers top-right) and the user's equipped
 * Mythical Creature (prefers bottom-right or bottom-left) NEVER start in the
 * same corner or overlap.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.characterPositionManager = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CORNERS = Object.freeze(['tr', 'br', 'bl', 'tl']);

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function getCornerCoordinates(cornerId, vw, vh, marginX = 24, marginY = 24, boxW = 146, boxH = 146) {
    const w = Math.max(320, Number(vw || 1280));
    const h = Math.max(400, Number(vh || 720));
    switch (cornerId) {
      case 'tr':
        return { x: clamp(w - boxW - marginX, 12, w - boxW - 12), y: clamp(78, 12, h - boxH - 12) };
      case 'tl':
        return { x: marginX, y: clamp(78, 12, h - boxH - 12) };
      case 'bl':
        return { x: marginX, y: clamp(h - boxH - marginY, 12, h - boxH - 12) };
      case 'br':
      default:
        return { x: clamp(w - boxW - marginX, 12, w - boxW - 12), y: clamp(h - boxH - marginY, 12, h - boxH - 12) };
    }
  }

  /**
   * Assign distinct, non-overlapping initial corners for both characters.
   */
  function assignCorners(options = {}) {
    const preferredSpider = CORNERS.includes(options.preferredSpiderCorner)
      ? options.preferredSpiderCorner
      : 'tr';
    let preferredCreature = CORNERS.includes(options.preferredCreatureCorner)
      ? options.preferredCreatureCorner
      : 'br';

    if (preferredCreature === preferredSpider) {
      preferredCreature = preferredSpider === 'br' ? 'bl' : 'br';
    }

    return {
      spiderCorner: preferredSpider,
      creatureCorner: preferredCreature,
    };
  }

  /**
   * Pick a safe relocation corner for the spider that avoids BOTH its previous
   * corner AND the mythical creature's current corner.
   */
  function pickSafeSpiderCorner(currentSpiderCorner, creatureCorner, rng = Math.random) {
    const safe = CORNERS.filter((c) => c !== currentSpiderCorner && c !== creatureCorner);
    if (safe.length === 0) {
      return CORNERS.find((c) => c !== creatureCorner) || 'tl';
    }
    return safe[Math.floor(rng() * safe.length)];
  }

  return Object.freeze({
    CORNERS,
    getCornerCoordinates,
    assignCorners,
    pickSafeSpiderCorner,
  });
});
