/**
 * GemStreak — Level 3 Living Spider & Procedural Web-Building Engine.
 *
 * Driven purely by `creature.specialEngine === 'web_weaver'` (zero hardcoded
 * creature IDs or names).
 *
 * Capabilities:
 * - Procedural organic web construction in progressive phases:
 *     SEARCHING -> TRAVELING -> FRAME -> RADIALS -> SPIRAL -> LINGER <-> REPAIR
 * - Click / touch / keyboard reaction:
 *     REACTING -> silk safety line drop/swing/crawl/climb -> new safe anchor -> brand-new web
 * - Realistic articulated spider anatomy (Canvas 2D high-DPI):
 *     - 8 independently articulated 2-bone IK legs with alternating tetrapod gait
 *     - Fine sensory hairs (setae) across femurs, tibias, and abdomen rim
 *     - Sculpted textured teardrop abdomen (opisthosoma) with mythic dorsal mark & spinnerets
 *     - Distinct sculpted cephalothorax (prosoma) with carapace groove
 *     - Dual animated pedipalps and curved fangs (chelicerae)
 *     - 8 small reflective eyes arranged in two realistic rows
 * - Non-blocking transparent viewport overlay on LeetCode profile pages
 *   (strictly confined to safe margin spaces; never blocks stats, heatmaps, buttons, or scrolling).
 * - Compact showroom preview mode inside the extension popup.
 * - Full idempotent lifecycle teardown (`destroy()`).
 */
(function (root, factory) {
  let bioMod = null;
  if (typeof module !== 'undefined' && module.exports) {
    bioMod = require('./biomechanics.js');
  } else if (root.GemStreak && root.GemStreak.biomechanics) {
    bioMod = root.GemStreak.biomechanics;
  }
  const api = factory(bioMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (bioMod) {
  'use strict';

  const OVERLAY_ID = 'gemstreak-spider-overlay';
  const HIT_ID = 'gemstreak-spider-hit';

  const STATES = Object.freeze({
    SEARCHING: 'SEARCHING',
    TRAVELING: 'TRAVELING',
    FRAME: 'FRAME',
    RADIALS: 'RADIALS',
    SPIRAL: 'SPIRAL',
    LINGER: 'LINGER',
    REPAIR: 'REPAIR',
    REACTING: 'REACTING',
  });

  const TRAVEL_MODES = Object.freeze(['crawl', 'rappel', 'swing', 'climb']);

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

  /**
   * Pure 2-bone IK fallback so tests run cleanly even if biomechanics isn't injected.
   */
  function solveIK(rootPt, targetPt, len1, len2, bendDir = 1) {
    if (bioMod && typeof bioMod.solveTwoBoneIK === 'function') {
      return bioMod.solveTwoBoneIK(rootPt, targetPt, len1, len2, bendDir);
    }
    const dx = targetPt.x - rootPt.x;
    const dy = targetPt.y - rootPt.y;
    const dist = Math.max(0.001, Math.min(len1 + len2 - 0.001, Math.hypot(dx, dy)));
    const baseAngle = Math.atan2(dy, dx);
    const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const jointAngle = baseAngle + bendDir * Math.acos(cosA);
    return {
      root: rootPt,
      joint: { x: rootPt.x + Math.cos(jointAngle) * len1, y: rootPt.y + Math.sin(jointAngle) * len1 },
      end: targetPt,
    };
  }

  /**
   * Compute safe margin-only web anchor regions inside a viewport so webs never
   * obstruct LeetCode's central profile stats, heatmap, submissions, or nav bar.
   */
  function computeSafeWebZones(vw, vh, mode = 'viewport') {
    if (mode === 'preview') {
      const cx = vw * 0.5;
      const cy = vh * 0.5;
      const r = Math.min(vw, vh) * 0.37;
      return [
        { id: 'preview-center', cx, cy, radius: r, anchorTop: { x: cx - r * 0.25, y: 2 } },
      ];
    }

    const w = Math.max(320, Number(vw || 1280));
    const h = Math.max(400, Number(vh || 720));
    // Generous left/right margin corners clear of LeetCode's centered container (~980-1120px).
    const rBig = clamp(Math.min(w * 0.11, h * 0.16), 62, 118);
    const rMid = clamp(rBig * 0.86, 54, 102);

    return [
      { id: 'tl-margin', cx: rBig + 14, cy: Math.max(122, rBig + 72), radius: rBig, anchorTop: { x: rBig * 0.4, y: 58 } },
      { id: 'tr-margin', cx: w - rBig - 14, cy: Math.max(122, rBig + 72), radius: rBig, anchorTop: { x: w - rBig * 0.4, y: 58 } },
      { id: 'ml-margin', cx: rMid + 12, cy: h * 0.52, radius: rMid, anchorTop: { x: 8, y: h * 0.32 } },
      { id: 'mr-margin', cx: w - rMid - 12, cy: h * 0.52, radius: rMid, anchorTop: { x: w - 8, y: h * 0.32 } },
      { id: 'bl-margin', cx: rBig + 16, cy: h - rBig - 22, radius: rBig, anchorTop: { x: 12, y: h - rBig * 1.9 } },
      { id: 'br-margin', cx: w - rBig - 16, cy: h - rBig - 22, radius: rBig, anchorTop: { x: w - 12, y: h - rBig * 1.9 } },
    ];
  }

  /**
   * Generate a naturally irregular, organic procedural spider web plan with
   * progressive frame -> radial spokes -> irregular spiral capture threads.
   */
  function createWebPlan(zone, rng = Math.random) {
    const cx = zone.cx + (rng() - 0.5) * zone.radius * 0.14;
    const cy = zone.cy + (rng() - 0.5) * zone.radius * 0.14;
    const radius = Math.max(28, Number(zone.radius || 76));

    // 1. Irregular outer supporting frame (5-6 anchor points with organic wobble)
    const frameCount = 5 + Math.floor(rng() * 2);
    const framePts = [];
    for (let i = 0; i < frameCount; i++) {
      const a = (i / frameCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
      const dist = radius * (0.94 + rng() * 0.22);
      framePts.push({ x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist });
    }

    const frameStrands = [];
    // Anchor silk lines tethering the frame to edge anchor points
    const topAnchor = zone.anchorTop || { x: cx, y: Math.max(0, cy - radius * 1.35) };
    frameStrands.push({ x1: topAnchor.x, y1: topAnchor.y, x2: framePts[0].x, y2: framePts[0].y, sag: 2.2, type: 'anchor', vibration: 0 });
    for (let i = 0; i < frameCount; i++) {
      const p1 = framePts[i];
      const p2 = framePts[(i + 1) % frameCount];
      frameStrands.push({
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        sag: 2 + rng() * 4.5,
        type: 'frame',
        vibration: 0,
      });
    }

    // 2. Radial spokes (10-14 irregular spokes radiating from off-center hub)
    const spokeCount = 10 + Math.floor(rng() * 5);
    const spokeAngles = [];
    for (let i = 0; i < spokeCount; i++) {
      spokeAngles.push((i / spokeCount) * Math.PI * 2 + (rng() - 0.5) * 0.19);
    }
    spokeAngles.sort((a, b) => a - b);

    const radialTips = spokeAngles.map((a) => {
      const dist = radius * (0.82 + rng() * 0.24);
      return { angle: a, dist, x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist };
    });

    const radialStrands = radialTips.map((tip) => ({
      x1: cx,
      y1: cy,
      x2: tip.x,
      y2: tip.y,
      sag: (rng() - 0.3) * 2.2,
      type: 'radial',
      vibration: 0,
    }));

    // 3. Irregular logarithmic/Archimedean capture spiral strands
    const rings = 5 + Math.floor(rng() * 3);
    const spiralStrands = [];
    let prevPt = null;
    for (let r = 1; r <= rings; r++) {
      const baseFrac = 0.16 + (r / (rings + 0.5)) * 0.74;
      for (let s = 0; s < spokeCount; s++) {
        const tip = radialTips[s];
        const frac = clamp(baseFrac + (rng() - 0.5) * 0.055 + (s / spokeCount) * (0.6 / rings), 0.12, 0.96);
        const curPt = {
          x: cx + Math.cos(tip.angle) * tip.dist * frac,
          y: cy + Math.sin(tip.angle) * tip.dist * frac,
        };
        if (prevPt) {
          // Occasional natural micro-gap for organic realism
          if (rng() > 0.04) {
            spiralStrands.push({
              x1: prevPt.x,
              y1: prevPt.y,
              x2: curPt.x,
              y2: curPt.y,
              sag: 1.4 + rng() * 3.1,
              type: 'spiral',
              vibration: 0,
            });
          }
        }
        prevPt = curPt;
      }
    }

    return {
      zoneId: zone.id,
      cx,
      cy,
      radius,
      topAnchor,
      frameStrands,
      radialStrands,
      spiralStrands,
      extraStrands: [],
      builtFrame: 0,
      builtRadials: 0,
      builtSpiral: 0,
      strandProgress: 0,
      alpha: 1,
      fading: false,
    };
  }

  function makeSilkGradient(ctx, x1, y1, x2, y2, alpha) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, `rgba(226, 232, 240, ${alpha * 0.65})`);
    g.addColorStop(0.5, `rgba(248, 250, 252, ${alpha})`);
    g.addColorStop(1, `rgba(191, 219, 254, ${alpha * 0.62})`);
    return g;
  }

  function drawStrand(ctx, s, time, alphaScale, breeze = 1) {
    if (!s || alphaScale <= 0.02) return;
    const progress = s.partial !== undefined ? clamp(s.partial, 0, 1) : 1;
    if (progress <= 0.01) return;

    const ex = lerp(s.x1, s.x2, progress);
    const ey = lerp(s.y1, s.y2, progress);
    const mx = (s.x1 + ex) * 0.5;
    const my = (s.y1 + ey) * 0.5;
    const sway = Math.sin(time * 1.45 + (s.x1 + s.y1) * 0.04) * 1.15 * breeze;
    const vib = s.vibration > 0.01 ? Math.sin(time * 34) * s.vibration * 3.8 : 0;
    const baseAlpha = (s.type === 'spiral' ? 0.34 : s.type === 'radial' ? 0.44 : 0.5) * alphaScale;

    ctx.save();
    // Subtle dark micro-shadow underneath silk for legibility over bright or dark areas
    ctx.strokeStyle = `rgba(0, 0, 0, ${baseAlpha * 0.4})`;
    ctx.lineWidth = s.type === 'frame' || s.type === 'anchor' ? 1.5 : 1.05;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1 + 0.7);
    ctx.quadraticCurveTo(mx + sway * 0.4, my + (s.sag + vib) * progress + 0.7, ex, ey + 0.7);
    ctx.stroke();

    // Primary translucent silver-white silk strand
    ctx.strokeStyle = makeSilkGradient(ctx, s.x1, s.y1, ex, ey, baseAlpha);
    ctx.lineWidth = s.type === 'frame' || s.type === 'anchor' ? 0.95 : s.type === 'radial' ? 0.78 : 0.62;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.quadraticCurveTo(mx + sway * 0.4, my + (s.sag + vib) * progress, ex, ey);
    ctx.stroke();
    ctx.restore();
  }

  function drawWeb(ctx, web, time, breeze = 1) {
    if (!web || web.alpha <= 0.01) return;
    const drawSlice = (list, count, partial) => {
      for (let i = 0; i < Math.min(list.length, count); i++) {
        drawStrand(ctx, list[i], time, web.alpha, breeze);
      }
      if (count < list.length && partial > 0.01) {
        drawStrand(ctx, { ...list[count], partial }, time, web.alpha, breeze);
      }
    };

    drawSlice(web.frameStrands, web.builtFrame, web.activeType === 'frame' ? web.strandProgress : 0);
    drawSlice(web.radialStrands, web.builtRadials, web.activeType === 'radial' ? web.strandProgress : 0);
    drawSlice(web.spiralStrands, web.builtSpiral, web.activeType === 'spiral' ? web.strandProgress : 0);
    for (const s of web.extraStrands) drawStrand(ctx, s, time, web.alpha, breeze);

    // Subtle anchor node dew/attachment dots
    if (web.builtFrame > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(226, 232, 240, ${0.42 * web.alpha})`;
      for (let i = 0; i < Math.min(web.frameStrands.length, web.builtFrame); i++) {
        const fs = web.frameStrands[i];
        ctx.beginPath();
        ctx.arc(fs.x2, fs.y2, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * Draw a realistic, articulated 8-legged living spider with IK joints, setae hairs,
   * sculpted mottled abdomen, cephalothorax, fangs, pedipalps, and 8 reflective eyes.
   */
  function drawSpider(ctx, spider, time, opts = {}) {
    const scale = opts.scale || 1;
    const isPreview = Boolean(opts.isPreview);
    const bodyScale = scale * (isPreview ? 0.92 : 1.0);

    ctx.save();
    ctx.translate(spider.x, spider.y);
    ctx.rotate(spider.angle);

    // Subtle grounded contact shadow beneath body (NO round glow halo!)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 4 * bodyScale, 13 * bodyScale, 8 * bodyScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 8 independently articulated 2-bone IK legs (L1..L4 on left, R1..R4 on right)
    const legSpecs = [
      { side: -1, idx: 0, rx: -3.2, ry: 4.5, tx: -17, ty: 15, l1: 11.5, l2: 14.5, bend: -1 },
      { side: -1, idx: 1, rx: -4.2, ry: 1.5, tx: -20, ty: 4, l1: 10.5, l2: 13.0, bend: -1 },
      { side: -1, idx: 2, rx: -4.2, ry: -1.5, tx: -19, ty: -8, l1: 10.5, l2: 13.0, bend: 1 },
      { side: -1, idx: 3, rx: -3.2, ry: -4.2, tx: -16, ty: -18, l1: 12.0, l2: 15.0, bend: 1 },
      { side: 1, idx: 0, rx: 3.2, ry: 4.5, tx: 17, ty: 15, l1: 11.5, l2: 14.5, bend: 1 },
      { side: 1, idx: 1, rx: 4.2, ry: 1.5, tx: 20, ty: 4, l1: 10.5, l2: 13.0, bend: 1 },
      { side: 1, idx: 2, rx: 4.2, ry: -1.5, tx: 19, ty: -8, l1: 10.5, l2: 13.0, bend: -1 },
      { side: 1, idx: 3, rx: 3.2, ry: -4.2, tx: 16, ty: -18, l1: 12.0, l2: 15.0, bend: -1 },
    ];

    const walking = spider.speed > 4;
    const startled = spider.reactTimer > 0;
    const hanging = spider.hanging || spider.travelMode === 'rappel' || spider.travelMode === 'swing';

    for (const lg of legSpecs) {
      // Tetrapod alternating gait phase
      const group = (lg.idx + (lg.side === 1 ? 1 : 0)) % 2;
      const phase = time * (walking ? 16 : 1.7) + group * Math.PI + lg.idx * 0.48;
      const stepAmp = walking ? 4.4 : 0.9;
      const tuck = hanging ? 0.8 : 1.0;
      const raiseFront = startled && lg.idx === 0 ? 1 : 0;

      const rootPt = { x: lg.rx * bodyScale, y: lg.ry * bodyScale };
      const targetPt = {
        x: (lg.tx * tuck + Math.sin(phase) * (walking ? 1.8 : 0.65) + raiseFront * lg.side * 3) * bodyScale,
        y: (lg.ty * tuck + Math.cos(phase) * stepAmp + raiseFront * 6.5) * bodyScale,
      };
      const ik = solveIK(rootPt, targetPt, lg.l1 * bodyScale, lg.l2 * bodyScale, lg.bend);

      // Femur (thick muscular proximal segment)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#181C26';
      ctx.lineWidth = Math.max(1.8, 3.0 * bodyScale);
      ctx.beginPath();
      ctx.moveTo(ik.root.x, ik.root.y);
      ctx.lineTo(ik.joint.x, ik.joint.y);
      ctx.stroke();
      // Subtle chitin highlight on femur
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
      ctx.lineWidth = Math.max(0.5, 0.85 * bodyScale);
      ctx.beginPath();
      ctx.moveTo(ik.root.x, ik.root.y - 0.5);
      ctx.lineTo(ik.joint.x, ik.joint.y - 0.5);
      ctx.stroke();

      // Patella-tibia & tarsus (tapered slender distal segment)
      ctx.strokeStyle = '#0F131B';
      ctx.lineWidth = Math.max(1.1, 1.85 * bodyScale);
      ctx.beginPath();
      ctx.moveTo(ik.joint.x, ik.joint.y);
      ctx.lineTo(ik.end.x, ik.end.y);
      ctx.stroke();

      // Joint cap
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(ik.joint.x, ik.joint.y, Math.max(0.9, 1.35 * bodyScale), 0, Math.PI * 2);
      ctx.fill();

      // Fine sensory hairs (setae) along femur & tibia
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.36)';
      ctx.lineWidth = 0.55;
      for (const frac of [0.35, 0.65]) {
        const hx = lerp(ik.root.x, ik.joint.x, frac);
        const hy = lerp(ik.root.y, ik.joint.y, frac);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + lg.side * 2.1 * bodyScale, hy - 1.2 * bodyScale);
        ctx.stroke();

        const tx = lerp(ik.joint.x, ik.end.x, frac);
        const ty = lerp(ik.joint.y, ik.end.y, frac);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + lg.side * 1.8 * bodyScale, ty + 1.0 * bodyScale);
        ctx.stroke();
      }
    }

    // Teardrop sculpted abdomen (opisthosoma) facing rear (-Y)
    ctx.save();
    const abdGrad = ctx.createRadialGradient(-2.5 * bodyScale, -10.5 * bodyScale, 1, 0, -8.5 * bodyScale, 11 * bodyScale);
    abdGrad.addColorStop(0, '#475569');
    abdGrad.addColorStop(0.45, '#1E2430');
    abdGrad.addColorStop(1, '#090B10');
    ctx.fillStyle = abdGrad;
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.38)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -1.5 * bodyScale);
    ctx.bezierCurveTo(7.5 * bodyScale, -2.5 * bodyScale, 9.2 * bodyScale, -11 * bodyScale, 5.2 * bodyScale, -16 * bodyScale);
    ctx.quadraticCurveTo(0, -19 * bodyScale, -5.2 * bodyScale, -16 * bodyScale);
    ctx.bezierCurveTo(-9.2 * bodyScale, -11 * bodyScale, -7.5 * bodyScale, -2.5 * bodyScale, 0, -1.5 * bodyScale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle dorsal mythic hourglass / chevron chitin marking (realistic orb-weaver feel)
    ctx.fillStyle = 'rgba(203, 213, 225, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, -14.5 * bodyScale);
    ctx.lineTo(2.4 * bodyScale, -11 * bodyScale);
    ctx.lineTo(0, -8.5 * bodyScale);
    ctx.lineTo(-2.4 * bodyScale, -11 * bodyScale);
    ctx.closePath();
    ctx.fill();

    // Fine abdominal rim hairs
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
    ctx.lineWidth = 0.5;
    for (const a of [-2.4, -1.9, -1.2, -0.7, 0.7, 1.2, 1.9, 2.4]) {
      const bx = Math.sin(a) * 6.5 * bodyScale;
      const by = (-10 - Math.cos(a) * 5.2) * bodyScale;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.sin(a) * 2.2 * bodyScale, by - Math.cos(a) * 1.8 * bodyScale);
      ctx.stroke();
    }

    // Twin spinnerets at rear tip
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(-1.4 * bodyScale, -17.6 * bodyScale, 0.85 * bodyScale, 1.5 * bodyScale, -0.2, 0, Math.PI * 2);
    ctx.ellipse(1.4 * bodyScale, -17.6 * bodyScale, 0.85 * bodyScale, 1.5 * bodyScale, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Distinct sculpted cephalothorax (prosoma) facing forward (+Y)
    const cephGrad = ctx.createRadialGradient(-1.5 * bodyScale, 2.5 * bodyScale, 0.8, 0, 3 * bodyScale, 6.8 * bodyScale);
    cephGrad.addColorStop(0, '#525E72');
    cephGrad.addColorStop(0.55, '#1B202B');
    cephGrad.addColorStop(1, '#080A0F');
    ctx.fillStyle = cephGrad;
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 3.2 * bodyScale, 5.2 * bodyScale, 5.8 * bodyScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle carapace groove
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, 0.5 * bodyScale);
    ctx.lineTo(0, 4.6 * bodyScale);
    ctx.stroke();

    // Dual animated pedipalps (sensory feelers)
    const palpSwing = Math.sin(time * (startled ? 18 : 5.2)) * 1.4 * bodyScale;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1.0, 1.4 * bodyScale);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 2.4 * bodyScale, 7.6 * bodyScale);
      ctx.quadraticCurveTo(
        side * (4.4 * bodyScale) + palpSwing * side * 0.4,
        10.5 * bodyScale,
        side * (2.6 * bodyScale) - palpSwing * side * 0.3,
        12.4 * bodyScale
      );
      ctx.stroke();
    }

    // Curved fangs (chelicerae)
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 0.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 1.8 * bodyScale, 8.2 * bodyScale);
      ctx.quadraticCurveTo(side * 2.2 * bodyScale, 11.2 * bodyScale, side * 0.7 * bodyScale, 11.6 * bodyScale);
      ctx.lineTo(side * 0.5 * bodyScale, 8.6 * bodyScale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 8 small reflective eyes arranged in two realistic rows
    const eyes = [
      { x: -1.3, y: 7.4, r: 0.95 }, { x: 1.3, y: 7.4, r: 0.95 }, // Anterior medians (largest)
      { x: -2.8, y: 6.9, r: 0.62 }, { x: 2.8, y: 6.9, r: 0.62 }, // Anterior laterals
      { x: -2.0, y: 5.9, r: 0.56 }, { x: 2.0, y: 5.9, r: 0.56 }, // Posterior medians
      { x: -3.5, y: 5.7, r: 0.52 }, { x: 3.5, y: 5.7, r: 0.52 }, // Posterior laterals
    ];
    for (const e of eyes) {
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.arc(e.x * bodyScale, e.y * bodyScale, e.r * bodyScale, 0, Math.PI * 2);
      ctx.fill();
      // Moonlight pinpoint glint
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc((e.x - 0.25) * bodyScale, (e.y - 0.2) * bodyScale, Math.max(0.32, e.r * 0.36 * bodyScale), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Create a pure headless simulation controller (testable in Node.js with zero DOM).
   */
  function createSimulation(options = {}) {
    const rng = options.rng || Math.random;
    const mode = options.mode === 'preview' ? 'preview' : 'viewport';
    let vw = Math.max(100, Number(options.width || 1280));
    let vh = Math.max(100, Number(options.height || 720));
    let zones = computeSafeWebZones(vw, vh, mode);
    let currentZoneIdx = 0;

    let activeWeb = createWebPlan(zones[currentZoneIdx], rng);
    const fadingWebs = [];

    const spider = {
      x: zones[0].anchorTop.x,
      y: zones[0].anchorTop.y,
      vx: 0,
      vy: 0,
      angle: 0,
      targetX: activeWeb.cx,
      targetY: activeWeb.cy,
      speed: 0,
      state: STATES.TRAVELING,
      travelMode: mode === 'preview' ? 'rappel' : 'rappel',
      travelStart: { x: zones[0].anchorTop.x, y: zones[0].anchorTop.y },
      travelEnd: { x: activeWeb.frameStrands[0].x2, y: activeWeb.frameStrands[0].y2 },
      travelT: 0,
      travelDur: mode === 'preview' ? 0.9 : 1.55,
      swingAnchor: { x: activeWeb.topAnchor.x, y: activeWeb.topAnchor.y },
      hanging: false,
      dropBaseY: activeWeb.cy,
      dropDepth: 0,
      silkLine: null,
      pauseTimer: 0,
      reactTimer: 0,
      lingerTimer: 0,
      idleAction: 'scan',
      idleTimer: 1.8,
    };

    let elapsed = 0;
    let websCompleted = 0;
    let reactionsTriggered = 0;
    let lastTravelMode = spider.travelMode;

    function pickNextZone() {
      if (zones.length <= 1) return zones[0];
      const candidates = zones.filter((_, idx) => idx !== currentZoneIdx);
      const picked = candidates[Math.floor(rng() * candidates.length)];
      currentZoneIdx = zones.indexOf(picked);
      return picked;
    }

    function pickTravelMode() {
      const others = TRAVEL_MODES.filter((m) => m !== lastTravelMode);
      const next = others[Math.floor(rng() * others.length)] || 'rappel';
      lastTravelMode = next;
      return next;
    }

    function beginTravelTo(dest, forcedMode = null) {
      spider.travelMode = forcedMode || pickTravelMode();
      spider.travelStart = { x: spider.x, y: spider.y };
      spider.travelEnd = { x: dest.x, y: dest.y };
      spider.travelT = 0;
      const dist = Math.hypot(dest.x - spider.x, dest.y - spider.y);
      spider.travelDur = clamp(dist / (mode === 'preview' ? 62 : 165), 0.75, 2.8);
      spider.swingAnchor = {
        x: (spider.x + dest.x) * 0.5,
        y: Math.max(0, Math.min(spider.y, dest.y) - Math.max(40, dist * 0.35)),
      };
      spider.state = STATES.TRAVELING;
      spider.hanging = spider.travelMode === 'rappel' || spider.travelMode === 'swing';
    }

    function getActiveStrandList() {
      if (activeWeb.builtFrame < activeWeb.frameStrands.length) {
        return { list: activeWeb.frameStrands, idx: activeWeb.builtFrame, type: 'frame' };
      }
      if (activeWeb.builtRadials < activeWeb.radialStrands.length) {
        return { list: activeWeb.radialStrands, idx: activeWeb.builtRadials, type: 'radial' };
      }
      if (activeWeb.builtSpiral < activeWeb.spiralStrands.length) {
        return { list: activeWeb.spiralStrands, idx: activeWeb.builtSpiral, type: 'spiral' };
      }
      return null;
    }

    function triggerReaction() {
      reactionsTriggered += 1;
      // Fade out previous web gracefully — never leave clutter!
      if (activeWeb) {
        activeWeb.fading = true;
        fadingWebs.push(activeWeb);
        if (fadingWebs.length > 2) fadingWebs.shift();
      }
      const nextZone = pickNextZone();
      activeWeb = createWebPlan(nextZone, rng);
      spider.hanging = false;
      spider.dropDepth = 0;
      spider.reactTimer = 0.34;
      spider.state = STATES.REACTING;
      spider.silkLine = { x1: spider.x, y1: Math.max(0, spider.y - 36), x2: spider.x, y2: spider.y };
      return { zoneId: nextZone.id, reactionsTriggered };
    }

    function resize(nextW, nextH) {
      vw = Math.max(100, Number(nextW || vw));
      vh = Math.max(100, Number(nextH || vh));
      zones = computeSafeWebZones(vw, vh, mode);
      currentZoneIdx = Math.min(currentZoneIdx, zones.length - 1);
      spider.x = clamp(spider.x, 16, vw - 16);
      spider.y = clamp(spider.y, 16, vh - 16);
    }

    function moveSpiderToward(tx, ty, speed, dt) {
      const dx = tx - spider.x;
      const dy = ty - spider.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1.8) {
        spider.x = tx;
        spider.y = ty;
        spider.speed = 0;
        return true;
      }
      const step = Math.min(dist, speed * dt);
      spider.x += (dx / dist) * step;
      spider.y += (dy / dist) * step;
      spider.speed = step / Math.max(0.001, dt);
      const targetAngle = Math.atan2(dy, dx) - Math.PI * 0.5;
      let da = targetAngle - spider.angle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      spider.angle += da * Math.min(1, dt * 8.5);
      return false;
    }

    function step(dt) {
      const d = clamp(Number(dt || 0.016), 0, 0.05);
      elapsed += d;

      // Fade out old webs & decay strand vibration
      for (let i = fadingWebs.length - 1; i >= 0; i--) {
        fadingWebs[i].alpha -= d * 0.62;
        if (fadingWebs[i].alpha <= 0) fadingWebs.splice(i, 1);
      }
      const decayGroup = (arr) => {
        for (const s of arr) {
          if (s.vibration > 0) s.vibration = Math.max(0, s.vibration - d * 1.45);
        }
      };
      decayGroup(activeWeb.frameStrands);
      decayGroup(activeWeb.radialStrands);
      decayGroup(activeWeb.spiralStrands);
      decayGroup(activeWeb.extraStrands);

      if (spider.state === STATES.REACTING) {
        spider.reactTimer -= d;
        spider.speed = 2;
        spider.angle += Math.sin(elapsed * 40) * 0.08;
        if (spider.reactTimer <= 0) {
          const entry = activeWeb.frameStrands[0];
          beginTravelTo({ x: entry.x2, y: entry.y2 });
        }
        return;
      }

      if (spider.state === STATES.TRAVELING) {
        spider.travelT += d / spider.travelDur;
        const p = easeInOut(spider.travelT);
        const prevX = spider.x;
        const prevY = spider.y;

        if (spider.travelMode === 'swing') {
          // Pendulum arc swing under silk dragline gravity
          const baseX = lerp(spider.travelStart.x, spider.travelEnd.x, p);
          const baseY = lerp(spider.travelStart.y, spider.travelEnd.y, p);
          const arcDip = Math.sin(p * Math.PI) * (mode === 'preview' ? 18 : 54);
          spider.x = baseX;
          spider.y = baseY + arcDip;
          spider.silkLine = { x1: spider.swingAnchor.x, y1: spider.swingAnchor.y, x2: spider.x, y2: spider.y };
        } else if (spider.travelMode === 'rappel') {
          spider.x = lerp(spider.travelStart.x, spider.travelEnd.x, p);
          spider.y = lerp(spider.travelStart.y, spider.travelEnd.y, p);
          spider.silkLine = { x1: spider.travelStart.x, y1: Math.max(0, Math.min(spider.travelStart.y, spider.y) - 24), x2: spider.x, y2: spider.y };
        } else {
          // Organic crawl / climb with slight lateral weave
          const weave = Math.sin(p * Math.PI * 3) * (mode === 'preview' ? 4 : 10);
          spider.x = lerp(spider.travelStart.x, spider.travelEnd.x, p) + (spider.travelMode === 'climb' ? weave * 0.5 : weave);
          spider.y = lerp(spider.travelStart.y, spider.travelEnd.y, p) + (spider.travelMode === 'crawl' ? weave * 0.35 : 0);
          spider.silkLine = null;
        }

        const dx = spider.x - prevX;
        const dy = spider.y - prevY;
        spider.speed = Math.hypot(dx, dy) / Math.max(0.001, d);
        if (spider.speed > 2) {
          spider.angle = Math.atan2(dy, dx) - Math.PI * 0.5;
        }

        if (spider.travelT >= 1) {
          spider.x = spider.travelEnd.x;
          spider.y = spider.travelEnd.y;
          spider.silkLine = null;
          spider.hanging = false;
          spider.state = STATES.FRAME;
          activeWeb.activeType = 'frame';
          activeWeb.strandProgress = 0;
        }
        return;
      }

      if (spider.state === STATES.FRAME || spider.state === STATES.RADIALS || spider.state === STATES.SPIRAL) {
        const next = getActiveStrandList();
        if (!next) {
          spider.state = STATES.LINGER;
          activeWeb.activeType = null;
          spider.lingerTimer = 14 + rng() * 12;
          spider.idleTimer = 1.4;
          websCompleted += 1;
          return;
        }

        spider.state =
          next.type === 'frame' ? STATES.FRAME : next.type === 'radial' ? STATES.RADIALS : STATES.SPIRAL;
        activeWeb.activeType = next.type;

        const strand = next.list[next.idx];
        const buildSpeed =
          next.type === 'frame' ? 2.1 : next.type === 'radial' ? 2.8 : 4.2;

        if (activeWeb.strandProgress === 0) {
          // Walk spider to start of strand if far away
          const atStart = moveSpiderToward(strand.x1, strand.y1, mode === 'preview' ? 68 : 135, d);
          spider.silkLine = { x1: strand.x1, y1: strand.y1, x2: spider.x, y2: spider.y };
          if (!atStart) return;
        }

        activeWeb.strandProgress += d * buildSpeed;
        const clamped = clamp(activeWeb.strandProgress, 0, 1);
        const sx = lerp(strand.x1, strand.x2, clamped);
        const sy = lerp(strand.y1, strand.y2, clamped);
        moveSpiderToward(sx, sy, 260, d);
        spider.silkLine = { x1: strand.x1, y1: strand.y1, x2: spider.x, y2: spider.y };

        if (activeWeb.strandProgress >= 1) {
          strand.vibration = 0.55;
          activeWeb.strandProgress = 0;
          spider.silkLine = null;
          if (next.type === 'frame') activeWeb.builtFrame += 1;
          else if (next.type === 'radial') activeWeb.builtRadials += 1;
          else activeWeb.builtSpiral += 1;
        }
        return;
      }

      if (spider.state === STATES.REPAIR) {
        const strand = activeWeb.spiralStrands[Math.floor(rng() * activeWeb.spiralStrands.length)] || activeWeb.radialStrands[0];
        if (!strand) {
          spider.state = STATES.LINGER;
          return;
        }
        const arrived = moveSpiderToward(strand.x2, strand.y2, mode === 'preview' ? 42 : 76, d);
        spider.silkLine = { x1: strand.x1, y1: strand.y1, x2: spider.x, y2: spider.y };
        if (arrived) {
          strand.vibration = 0.9;
          spider.silkLine = null;
          spider.state = STATES.LINGER;
          spider.idleTimer = 2.0 + rng() * 2.5;
        }
        return;
      }

      // LINGER: continuous natural living behaviours on completed web!
      spider.idleTimer -= d;
      spider.lingerTimer -= d;
      if (spider.idleTimer <= 0) {
        const roll = rng();
        if (roll < 0.25) {
          spider.idleAction = 'scan';
          spider.idleTimer = 1.6 + rng() * 2.2;
          spider.hanging = false;
          spider.silkLine = null;
        } else if (roll < 0.48) {
          spider.idleAction = 'patrol';
          const sp = activeWeb.radialStrands[Math.floor(rng() * activeWeb.radialStrands.length)];
          spider.targetX = sp ? lerp(sp.x1, sp.x2, 0.25 + rng() * 0.55) : activeWeb.cx;
          spider.targetY = sp ? lerp(sp.y1, sp.y2, 0.25 + rng() * 0.55) : activeWeb.cy;
          spider.idleTimer = 2.4 + rng() * 2.4;
          spider.hanging = false;
          spider.silkLine = null;
        } else if (roll < 0.68) {
          spider.idleAction = 'hang';
          spider.dropBaseY = activeWeb.cy;
          spider.dropDepth = mode === 'preview' ? 12 + rng() * 10 : 28 + rng() * 28;
          spider.hanging = true;
          spider.idleTimer = 2.6 + rng() * 2.4;
        } else if (roll < 0.84) {
          spider.idleAction = 'pluck';
          const s = activeWeb.radialStrands[Math.floor(rng() * activeWeb.radialStrands.length)];
          if (s) s.vibration = 1.0;
          spider.idleTimer = 1.4 + rng() * 1.6;
        } else {
          spider.state = STATES.REPAIR;
          return;
        }
      }

      if (spider.idleAction === 'patrol') {
        moveSpiderToward(spider.targetX, spider.targetY, mode === 'preview' ? 24 : 44, d);
      } else if (spider.idleAction === 'hang') {
        const targetY = clamp(spider.dropBaseY + spider.dropDepth, 16, vh - 20);
        const swayX = activeWeb.cx + Math.sin(elapsed * 2.0) * (mode === 'preview' ? 5 : 11);
        moveSpiderToward(swayX, targetY, 48, d);
        spider.angle = Math.PI + Math.sin(elapsed * 2.0) * 0.14;
        spider.silkLine = { x1: activeWeb.cx, y1: activeWeb.cy, x2: spider.x, y2: spider.y };
      } else {
        spider.speed = 0;
        spider.angle += Math.sin(elapsed * 0.9) * d * 0.38;
      }

      if (spider.lingerTimer <= 0 && mode === 'viewport') {
        // Periodically relocate voluntarily to keep the profile alive!
        triggerReaction();
      }
    }

    function getState() {
      return {
        state: spider.state,
        travelMode: spider.travelMode,
        x: spider.x,
        y: spider.y,
        zoneId: activeWeb.zoneId,
        builtFrame: activeWeb.builtFrame,
        builtRadials: activeWeb.builtRadials,
        builtSpiral: activeWeb.builtSpiral,
        totalFrame: activeWeb.frameStrands.length,
        totalRadials: activeWeb.radialStrands.length,
        totalSpiral: activeWeb.spiralStrands.length,
        websCompleted,
        reactionsTriggered,
      };
    }

    function getRenderData() {
      return { spider, activeWeb, fadingWebs, elapsed, vw, vh, mode };
    }

    return {
      step,
      resize,
      triggerReaction,
      getState,
      getRenderData,
    };
  }

  /**
   * Mount the living spider & progressive web-building overlay into either:
   * - `mode: 'viewport'` (transparent full-page overlay on LeetCode profile pages)
   * - `mode: 'preview'` (compact showroom preview inside the GemStreak popup)
   */
  function mount(containerEl, creature, initialOptions = {}) {
    if (!containerEl || typeof document === 'undefined') return null;

    const mode = initialOptions.mode === 'preview' ? 'preview' : 'viewport';
    const isViewport = mode === 'viewport';
    const width = isViewport
      ? Math.max(320, (typeof window !== 'undefined' && window.innerWidth) || 1280)
      : Number(initialOptions.width || 128);
    const height = isViewport
      ? Math.max(400, (typeof window !== 'undefined' && window.innerHeight) || 720)
      : Number(initialOptions.height || 118);
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

    if (isViewport) {
      document.querySelectorAll(`#${OVERLAY_ID}, #${HIT_ID}`).forEach((el) => el.remove());
    } else {
      containerEl.innerHTML = '';
    }

    const canvas = document.createElement('canvas');
    canvas.className = isViewport ? 'gs-spider-overlay' : 'gs-creature-canvas3d gs-spider-preview-canvas';
    if (isViewport) {
      canvas.id = OVERLAY_ID;
      canvas.style.cssText =
        'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147481990;';
    } else {
      canvas.style.cssText = `width:${width}px;height:${height}px;pointer-events:none;display:block;`;
    }
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.setAttribute('aria-hidden', 'true');

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Small transparent hit-target button tracking ONLY the spider body (never blocks LeetCode UI!)
    let hitBtn = null;
    if (isViewport) {
      hitBtn = document.createElement('button');
      hitBtn.type = 'button';
      hitBtn.id = HIT_ID;
      hitBtn.setAttribute('aria-label', 'Interact with companion');
      hitBtn.style.cssText =
        'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;background:transparent;border:none;padding:0;cursor:pointer;z-index:2147481995;pointer-events:auto;outline-offset:2px;';
    }

    const sim = createSimulation({ width, height, mode });
    const opts = {
      paused: Boolean(initialOptions.paused),
      reducedMotion:
        typeof initialOptions.reducedMotion === 'boolean'
          ? initialOptions.reducedMotion
          : typeof window !== 'undefined' &&
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      reducedEffects: Boolean(initialOptions.reducedEffects),
      soundManager: initialOptions.soundManager || null,
      interactive: initialOptions.interactive !== false,
    };

    const handleInteract = (e) => {
      if (!alive || !opts.interactive) return;
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (opts.soundManager && typeof opts.soundManager.unlock === 'function') {
        opts.soundManager.unlock();
      }
      if (opts.soundManager && typeof opts.soundManager.play === 'function') {
        opts.soundManager.play('call', (creature && creature.soundProfile) || 'weaver');
      }
      sim.triggerReaction();
    };

    const handleKey = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleInteract(e);
      }
    };

    const handleResize = () => {
      if (!alive || !isViewport) return;
      const nw = window.innerWidth || width;
      const nh = window.innerHeight || height;
      canvas.width = Math.round(nw * dpr);
      canvas.height = Math.round(nh * dpr);
      sim.resize(nw, nh);
    };

    containerEl.appendChild(canvas);
    if (hitBtn) {
      hitBtn.addEventListener('click', handleInteract);
      hitBtn.addEventListener('keydown', handleKey);
      document.body.appendChild(hitBtn);
    }
    if (isViewport && typeof window !== 'undefined') {
      window.addEventListener('resize', handleResize);
    }

    let alive = true;
    let rafId = null;
    let lastTs = 0;

    function render(dt) {
      sim.step(dt);
      const { spider, activeWeb, fadingWebs, elapsed, vw, vh } = sim.getRenderData();

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, vw, vh);

      for (const fw of fadingWebs) drawWeb(ctx, fw, elapsed, opts.reducedEffects ? 0 : 1);
      drawWeb(ctx, activeWeb, elapsed, opts.reducedEffects ? 0 : 1);

      if (spider.silkLine) {
        drawStrand(ctx, { ...spider.silkLine, sag: 0.6, type: 'anchor', vibration: 0 }, elapsed, 0.9, 0.5);
      }

      drawSpider(ctx, spider, elapsed, { scale: isViewport ? 1.0 : 0.72, isPreview: !isViewport });
      ctx.restore();

      if (hitBtn) {
        hitBtn.style.left = `${Math.round(spider.x)}px`;
        hitBtn.style.top = `${Math.round(spider.y)}px`;
      }
    }

    function loop(ts) {
      if (!alive) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.008, (ts - lastTs) / 1000));
      lastTs = ts;
      if (!opts.paused) {
        render(dt);
      }
      if (!opts.reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    }

    render(0.016);
    if (!opts.reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    return {
      canvas,
      triggerInteraction: handleInteract,
      getState: () => sim.getState(),
      update(patch = {}) {
        if (patch.paused !== undefined) opts.paused = Boolean(patch.paused);
        if (patch.reducedEffects !== undefined) opts.reducedEffects = Boolean(patch.reducedEffects);
        if (patch.interactive !== undefined) opts.interactive = Boolean(patch.interactive);
        if (patch.soundManager !== undefined) opts.soundManager = patch.soundManager;
        if (patch.state === 'SPECIAL_ACTION') sim.triggerReaction();
        if (opts.reducedMotion) render(0.016);
      },
      destroy() {
        alive = false;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (hitBtn) {
          hitBtn.removeEventListener('click', handleInteract);
          hitBtn.removeEventListener('keydown', handleKey);
          if (hitBtn.parentElement) hitBtn.remove();
          hitBtn = null;
        }
        if (isViewport && typeof window !== 'undefined') {
          window.removeEventListener('resize', handleResize);
        }
        if (canvas.parentElement) canvas.remove();
      },
    };
  }

  return Object.freeze({
    STATES,
    TRAVEL_MODES,
    computeSafeWebZones,
    createWebPlan,
    createSimulation,
    drawSpider,
    drawWeb,
    mount,
  });
});
