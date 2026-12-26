/**
 * GemStreak Spider — Anchor Selection, Scoring & Recovery Manager.
 *
 * Selects realistic corner/margin nesting clusters from scanned DOM anchors,
 * avoids central coding/stats regions, validates persisted anchors after reloads,
 * and replaces disappeared anchors gracefully with zero DOM element references.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderAnchorManager = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function dist(a, b) {
    return Math.hypot((a.x || 0) - (b.x || 0), (a.y || 0) - (b.y || 0));
  }

  function isInMargin(pt, vw, vh) {
    return pt.x <= vw * 0.24 || pt.x >= vw * 0.76 || pt.y <= Math.min(120, vh * 0.17) || pt.y >= vh - Math.min(120, vh * 0.18);
  }

  /**
   * Define 4 natural web-building corner sectors that stay unobtrusive around LeetCode UI.
   */
  function getCornerSectors(vw, vh, compact = false) {
    if (compact) {
      const r = Math.min(vw, vh) * 0.38;
      return [
        { id: 'preview', cx: vw * 0.5, cy: vh * 0.5, radius: r, side: 'center' },
      ];
    }
    const r = clamp(Math.min(vw * 0.12, vh * 0.17), 70, 128);
    return [
      { id: 'tr', cx: vw - r - 12, cy: Math.min(Math.max(120, r + 62), vh * 0.32), radius: r, side: 'right' },
      { id: 'br', cx: vw - r - 12, cy: vh - r - 18, radius: r, side: 'right' },
      { id: 'tl', cx: r + 12, cy: Math.min(Math.max(120, r + 62), vh * 0.32), radius: r, side: 'left' },
      { id: 'bl', cx: r + 12, cy: vh - r - 18, radius: r, side: 'left' },
    ];
  }

  /**
   * Build a cluster of 5-6 surrounding anchor points around a target nesting sector,
   * snapping to real nearby DOM anchors when available and filling gaps with safe margin edges.
   */
  function selectNestCluster(env, options = {}) {
    const rng = options.rng || Math.random;
    const vw = (env && env.vw) || 1280;
    const vh = (env && env.vh) || 720;
    const compact = Boolean(options.compact);
    const avoidPos = options.avoidPos || null;
    const avoidSectorId = options.avoidSectorId || null;

    const sectors = getCornerSectors(vw, vh, compact);
    let pool = sectors;
    if (avoidSectorId && sectors.length > 1) {
      pool = sectors.filter((s) => s.id !== avoidSectorId);
    }
    if (avoidPos && pool.length > 1) {
      const far = pool.filter((s) => Math.hypot(s.cx - avoidPos.x, s.cy - avoidPos.y) > Math.min(vw, vh) * 0.32);
      if (far.length > 0) pool = far;
    }

    const sector = pool[Math.floor(rng() * pool.length)] || sectors[0];
    const domAnchors = (env && Array.isArray(env.anchors)) ? env.anchors : [];

    // Prefer nearby margin-safe real DOM corners
    const nearby = domAnchors
      .filter((a) => isInMargin(a, vw, vh) && Math.hypot(a.x - sector.cx, a.y - sector.cy) < sector.radius * 1.9)
      .sort((a, b) => (b.score || 0) - (a.score || 0));

    const count = 6;
    const anchors = [];
    for (let i = 0; i < count; i++) {
      const baseAngle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.24;
      const targetR = sector.radius * (0.9 + rng() * 0.24);
      const idealX = clamp(sector.cx + Math.cos(baseAngle) * targetR, 6, vw - 6);
      const idealY = clamp(sector.cy + Math.sin(baseAngle) * targetR, 6, vh - 6);

      // Snap to an unused real DOM anchor if reasonably close
      const match = nearby.find(
        (cand) =>
          Math.hypot(cand.x - idealX, cand.y - idealY) < sector.radius * 0.48 &&
          !anchors.some((ex) => dist(ex, cand) < 22)
      );

      if (match) {
        anchors.push({
          id: match.id,
          x: match.x,
          y: match.y,
          nx: Number((match.x / vw).toFixed(4)),
          ny: Number((match.y / vh).toFixed(4)),
          kind: match.kind || 'dom_corner',
          descriptor: match.descriptor || 'dom',
          valid: true,
        });
      } else {
        anchors.push({
          id: `edge_${sector.id}_${i}`,
          x: idealX,
          y: idealY,
          nx: Number((idealX / vw).toFixed(4)),
          ny: Number((idealY / vh).toFixed(4)),
          kind: 'virtual_edge',
          descriptor: `margin:${sector.id}:${i}`,
          valid: true,
        });
      }
    }

    return {
      sectorId: sector.id,
      cx: sector.cx,
      cy: sector.cy,
      nx: Number((sector.cx / vw).toFixed(4)),
      ny: Number((sector.cy / vh).toFixed(4)),
      radius: sector.radius,
      anchors,
    };
  }

  /**
   * Re-project persisted normalized anchor coordinates onto the current viewport.
   * Marks missing/out-of-bounds anchors and replaces them gracefully.
   */
  function revalidateCluster(cluster, env) {
    if (!cluster || !Array.isArray(cluster.anchors) || cluster.anchors.length === 0) {
      return null;
    }
    const vw = (env && env.vw) || 1280;
    const vh = (env && env.vh) || 720;
    const cx = clamp(typeof cluster.nx === 'number' ? cluster.nx * vw : cluster.cx || vw * 0.85, 48, vw - 48);
    const cy = clamp(typeof cluster.ny === 'number' ? cluster.ny * vh : cluster.cy || vh * 0.25, 48, vh - 48);
    const radius = clamp(Number(cluster.radius || Math.min(vw * 0.12, vh * 0.17)), 32, 140);

    const updatedAnchors = cluster.anchors.map((a, idx) => {
      let x = clamp(typeof a.nx === 'number' ? a.nx * vw : a.x, 6, vw - 6);
      let y = clamp(typeof a.ny === 'number' ? a.ny * vh : a.y, 6, vh - 6);
      let replaced = false;
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        const angle = (idx / cluster.anchors.length) * Math.PI * 2;
        x = clamp(cx + Math.cos(angle) * radius, 6, vw - 6);
        y = clamp(cy + Math.sin(angle) * radius, 6, vh - 6);
        replaced = true;
      }
      return {
        ...a,
        x,
        y,
        nx: Number((x / vw).toFixed(4)),
        ny: Number((y / vh).toFixed(4)),
        valid: !replaced,
        replaced,
      };
    });

    return {
      ...cluster,
      cx,
      cy,
      radius,
      anchors: updatedAnchors,
    };
  }

  return Object.freeze({
    getCornerSectors,
    selectNestCluster,
    revalidateCluster,
  });
});
