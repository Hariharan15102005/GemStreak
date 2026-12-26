/**
 * GemStreak Spider — Elapsed-Time 10-Minute (600s) Procedural Nest Builder.
 *
 * Construction uses REAL elapsed milliseconds (not frame counts!), so browser
 * throttling, inactive tabs, SPA navigation, and page refreshes never corrupt
 * the 10-minute timeline.
 *
 * Exact Timeline (normal mode = 600,000 ms; compact preview = optional fastScale):
 *   0 –  60s: Exploration, anchor scouting & surface testing (no final silk yet)
 *  60 – 120s: Outer framework & first silk anchor threads
 * 120 – 240s: Main structural anchor connections
 * 240 – 360s: Radial supporting threads (hub -> outer anchors)
 * 360 – 480s: Progressive spiral capture threads & visible intersections
 * 480 – 540s: Reinforcing weak/missing connections & inspection
 * 540 – 600s: Final adjustments & settling into the completed nest
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderWebBuilder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FULL_BUILD_DURATION_MS = 600 * 1000; // 10 real minutes

  const PHASES = Object.freeze([
    Object.freeze({ id: 'EXPLORE', startSec: 0, endSec: 60 }),
    Object.freeze({ id: 'OUTER_FRAME', startSec: 60, endSec: 120 }),
    Object.freeze({ id: 'MAIN_ANCHORS', startSec: 120, endSec: 240 }),
    Object.freeze({ id: 'RADIALS', startSec: 240, endSec: 360 }),
    Object.freeze({ id: 'SPIRALS', startSec: 360, endSec: 480 }),
    Object.freeze({ id: 'REINFORCE', startSec: 480, endSec: 540 }),
    Object.freeze({ id: 'FINALIZE', startSec: 540, endSec: 600 }),
  ]);

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function makeId(prefix, idx) {
    return `${prefix}_${idx}`;
  }

  function getPhaseForElapsed(elapsedMs, durationMs = FULL_BUILD_DURATION_MS) {
    const scaledSec = (clamp(elapsedMs, 0, durationMs) / Math.max(1, durationMs)) * 600;
    for (const p of PHASES) {
      if (scaledSec < p.endSec) return p.id;
    }
    return 'COMPLETE';
  }

  /**
   * Generate a full serializable procedural nest blueprint with scheduled build
   * windows matching the 10-minute timeline (zero instant generation!).
   */
  function createNestBlueprint(cluster, options = {}) {
    const rng = options.rng || Math.random;
    const durationMs = Math.max(1000, Number(options.durationMs || FULL_BUILD_DURATION_MS));
    const nestId = options.nestId || `nest_${Date.now()}_${Math.floor(rng() * 10000)}`;
    const cx = cluster.cx;
    const cy = cluster.cy;
    const radius = Math.max(30, Number(cluster.radius || 90));
    const pts = cluster.anchors || [];
    const threads = [];

    const ms = (sec) => Math.round((sec / 600) * durationMs);

    // 1. OUTER_FRAME (60s -> 120s): first perimeter silk strands
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const startMs = ms(60 + (i / pts.length) * 56);
      const endMs = ms(60 + ((i + 1) / pts.length) * 58);
      threads.push({
        id: makeId('frame', i),
        type: 'frame',
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        sag: Number((1.8 + rng() * 4.2).toFixed(2)),
        startMs,
        endMs,
        built: false,
        progress: 0,
        vibration: 0,
        damaged: false,
      });
    }

    // 2. MAIN_ANCHORS (120s -> 240s): cross-bracing structural anchor lines through near-hub
    const crossCount = Math.min(4, Math.floor(pts.length / 2) + 1);
    for (let i = 0; i < crossCount; i++) {
      const a = pts[i % pts.length];
      const b = pts[(i + Math.floor(pts.length / 2)) % pts.length];
      const startMs = ms(120 + (i / crossCount) * 112);
      const endMs = ms(120 + ((i + 1) / crossCount) * 116);
      threads.push({
        id: makeId('anchor', i),
        type: 'anchor',
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        sag: Number((1.2 + rng() * 2.8).toFixed(2)),
        startMs,
        endMs,
        built: false,
        progress: 0,
        vibration: 0,
        damaged: false,
      });
    }

    // 3. RADIALS (240s -> 360s): 12 jittered radial spokes connecting hub -> outer frame
    const spokeCount = 12;
    const spokeAngles = [];
    for (let i = 0; i < spokeCount; i++) {
      spokeAngles.push((i / spokeCount) * Math.PI * 2 + (rng() - 0.5) * 0.16);
    }
    spokeAngles.sort((a, b) => a - b);

    const radialTips = spokeAngles.map((angle) => {
      const r = radius * (0.86 + rng() * 0.18);
      return { angle, r, x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
    });

    radialTips.forEach((tip, i) => {
      const startMs = ms(240 + (i / spokeCount) * 112);
      const endMs = ms(240 + ((i + 1) / spokeCount) * 118);
      threads.push({
        id: makeId('radial', i),
        type: 'radial',
        x1: cx,
        y1: cy,
        x2: tip.x,
        y2: tip.y,
        sag: Number(((rng() - 0.3) * 1.9).toFixed(2)),
        startMs,
        endMs,
        built: false,
        progress: 0,
        vibration: 0,
        damaged: false,
      });
    });

    // 4. SPIRALS (360s -> 480s): 6 progressive hand-spun capture rings with visible intersections
    const ringCount = 6;
    const spiralSegments = [];
    let prev = null;
    for (let r = 1; r <= ringCount; r++) {
      const baseFrac = 0.15 + (r / (ringCount + 0.6)) * 0.78;
      for (let s = 0; s < spokeCount; s++) {
        const tip = radialTips[s];
        const frac = clamp(baseFrac + (rng() - 0.5) * 0.045 + (s / spokeCount) * (0.55 / ringCount), 0.12, 0.96);
        const cur = {
          x: cx + Math.cos(tip.angle) * tip.r * frac,
          y: cy + Math.sin(tip.angle) * tip.r * frac,
        };
        if (prev && rng() > 0.03) {
          spiralSegments.push({ x1: prev.x, y1: prev.y, x2: cur.x, y2: cur.y, ring: r });
        }
        prev = cur;
      }
    }
    spiralSegments.forEach((seg, i) => {
      const startMs = ms(360 + (i / spiralSegments.length) * 116);
      const endMs = ms(360 + ((i + 1) / spiralSegments.length) * 119);
      threads.push({
        id: makeId('spiral', i),
        type: 'spiral',
        x1: seg.x1,
        y1: seg.y1,
        x2: seg.x2,
        y2: seg.y2,
        sag: Number((1.2 + rng() * 2.4).toFixed(2)),
        startMs,
        endMs,
        built: false,
        progress: 0,
        vibration: 0,
        damaged: false,
      });
    });

    // 5. REINFORCE (480s -> 540s): extra strengthening strands near outer corners & hub
    const reinforceCount = Math.min(6, pts.length);
    for (let i = 0; i < reinforceCount; i++) {
      const tip = radialTips[(i * 2) % radialTips.length];
      const anchor = pts[i % pts.length];
      const startMs = ms(480 + (i / reinforceCount) * 56);
      const endMs = ms(480 + ((i + 1) / reinforceCount) * 58);
      threads.push({
        id: makeId('reinforce', i),
        type: 'reinforce',
        x1: tip.x,
        y1: tip.y,
        x2: anchor.x,
        y2: anchor.y,
        sag: Number((1.0 + rng() * 1.8).toFixed(2)),
        startMs,
        endMs,
        built: false,
        progress: 0,
        vibration: 0,
        damaged: false,
      });
    }

    // 6. FINALIZE (540s -> 600s): subtle inner hub stabilizer ring
    const hubRing = 6;
    for (let i = 0; i < hubRing; i++) {
      const a1 = (i / hubRing) * Math.PI * 2;
      const a2 = ((i + 1) / hubRing) * Math.PI * 2;
      const hr = radius * 0.11;
      const startMs = ms(540 + (i / hubRing) * 54);
      const endMs = ms(540 + ((i + 1) / hubRing) * 58);
      threads.push({
        id: makeId('hub', i),
        type: 'hub',
        x1: cx + Math.cos(a1) * hr,
        y1: cy + Math.sin(a1) * hr,
        x2: cx + Math.cos(a2) * hr,
        y2: cy + Math.sin(a2) * hr,
        sag: 0.4,
        startMs,
        endMs,
        built: false,
        progress: 0,
        vibration: 0,
        damaged: false,
      });
    }

    return {
      nestId,
      createdAt: Date.now(),
      durationMs,
      elapsedMs: 0,
      phase: 'EXPLORE',
      progressPct: 0,
      complete: false,
      abandoned: false,
      alpha: 1,
      cluster,
      threads,
    };
  }

  /**
   * Advance nest construction strictly using elapsed milliseconds.
   * Returns `{ activeThread, spiderTarget, newlyCompleted, phase }`.
   */
  function advanceNest(nest, dtMs) {
    if (!nest) return { activeThread: null, spiderTarget: null, newlyCompleted: false, phase: 'EXPLORE' };
    const safeDt = Math.max(0, Number(dtMs || 0));
    if (!nest.complete) {
      nest.elapsedMs = Math.min(nest.durationMs, nest.elapsedMs + safeDt);
    }

    let activeThread = null;
    let builtCount = 0;
    let spiderTarget = { x: nest.cluster.cx, y: nest.cluster.cy };

    for (const th of nest.threads) {
      if (th.vibration > 0) {
        th.vibration = Math.max(0, th.vibration - safeDt * 0.0014);
      }
      if (nest.elapsedMs >= th.endMs) {
        if (!th.built) {
          th.built = true;
          th.progress = 1;
          th.vibration = 0.55;
        }
        builtCount += 1;
      } else if (nest.elapsedMs > th.startMs) {
        th.progress = clamp((nest.elapsedMs - th.startMs) / Math.max(1, th.endMs - th.startMs), 0, 1);
        activeThread = th;
        spiderTarget = {
          x: lerp(th.x1, th.x2, th.progress),
          y: lerp(th.y1, th.y2, th.progress),
        };
      } else {
        th.progress = 0;
      }
    }

    const wasComplete = nest.complete;
    nest.phase = getPhaseForElapsed(nest.elapsedMs, nest.durationMs);
    nest.progressPct = Math.round((nest.elapsedMs / Math.max(1, nest.durationMs)) * 100);
    nest.complete = nest.elapsedMs >= nest.durationMs;

    // Between active threads (e.g., first 60s exploration or short pause), guide spider toward upcoming anchor
    if (!activeThread && !nest.complete) {
      const nextUnbuilt = nest.threads.find((t) => !t.built);
      if (nextUnbuilt) {
        spiderTarget = { x: nextUnbuilt.x1, y: nextUnbuilt.y1 };
      }
    }

    return {
      activeThread,
      spiderTarget,
      builtCount,
      totalThreads: nest.threads.length,
      newlyCompleted: !wasComplete && nest.complete,
      phase: nest.phase,
    };
  }

  /**
   * Rescale a persisted nest's thread endpoints cleanly when viewport size changes.
   */
  function rescaleNest(nest, nextCluster) {
    if (!nest || !nextCluster || !nest.cluster) return nest;
    const oldCx = nest.cluster.cx || nextCluster.cx;
    const oldCy = nest.cluster.cy || nextCluster.cy;
    const oldR = Math.max(1, nest.cluster.radius || nextCluster.radius);
    const ratio = nextCluster.radius / oldR;

    const mapPt = (x, y) => ({
      x: nextCluster.cx + (x - oldCx) * ratio,
      y: nextCluster.cy + (y - oldCy) * ratio,
    });

    for (const th of nest.threads) {
      const p1 = mapPt(th.x1, th.y1);
      const p2 = mapPt(th.x2, th.y2);
      th.x1 = p1.x;
      th.y1 = p1.y;
      th.x2 = p2.x;
      th.y2 = p2.y;
    }
    nest.cluster = nextCluster;
    return nest;
  }

  return Object.freeze({
    FULL_BUILD_DURATION_MS,
    PHASES,
    getPhaseForElapsed,
    createNestBlueprint,
    advanceNest,
    rescaleNest,
  });
});
