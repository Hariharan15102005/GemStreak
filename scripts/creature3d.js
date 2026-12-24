/**
 * GemStreak v2.4.0 — Procedural 3D-Projected Sculpted Biomechanical Canvas Engine.
 *
 * Every creature renders its EXACT sculpted anatomical silhouette (beaks, jaws,
 * armor plates, dorsal fins, feathered/membraned wings, horns, manes, mantles,
 * tapered muscular limbs, talons/claws, and continuous serpentine ribbons) —
 * NEVER round sphere blobs.
 *
 * Driven purely by `creature.anatomy3d`, `creature.locomotionProfiles`,
 * `creature.sleepPose`, and shared `biomechanics.js` solvers:
 * - Analytical 2-bone IK tapered muscular/armored limbs (`solveTwoBoneIK`).
 * - 3-joint articulated feathered/membraned wings (`solveWingJoints`).
 * - Continuous tapered travelling-wave chains (`solveWaveChain`).
 * - Independent per-head AI brains (`createHeadBrains` / `stepHeadBrains`).
 * - Smooth Preparation -> Execution -> Recovery envelope (`evaluateActionPhase`).
 * - Smooth Sleep / Wake pose transitions (`computeSleepEnvelope`).
 * - Mouth-originating volumetric breath beams.
 * - Zero hardcoded creature ID or name checks.
 */
(function (root, factory) {
  let creaturesMod;
  let bioMod;
  if (typeof module !== 'undefined' && module.exports) {
    creaturesMod = require('./creatures.js');
    bioMod = require('./biomechanics.js');
  } else {
    creaturesMod = root.GemStreak.creatures;
    bioMod = root.GemStreak.biomechanics;
  }
  const api = factory(creaturesMod, bioMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creature3d = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (creaturesMod, bio) {
  'use strict';

  function rotate3D(p, yaw = 0, pitch = 0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x1 = p.x * cy - p.z * sy;
    const z1 = p.x * sy + p.z * cy;
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    const y2 = p.y * cx - z1 * sx;
    const z2 = p.y * sx + z1 * cx;
    return { x: x1, y: y2, z: z2 };
  }

  function project3D(p, cx, cy, fov = 260, scale = 1) {
    const zSafe = Math.max(-fov + 20, p.z);
    const factor = (fov / (fov + zSafe)) * scale;
    return { sx: cx + p.x * factor, sy: cy + p.y * factor, z: p.z, factor };
  }

  function computeTierAnatomy(creature, tierNumber = 1) {
    const t = Math.min(5, Math.max(1, Math.floor(Number(tierNumber) || 1)));
    const a = (creature && creature.anatomy3d) || { archetype: 'griffin' };
    const ratio = (t - 1) / 4;
    const scale = 0.78 + ratio * 0.42;
    return {
      tier: t,
      archetype: a.archetype || 'griffin',
      scale,
      wingSpan: 1 + ratio * 0.52,
      headCount: a.maxHeads ? Math.round(a.baseHeads + ratio * (a.maxHeads - a.baseHeads)) : a.baseHeads || 1,
      tentacleCount: a.maxTentacles ? Math.round(a.baseTentacles + ratio * (a.maxTentacles - a.baseTentacles)) : a.baseTentacles || 0,
      spineCount: a.maxSpines ? Math.round(a.baseSpines + ratio * (a.maxSpines - a.baseSpines)) : 0,
      segmentCount: a.maxSegments ? Math.round(a.baseSegments + ratio * (a.maxSegments - a.baseSegments)) : 7,
      ringCount: a.maxRings ? Math.round(a.baseRings + ratio * (a.maxRings - a.baseRings)) : a.baseRings || 0,
      wingPairs: a.maxWingPairs ? Math.round(a.wingPairs + ratio * (a.maxWingPairs - a.wingPairs)) : a.wingPairs || 0,
      hornScale: 0.55 + ratio * 0.85,
      maneScale: 0.4 + ratio * 0.9,
      armorLevel: t,
      breathType: a.breathType || null,
      accentLight: a.accentLight || (creature && creature.energyAccent) || '#FDE68A',
      primary: (creature && creature.energyPrimary) || '#806000',
      accent: (creature && creature.energyAccent) || '#D4AF37',
    };
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#D4AF37').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function mixColor(hexA, hexB, t) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB);
    const k = Math.min(1, Math.max(0, t));
    return `rgb(${Math.round(a.r + (b.r - a.r) * k)}, ${Math.round(a.g + (b.g - a.g) * k)}, ${Math.round(a.b + (b.b - a.b) * k)})`;
  }

  function makeBodyGradient(ctx, x1, y1, x2, y2, primary, accent, highlight) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, mixColor(accent, highlight, 0.42));
    g.addColorStop(0.32, accent);
    g.addColorStop(0.75, primary);
    g.addColorStop(1, mixColor(primary, '#04060A', 0.68));
    return g;
  }

  function tracePoly(ctx, pts) {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
    ctx.closePath();
  }

  /**
   * Draw a sculpted, directional-lit 3D polygon hull (replaces round spheres).
   */
  function drawHull(ctx, proj, pts3d, primary, accent, highlight, opts = {}) {
    const pts = pts3d.map(proj);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.sx < minX) minX = p.sx;
      if (p.sx > maxX) maxX = p.sx;
      if (p.sy < minY) minY = p.sy;
      if (p.sy > maxY) maxY = p.sy;
    }
    ctx.save();
    if (opts.glow && opts.glow > 0.04) {
      ctx.shadowColor = opts.glowColor || accent;
      ctx.shadowBlur = Math.min(24, opts.glow * 18);
    }
    tracePoly(ctx, pts);
    ctx.fillStyle = opts.fill || makeBodyGradient(ctx, minX, minY, maxX, maxY, primary, accent, highlight);
    ctx.fill();
    if (opts.stroke !== false) {
      ctx.strokeStyle = opts.strokeColor || mixColor(accent, highlight, 0.48);
      ctx.lineWidth = opts.lineWidth || 1.05;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
    return pts;
  }

  /**
   * Draw a smooth continuous tapered ribbon polygon from a 3D spine/tail/neck/tentacle chain.
   * Never renders beaded circles!
   */
  function drawTaperedChain(ctx, proj, chain, wStart, wEnd, primary, accent, highlight, opts = {}) {
    if (!chain || chain.length < 2) return [];
    const pts = chain.map(proj);
    const left = [];
    const right = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next.sx - prev.sx;
      let ty = next.sy - prev.sy;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const nx = -ty;
      const ny = tx;
      const f = i / Math.max(1, pts.length - 1);
      const halfW = ((wStart + (wEnd - wStart) * f) * 0.5) * pts[i].factor;
      left.push({ sx: pts[i].sx + nx * halfW, sy: pts[i].sy + ny * halfW });
      right.push({ sx: pts[i].sx - nx * halfW, sy: pts[i].sy - ny * halfW });
    }
    const outline = left.concat(right.reverse());
    const p0 = pts[0];
    const pN = pts[pts.length - 1];

    ctx.save();
    if (opts.glow && opts.glow > 0.04) {
      ctx.shadowColor = opts.glowColor || accent;
      ctx.shadowBlur = Math.min(20, opts.glow * 16);
    }
    tracePoly(ctx, outline);
    ctx.fillStyle = makeBodyGradient(ctx, p0.sx, p0.sy - 6, pN.sx, pN.sy + 6, primary, accent, highlight);
    ctx.fill();
    ctx.strokeStyle = opts.strokeColor || mixColor(accent, highlight, 0.42);
    ctx.lineWidth = opts.lineWidth || 0.9;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle dorsal ridge / ventral highlight along the chain
    if (opts.ridge) {
      ctx.strokeStyle = mixColor(accent, highlight, 0.65);
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
      ctx.stroke();
    }

    // Optional suction cups for cephalopod tentacles
    if (opts.suckers && pts.length > 2) {
      ctx.fillStyle = highlight;
      ctx.globalAlpha = 0.78;
      for (let i = 1; i < pts.length - 1; i++) {
        ctx.beginPath();
        ctx.arc(pts[i].sx, pts[i].sy + 1.4 * pts[i].factor, Math.max(0.8, 1.25 * pts[i].factor), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return pts;
  }

  /**
   * Draw an anatomically tapered 2-bone IK limb (upper muscle -> joint -> tapered lower limb -> foot/claw/talon).
   */
  function drawTaperedSegment(ctx, ax, ay, bx, by, wa, wb, primary, accent, highlight) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    ctx.beginPath();
    ctx.moveTo(ax + nx * wa, ay + ny * wa);
    ctx.lineTo(bx + nx * wb, by + ny * wb);
    ctx.lineTo(bx - nx * wb, by - ny * wb);
    ctx.lineTo(ax - nx * wa, ay - ny * wa);
    ctx.closePath();
    ctx.fillStyle = makeBodyGradient(ctx, ax, ay, bx, by, primary, accent, highlight);
    ctx.fill();
    ctx.strokeStyle = mixColor(accent, highlight, 0.36);
    ctx.lineWidth = 0.85;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  function drawIKLimb(ctx, proj, root3, target3, len1, len2, bendDir, thickness, primary, accent, highlight, opts = {}) {
    const r2 = proj(root3);
    const t2 = proj(target3);
    const ik = bio.solveTwoBoneIK(
      { x: r2.sx, y: r2.sy },
      { x: t2.sx, y: t2.sy },
      len1 * r2.factor,
      len2 * r2.factor,
      bendDir
    );
    const wTop = thickness * 0.56 * r2.factor;
    const wMid = thickness * 0.42 * r2.factor;
    const wEnd = thickness * 0.3 * r2.factor;

    drawTaperedSegment(ctx, ik.root.x, ik.root.y, ik.joint.x, ik.joint.y, wTop, wMid, primary, accent, highlight);
    drawTaperedSegment(ctx, ik.joint.x, ik.joint.y, ik.end.x, ik.end.y, wMid, wEnd, primary, accent, highlight);

    // Sculpted foot / talon / claw / gauntlet (never a round ball!)
    const footDir = opts.footDir || 1;
    const fLen = Math.max(4, thickness * 0.9 * r2.factor);
    const fH = Math.max(2.2, thickness * 0.38 * r2.factor);
    ctx.fillStyle = mixColor(primary, '#0B0F17', 0.42);
    ctx.strokeStyle = mixColor(accent, highlight, 0.5);
    ctx.lineWidth = 0.85;
    if (opts.footType === 'talon') {
      ctx.beginPath();
      ctx.moveTo(ik.end.x - fH * 0.6, ik.end.y - 1);
      ctx.lineTo(ik.end.x + footDir * fLen * 1.15, ik.end.y + 1.5);
      ctx.lineTo(ik.end.x + footDir * fLen * 0.7, ik.end.y + fH);
      ctx.lineTo(ik.end.x - footDir * fLen * 0.4, ik.end.y + fH * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (opts.footType === 'fist') {
      ctx.beginPath();
      ctx.moveTo(ik.end.x - wEnd * 1.15, ik.end.y - fH * 0.5);
      ctx.lineTo(ik.end.x + wEnd * 1.25, ik.end.y - fH * 0.5);
      ctx.lineTo(ik.end.x + wEnd * 1.45, ik.end.y + fH * 1.0);
      ctx.lineTo(ik.end.x - wEnd * 1.05, ik.end.y + fH * 1.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(ik.end.x - wEnd * 0.9, ik.end.y - 1);
      ctx.lineTo(ik.end.x + wEnd * 0.9, ik.end.y - 1);
      ctx.lineTo(ik.end.x + footDir * fLen * 0.95, ik.end.y + fH * 0.9);
      ctx.lineTo(ik.end.x - footDir * fLen * 0.45, ik.end.y + fH * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    return ik;
  }

  function drawEye(ctx, x, y, r, closed, color) {
    if (closed) {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.85, r * 0.68);
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.stroke();
    } else {
      // Sharp angled mythical eye slit (more expressive than plain dot)
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - r * 1.2, y);
      ctx.lineTo(x, y - r * 0.85);
      ctx.lineTo(x + r * 1.2, y);
      ctx.lineTo(x, y + r * 0.65);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawArticulatedWing(ctx, push, shoulder, side, span, flap, foldRatio, primary, accent, highlight, opts = {}) {
    const feathered = opts.feathered !== false;
    const tattered = Boolean(opts.tattered);
    const starry = Boolean(opts.starry);
    const w = bio.solveWingJoints(shoulder, side, span, flap, foldRatio);
    const avgZ = (w.elbow.z + w.wrist.z + w.tip.z) / 3;
    push(avgZ, (proj) => {
      const s = proj(w.shoulder), e = proj(w.elbow), wr = proj(w.wrist), tip = proj(w.tip);
      const dropScale = (1 - foldRatio * 0.68) * s.factor;
      const notch1 = tattered ? 11 : feathered ? 16 : 22;
      const notch2 = tattered ? 19 : feathered ? 14 : 18;

      ctx.beginPath();
      ctx.moveTo(s.sx, s.sy);
      ctx.lineTo(e.sx, e.sy);
      ctx.lineTo(wr.sx, wr.sy);
      ctx.lineTo(tip.sx, tip.sy);
      if (feathered) {
        // Layered individual primary feather notches
        ctx.lineTo(tip.sx - side * 5 * s.factor, tip.sy + 9 * dropScale);
        ctx.lineTo(wr.sx + (tip.sx - wr.sx) * 0.52 - side * 3 * s.factor, wr.sy + 14 * dropScale);
        ctx.lineTo(wr.sx - side * 4 * s.factor, wr.sy + notch1 * dropScale);
        ctx.lineTo(e.sx + (wr.sx - e.sx) * 0.48 - side * 3 * s.factor, e.sy + (notch1 + 2) * dropScale);
        ctx.lineTo(e.sx - side * 4 * s.factor, e.sy + notch2 * dropScale);
      } else {
        // Sharp bat / wyrm membrane scallops
        ctx.quadraticCurveTo(wr.sx + (tip.sx - wr.sx) * 0.55, wr.sy + 12 * dropScale, wr.sx - side * 2 * s.factor, wr.sy + notch1 * dropScale);
        ctx.quadraticCurveTo(e.sx + (wr.sx - e.sx) * 0.5, e.sy + 10 * dropScale, e.sx - side * 4 * s.factor, e.sy + notch2 * dropScale);
      }
      ctx.closePath();

      const grad = ctx.createLinearGradient(s.sx, s.sy, tip.sx, tip.sy);
      grad.addColorStop(0, mixColor(primary, accent, 0.25));
      grad.addColorStop(0.6, accent);
      grad.addColorStop(1, mixColor(accent, highlight, 0.52));
      ctx.fillStyle = tattered ? mixColor(primary, '#06030C', 0.5) : grad;
      ctx.globalAlpha = tattered ? 0.96 : 0.94;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = mixColor(accent, highlight, 0.62);
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Feather vanes or dragon membrane bone struts
      ctx.strokeStyle = feathered ? mixColor(primary, '#000000', 0.36) : mixColor(accent, highlight, 0.5);
      ctx.lineWidth = 0.85;
      for (const frac of [0.22, 0.48, 0.74, 0.95]) {
        const bx = wr.sx + (tip.sx - wr.sx) * frac;
        const by = wr.sy + (tip.sy - wr.sy) * frac;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - side * (4 + frac * 3) * s.factor, by + (14 - frac * 4) * dropScale);
        ctx.stroke();
      }
      if (starry) {
        ctx.fillStyle = '#E0E7FF';
        ctx.beginPath();
        ctx.arc(e.sx + (wr.sx - e.sx) * 0.5, e.sy + 4 * dropScale, 1.3 * s.factor, 0, Math.PI * 2);
        ctx.arc(wr.sx + (tip.sx - wr.sx) * 0.45, wr.sy + 4 * dropScale, 1.1 * s.factor, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function drawBreathBeam(ctx, mouthPt, dirX, dirY, length, power, colorCore, colorOuter) {
    if (power <= 0.04) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ex = mouthPt.sx + dirX * length * power;
    const ey = mouthPt.sy + dirY * length * power;
    const outerW = 8 + power * 14;
    const innerW = 3 + power * 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = colorOuter;
    ctx.globalAlpha = 0.48 * power;
    ctx.lineWidth = outerW;
    ctx.beginPath();
    ctx.moveTo(mouthPt.sx, mouthPt.sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.strokeStyle = colorCore;
    ctx.globalAlpha = 0.94 * power;
    ctx.lineWidth = innerW;
    ctx.beginPath();
    ctx.moveTo(mouthPt.sx, mouthPt.sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const g = ctx.createRadialGradient(mouthPt.sx, mouthPt.sy, 1, mouthPt.sx, mouthPt.sy, outerW * 0.95);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.35, colorCore);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mouthPt.sx, mouthPt.sy, outerW * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function createParticlePool(maxCount, type) {
    const pool = [];
    for (let i = 0; i < maxCount; i++) {
      pool.push({
        x: (Math.random() - 0.5) * 90,
        y: (Math.random() - 0.5) * 70,
        z: (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 14,
        vy: type === 'dust' || type === 'quake' ? -8 - Math.random() * 14 : -18 - Math.random() * 24,
        life: Math.random(),
        size: 1.4 + Math.random() * 2.4,
      });
    }
    return pool;
  }

  function mount(containerEl, creature, initialOptions = {}) {
    if (!containerEl || typeof document === 'undefined') return null;
    const width = Number(initialOptions.width || 124);
    const height = Number(initialOptions.height || 124);
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.className = 'gs-creature-canvas3d';
    canvas.setAttribute('aria-hidden', 'true');

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    containerEl.innerHTML = '';
    containerEl.appendChild(canvas);

    let rafId = null;
    let alive = true;
    let lastTs = 0;
    let elapsed = 0;
    let actionElapsed = 0;
    let sleepRatio = 0;
    let offscreen = false;
    let blinkTimer = 2.4;
    let eyeClosed = false;
    let headBrains = [];

    const opts = {
      state: initialOptions.state || 'IDLE',
      isRare: Boolean(initialOptions.isRare),
      tier: Number(initialOptions.tier || 1),
      paused: Boolean(initialOptions.paused),
      reducedEffects: Boolean(initialOptions.reducedEffects),
      reducedMotion:
        typeof initialOptions.reducedMotion === 'boolean'
          ? initialOptions.reducedMotion
          : typeof window !== 'undefined' &&
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      particleIntensity: initialOptions.particleIntensity || 'normal',
    };

    const actionDurSec =
      creature.clickAction && creature.clickAction.durationMs
        ? Number(creature.clickAction.durationMs) / 1000
        : 3.2;

    const particleMax = opts.reducedEffects
      ? 0
      : opts.particleIntensity === 'low'
        ? 8
        : opts.particleIntensity === 'high'
          ? 24
          : 14;
    const particles = createParticlePool(particleMax, creature.particleType);

    let io = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        offscreen = entries.some((e) => !e.isIntersecting);
      });
      io.observe(canvas);
    }

    function renderFrame(dt) {
      const anatomy = computeTierAnatomy(creature, opts.tier);
      const t = elapsed;
      const isSpecial = opts.state === 'SPECIAL_ACTION';
      const isFlying = opts.state === 'FLYING' || opts.state === 'TAKING_OFF';
      const isWalking = opts.state === 'WALKING' || opts.state === 'EXPLORING';
      const isResting = opts.state === 'RESTING';
      const isObserving =
        opts.state === 'OBSERVING' || opts.state === 'INTERACTING' || opts.state === 'TURNING';

      if (isSpecial) {
        actionElapsed += dt;
      } else {
        actionElapsed = 0;
      }
      const actionEnv = isSpecial
        ? bio.evaluateActionPhase(Math.min(1, actionElapsed / Math.max(1.2, actionDurSec)))
        : { stage: 'idle', intensity: 0, charge: 0, release: 0 };

      sleepRatio += ((isResting ? 1 : 0) - sleepRatio) * Math.min(1, dt * 2.2);
      const sleepEnv = bio.computeSleepEnvelope(creature.sleepPose || 'titan_crouch', sleepRatio);

      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        eyeClosed = !eyeClosed;
        blinkTimer = eyeClosed ? 0.14 : 2.6 + Math.random() * 3.8;
      }
      const eyesClosedNow = sleepEnv.eyeClose > 0.6 || eyeClosed;

      const cx = width * 0.5;
      const cy = height * (['serpent', 'phoenix', 'dragon', 'celestial', 'world_eater'].includes(anatomy.archetype) ? 0.5 : 0.56);
      const baseScale = anatomy.scale * (Math.min(width, height) / 128);

      const yaw =
        Math.sin(t * 0.45) * 0.15 +
        (isObserving ? Math.sin(t * 2.0) * 0.22 : 0) +
        (isSpecial && anatomy.archetype === 'celestial' ? Math.sin(t * 1.3) * 0.35 : 0);
      const pitch =
        Math.sin(t * 0.6) * 0.04 +
        (sleepEnv.bodyDrop || 0) * 0.018 +
        (isFlying ? -0.09 : 0);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Ground contact shadow
      const lift =
        isFlying
          ? 16 + Math.sin(t * 5.2) * 4
          : ['phoenix', 'dragon', 'celestial', 'world_eater'].includes(anatomy.archetype)
            ? (7 + Math.sin(t * 2.0) * 3.5) * (1 - sleepRatio * 0.5)
            : isSpecial && anatomy.archetype === 'ape'
              ? actionEnv.release * 6
              : 0;
      const shadowY = height * 0.89;
      const shadowRx = Math.max(12, 32 * baseScale - lift * 0.4 + sleepRatio * 4);
      const sg = ctx.createRadialGradient(cx, shadowY, 2, cx, shadowY, shadowRx);
      sg.addColorStop(0, 'rgba(0,0,0,0.54)');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(cx, shadowY, shadowRx, Math.max(4, shadowRx * 0.2), 0, 0, Math.PI * 2);
      ctx.fill();

      const drawList = [];
      const dropY = sleepEnv.bodyDrop || 0;
      const proj = (pt) => project3D(rotate3D({ x: pt.x, y: pt.y - lift + dropY, z: pt.z }, yaw, pitch), cx, cy, 260, baseScale);
      const push = (z, fn) => drawList.push({ z, fn });

      const breath = Math.sin(t * ((Math.PI * 2) / (creature.behaviour.breathFreqSec || 3.4))) * 2.2 * sleepEnv.breathScale;
      const flapFreq = isFlying ? 8.2 : isSpecial ? 6.2 : 2.6;
      const flap = Math.sin(t * flapFreq) * (isFlying ? 0.72 : 0.34) * (1 - (sleepEnv.wingFold || 0) * 0.9);
      const wingFold = sleepEnv.wingFold || 0;

      const arch = anatomy.archetype;
      const primaryProfile = (creature.locomotionProfiles && creature.locomotionProfiles[0]) || 'bipedal_walk';
      const gait = bio.solveGait(primaryProfile, t * (bio.LOCOMOTION_PROFILES[primaryProfile]?.stepFreq || 3.6), isWalking);
      const P = anatomy.primary;
      const A = anatomy.accent;
      const H = anatomy.accentLight;

      // ================================================================
      // 0. SPIDER (web_weaver fallback in creature3d) — 8 IK legs + teardrop abdomen + cephalothorax + fangs + 8 eyes
      // ================================================================
      if (arch === 'spider') {
        const legPairs = [
          [-1, 0, -3.5, 4, -20, 18, -1], [-1, 1, -4.5, 1, -24, 4, -1],
          [-1, 2, -4.5, -2, -23, -10, 1], [-1, 3, -3.5, -5, -19, -22, 1],
          [1, 0, 3.5, 4, 20, 18, 1], [1, 1, 4.5, 1, 24, 4, 1],
          [1, 2, 4.5, -2, 23, -10, -1], [1, 3, 3.5, -5, 19, -22, -1],
        ];
        for (const [side, idx, rx, ry, tx, ty, bend] of legPairs) {
          const ph = t * (isWalking ? 12 : 2.1) + (idx + (side === 1 ? 1 : 0)) * 1.4;
          const liftLeg = isSpecial && idx === 0 ? 10 : Math.cos(ph) * (isWalking ? 4 : 1.1);
          push(side * 2 + idx * 0.1, () => {
            drawIKLimb(
              ctx, proj,
              { x: rx, y: ry, z: 0 },
              { x: tx + Math.sin(ph) * 2, y: ty + liftLeg, z: 2 },
              13, 16, bend, 3.4, P, A, H, { footType: 'talon', footDir: side }
            );
          });
        }
        // Sculpted teardrop abdomen (opisthosoma)
        push(0, () => {
          const by = breath * 0.35;
          drawHull(ctx, proj, [
            { x: 0, y: -2 + by, z: 1 },
            { x: 9, y: -6 + by, z: 2 },
            { x: 11, y: -15 + by, z: 2 },
            { x: 6, y: -22 + by, z: 1 },
            { x: 0, y: -25 + by, z: 0 },
            { x: -6, y: -22 + by, z: 1 },
            { x: -11, y: -15 + by, z: 2 },
            { x: -9, y: -6 + by, z: 2 },
          ], P, A, H, { lineWidth: 1.15 });
          // Dorsal diamond marking
          drawHull(ctx, proj, [
            { x: 0, y: -19 + by, z: 3 },
            { x: 3.5, y: -14 + by, z: 3 },
            { x: 0, y: -9 + by, z: 3 },
            { x: -3.5, y: -14 + by, z: 3 },
          ], A, H, '#FFFFFF', { stroke: false });
        });
        // Sculpted cephalothorax + fangs + 8 reflective eyes
        push(4, () => {
          const by = breath * 0.25;
          drawHull(ctx, proj, [
            { x: 0, y: -2 + by, z: 2 },
            { x: 6.5, y: 1 + by, z: 3 },
            { x: 6, y: 8 + by, z: 3 },
            { x: 0, y: 11 + by, z: 2 },
            { x: -6, y: 8 + by, z: 3 },
            { x: -6.5, y: 1 + by, z: 3 },
          ], mixColor(P, '#0F131B', 0.35), A, H, { lineWidth: 1.05 });
          for (const side of [-1, 1]) {
            drawHull(ctx, proj, [
              { x: side * 1.5, y: 10 + by, z: 4 },
              { x: side * 2.5, y: 14 + by, z: 4 },
              { x: side * 0.6, y: 14.5 + by, z: 4 },
            ], '#0F172A', H, '#FFFFFF', { lineWidth: 0.7 });
          }
          for (const [ex, ey, er] of [[-1.6, 8.2, 1.0], [1.6, 8.2, 1.0], [-3.4, 7.6, 0.7], [3.4, 7.6, 0.7]]) {
            const ep = proj({ x: ex, y: ey + by, z: 5 });
            drawEye(ctx, ep.sx, ep.sy, er * ep.factor, eyesClosedNow, '#E2E8F0');
          }
        });

      // ================================================================
      // 1. HYDRA — Coiled serpent body + N independent horned dragon heads
      // ================================================================
      } else if (arch === 'hydra') {
        if (headBrains.length !== anatomy.headCount) {
          headBrains = bio.createHeadBrains(anatomy.headCount);
        }
        bio.stepHeadBrains(headBrains, dt, { sleeping: isResting, attacking: isSpecial });

        // Coiled sculpted serpent lower body (two layered tapered coils!)
        push(-6, () => {
          const coilBack = bio.solveWaveChain({ x: -24, y: 21, z: -6 }, 5, 10, t * 0.7, {
            dirX: 1, dirY: 0.14, amp: 2.2, waveFreq: 1.4, curl: 0.3,
          });
          drawTaperedChain(ctx, proj, coilBack, 11, 15, mixColor(P, '#000000', 0.3), A, H, { ridge: true });
        });
        push(1, () => {
          const coilFront = [
            { x: -23, y: 24, z: 3 },
            { x: -10, y: 31, z: 6 },
            { x: 10, y: 31, z: 6 },
            { x: 24, y: 23, z: 2 },
            { x: 18, y: 17, z: -2 },
          ];
          drawTaperedChain(ctx, proj, coilFront, 12, 9, P, A, H, { ridge: true, glow: actionEnv.charge * 0.25 });
        });

        // Each head: tapered sinuous neck + angular horned dragon skull + jaw + tongue
        for (const h of headBrains) {
          const base = { x: h.spread * 11, y: 20, z: -Math.abs(h.spread) * 3 };
          const chain = bio.solveWaveChain(base, 4, 9.5, t + h.index * 1.4, {
            dirX: Math.sin(h.yaw) * 0.85,
            dirY: -0.95 + h.pitch * 0.6,
            amp: isResting ? 2 : 6,
            curl: isResting ? 0.45 : 0,
            waveFreq: 2.0 + (h.index % 3) * 0.4,
          });
          const tip = chain[chain.length - 1];
          push(tip.z + 2, () => {
            drawTaperedChain(ctx, proj, chain, 9.5, 5.2, P, A, H, { ridge: true, glow: actionEnv.charge * 0.3 });
            const hd = proj(tip);
            const f = hd.factor;
            const dir = h.spread < -0.15 ? -1 : h.spread > 0.15 ? 1 : (Math.sin(h.yaw) >= 0 ? 1 : -1);
            const jawOpen = (isSpecial ? 3.8 : 1.0) * f;
            // Horns
            ctx.fillStyle = H;
            ctx.beginPath();
            ctx.moveTo(hd.sx - dir * 3 * f, hd.sy - 4 * f);
            ctx.lineTo(hd.sx - dir * 9 * f, hd.sy - 11 * f);
            ctx.lineTo(hd.sx + dir * 1 * f, hd.sy - 5 * f);
            ctx.closePath();
            ctx.fill();
            // Angular dragon snout
            ctx.beginPath();
            ctx.moveTo(hd.sx - dir * 6 * f, hd.sy - 3 * f);
            ctx.lineTo(hd.sx + dir * 2 * f, hd.sy - 6 * f);
            ctx.lineTo(hd.sx + dir * 11 * f, hd.sy - 1.5 * f);
            ctx.lineTo(hd.sx + dir * 9 * f, hd.sy + 1.5 * f);
            ctx.lineTo(hd.sx - dir * 5 * f, hd.sy + 2.5 * f);
            ctx.closePath();
            ctx.fillStyle = makeBodyGradient(ctx, hd.sx - 6 * f, hd.sy - 6 * f, hd.sx + 10 * f, hd.sy + 3 * f, P, A, H);
            ctx.fill();
            ctx.strokeStyle = H;
            ctx.lineWidth = 0.85;
            ctx.stroke();
            // Lower hinged jaw
            ctx.beginPath();
            ctx.moveTo(hd.sx - dir * 4 * f, hd.sy + 2 * f);
            ctx.lineTo(hd.sx + dir * 8.5 * f, hd.sy + 2.5 * f + jawOpen);
            ctx.lineTo(hd.sx + dir * 4 * f, hd.sy + 5 * f + jawOpen);
            ctx.closePath();
            ctx.fillStyle = mixColor(P, '#000000', 0.45);
            ctx.fill();
            // Eye
            drawEye(ctx, hd.sx + dir * 2 * f, hd.sy - 2.3 * f, 1.5 * f, h.eyeClosed, H);
            // Forked tongue
            if (h.tongueOut > 0.25) {
              ctx.strokeStyle = '#FB7185';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(hd.sx + dir * 8 * f, hd.sy + 1.5 * f);
              ctx.lineTo(hd.sx + dir * 14 * f, hd.sy + 2.5 * f);
              ctx.moveTo(hd.sx + dir * 14 * f, hd.sy + 2.5 * f);
              ctx.lineTo(hd.sx + dir * 16.5 * f, hd.sy + 0.8 * f);
              ctx.moveTo(hd.sx + dir * 14 * f, hd.sy + 2.5 * f);
              ctx.lineTo(hd.sx + dir * 16.5 * f, hd.sy + 4.2 * f);
              ctx.stroke();
            }
            if (isSpecial && actionEnv.release > 0.15 && h.index % 2 === 0) {
              drawBreathBeam(ctx, { sx: hd.sx + dir * 9 * f, sy: hd.sy + 1.5 * f }, dir * 0.88, -0.1, 30, actionEnv.release * 0.78, '#D1FAE5', '#10B981');
            }
          });
        }

      // ================================================================
      // 2. KRAKEN — Tall pear/pointed squid mantle + lateral fins + N tapered tentacles
      // ================================================================
      } else if (arch === 'kraken') {
        const n = anatomy.tentacleCount;
        for (let i = 0; i < n; i++) {
          const spread = (i / Math.max(1, n - 1) - 0.5) * 2;
          const chain = bio.solveWaveChain({ x: spread * 9, y: 10, z: Math.sin(i) * 4 }, 5, 8.2, t + i * 0.85, {
            dirX: spread * 0.92,
            dirY: 0.78,
            waveFreq: isSpecial ? 4.4 : 1.9,
            amp: isSpecial ? 14 : 7.5,
            curl: sleepEnv.curl || (isSpecial ? -0.35 : 0.28),
          });
          push(chain[3].z - 1, () => {
            drawTaperedChain(ctx, proj, chain, 8.0, 1.8, P, A, H, {
              suckers: anatomy.tier >= 2,
              ridge: true,
              glow: actionEnv.charge * 0.35,
            });
          });
        }
        // Sculpted tall squid mantle + triangular lateral swimming fins (NOT a ball!)
        push(2, () => {
          const by = breath * 0.7;
          // Left & right lateral mantle fins
          drawHull(ctx, proj, [
            { x: -12, y: -16 + by, z: -2 },
            { x: -27, y: -26 + by, z: -4 },
            { x: -19, y: -4 + by, z: -2 },
          ], P, A, H, { lineWidth: 1 });
          drawHull(ctx, proj, [
            { x: 12, y: -16 + by, z: -2 },
            { x: 27, y: -26 + by, z: -4 },
            { x: 19, y: -4 + by, z: -2 },
          ], P, A, H, { lineWidth: 1 });
          // Pointed teardrop cephalopod mantle
          drawHull(ctx, proj, [
            { x: 0, y: -38 + by, z: 0 },
            { x: 11, y: -24 + by, z: 2 },
            { x: 17, y: -4 + by, z: 3 },
            { x: 12, y: 12 + by, z: 2 },
            { x: 0, y: 15 + by, z: 3 },
            { x: -12, y: 12 + by, z: 2 },
            { x: -17, y: -4 + by, z: 3 },
            { x: -11, y: -24 + by, z: 2 },
          ], P, A, H, { glow: actionEnv.charge * 0.5, lineWidth: 1.25 });
          // Mantle brow ridges & glowing abyssal eyes
          const eL = proj({ x: -6.5, y: 5 + by, z: 5 });
          const eR = proj({ x: 6.5, y: 5 + by, z: 5 });
          drawEye(ctx, eL.sx, eL.sy, 2.2 * eL.factor, eyesClosedNow, H);
          drawEye(ctx, eR.sx, eR.sy, 2.2 * eR.factor, eyesClosedNow, H);
        });

      // ================================================================
      // 3. LEVIATHAN — Continuous undulating sea-serpent ribbon + fins + horned head
      // ================================================================
      } else if (arch === 'serpent') {
        const chain = bio.solveWaveChain({ x: 26, y: 0, z: 0 }, anatomy.segmentCount - 1, 10, t * (isSpecial ? 1.65 : 1), {
          dirX: -1,
          dirY: 0,
          waveFreq: bio.LOCOMOTION_PROFILES.aquatic_undulation.waveFreq,
          waveLen: bio.LOCOMOTION_PROFILES.aquatic_undulation.waveLength,
          amp: isResting ? 4.5 : bio.LOCOMOTION_PROFILES.aquatic_undulation.amplitude,
          curl: sleepEnv.coil || 0,
        });
        push(0, () => {
          drawTaperedChain(ctx, proj, chain, 14, 3.2, P, A, H, { ridge: true, glow: actionEnv.charge * 0.45 });
          // Dorsal sweeping aquatic fins along the spine
          for (let i = 1; i < chain.length - 1; i += 2) {
            const p = proj(chain[i]);
            ctx.fillStyle = mixColor(A, H, 0.45);
            ctx.beginPath();
            ctx.moveTo(p.sx + 2 * p.factor, p.sy - 3 * p.factor);
            ctx.lineTo(p.sx - 6 * p.factor, p.sy - 15 * p.factor);
            ctx.lineTo(p.sx - 9 * p.factor, p.sy - 2 * p.factor);
            ctx.closePath();
            ctx.fill();
          }
          // Forked crescent tail fluke
          const tail = proj(chain[chain.length - 1]);
          ctx.fillStyle = A;
          ctx.beginPath();
          ctx.moveTo(tail.sx, tail.sy);
          ctx.lineTo(tail.sx - 12 * tail.factor, tail.sy - 10 * tail.factor);
          ctx.lineTo(tail.sx - 7 * tail.factor, tail.sy);
          ctx.lineTo(tail.sx - 12 * tail.factor, tail.sy + 10 * tail.factor);
          ctx.closePath();
          ctx.fill();
          // Horned sea-dragon skull
          const hd = proj(chain[0]);
          const f = hd.factor;
          ctx.fillStyle = H;
          ctx.beginPath();
          ctx.moveTo(hd.sx - 2 * f, hd.sy - 6 * f);
          ctx.lineTo(hd.sx - 14 * f, hd.sy - 18 * f);
          ctx.lineTo(hd.sx + 2 * f, hd.sy - 8 * f);
          ctx.closePath();
          ctx.fill();
          drawHull(ctx, proj, [
            { x: chain[0].x - 4, y: chain[0].y - 7, z: chain[0].z + 2 },
            { x: chain[0].x + 12, y: chain[0].y - 3, z: chain[0].z + 2 },
            { x: chain[0].x + 15, y: chain[0].y + 2, z: chain[0].z + 2 },
            { x: chain[0].x + 6, y: chain[0].y + 6, z: chain[0].z + 2 },
            { x: chain[0].x - 4, y: chain[0].y + 5, z: chain[0].z + 2 },
          ], P, A, H, { glow: actionEnv.charge * 0.5 });
          drawEye(ctx, hd.sx + 5 * f, hd.sy - 2 * f, 1.9 * f, eyesClosedNow, '#FFFFFF');
          if (isSpecial && actionEnv.release > 0.15) {
            drawBreathBeam(ctx, { sx: hd.sx + 13 * f, sy: hd.sy + 1 * f }, 0.96, 0.08, 38, actionEnv.release * 0.85, '#E0F2FE', '#0EA5E9');
          }
        });

      // ================================================================
      // 4. GODZILLA (kaiju) — Towering upright reptilian body + tapered tail + dorsal spines + snout jaw
      // ================================================================
      } else if (arch === 'kaiju') {
        const tailChain = bio.solveWaveChain({ x: -12, y: 18, z: -5 }, 5, 9, t, {
          dirX: -1, dirY: 0.05, waveFreq: 2.3, amp: 7.5, curl: sleepEnv.coil || 0,
        });
        push(-6, () => {
          drawTaperedChain(ctx, proj, tailChain, 15, 2.5, P, '#1E293B', H, { ridge: true });
        });

        // Sequential bottom-to-top jagged dorsal plates
        const sc = anatomy.spineCount;
        for (let s = 0; s < sc; s++) {
          const f = s / Math.max(1, sc - 1);
          const lit = isSpecial ? Math.min(1, Math.max(0, actionEnv.charge * sc - s + 0.6)) : 0;
          const sp = { x: -13 + f * 6, y: 19 - f * 35 + breath * 0.35, z: -6 };
          push(sp.z - 1, () => {
            const p = proj(sp);
            const h = (11 + Math.sin(f * Math.PI) * 10) * p.factor * (0.86 + anatomy.tier * 0.08);
            ctx.save();
            if (lit > 0.1) { ctx.shadowColor = '#38BDF8'; ctx.shadowBlur = 18 * lit; }
            ctx.fillStyle = lit > 0.05 ? mixColor('#1E3A5F', '#BAE6FD', lit) : '#1E293B';
            ctx.strokeStyle = lit > 0.05 ? '#BAE6FD' : '#475569';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(p.sx + 4 * p.factor, p.sy + 5 * p.factor);
            ctx.lineTo(p.sx - h * 0.98, p.sy - h * 0.35);
            ctx.lineTo(p.sx - h * 0.35, p.sy - h * 0.72);
            ctx.lineTo(p.sx + 5 * p.factor, p.sy - 5 * p.factor);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          });
        }

        // Heavy clawed IK pillar legs
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const lm = gait.limbs[i] || { swing: 0, lift: 0 };
          push(side * 4, () => {
            drawIKLimb(
              ctx, proj,
              { x: side * 8 + gait.bodyShift * 0.3, y: 10, z: side * 3 },
              { x: side * 10 + lm.swing * 6, y: 33 - lm.lift * 5, z: side * 3 },
              12, 13, 1, 9.2, P, '#1E293B', H, { footType: 'talon', footDir: 1 }
            );
          });
        }

        // Sculpted towering pear-shaped reptilian torso + belly scales + short clawed arms
        push(0, () => {
          const bx = gait.bodyShift * 0.3;
          const by = breath * 0.5 - gait.bodyBob * 0.4;
          drawHull(ctx, proj, [
            { x: bx - 10, y: -18 + by, z: 0 },
            { x: bx + 6, y: -17 + by, z: 2 },
            { x: bx + 17, y: -2 + by, z: 3 },
            { x: bx + 16, y: 19 + by, z: 2 },
            { x: bx + 2, y: 24 + by, z: 1 },
            { x: bx - 15, y: 20 + by, z: -1 },
            { x: bx - 14, y: 0 + by, z: -2 },
          ], P, mixColor(P, '#334155', 0.42), H, { glow: actionEnv.charge * 0.32, lineWidth: 1.3 });

          // Chest atomic scale lines
          const v1 = proj({ x: bx + 3, y: -11 + by, z: 4 });
          const v2 = proj({ x: bx + 9, y: 14 + by, z: 4 });
          ctx.strokeStyle = actionEnv.charge > 0.1 ? '#7DD3FC' : mixColor(P, '#64748B', 0.45);
          ctx.lineWidth = actionEnv.charge > 0.1 ? 1.8 : 1.0;
          ctx.globalAlpha = actionEnv.charge > 0.1 ? 0.85 : 0.45;
          ctx.beginPath();
          ctx.moveTo(v1.sx, v1.sy);
          ctx.lineTo(v2.sx, v2.sy);
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Short muscular reptilian fore-arm with claws
          drawIKLimb(
            ctx, proj,
            { x: bx + 10, y: -6 + by, z: 5 },
            { x: bx + 22, y: 4 + by, z: 6 },
            8, 7, 1, 4.4, P, '#334155', H, { footType: 'talon', footDir: 1 }
          );
        });

        // Iconic boxy-snouted kaiju head + hinged toothed jaw!
        push(8, () => {
          const hx = 4 + gait.bodyShift * 0.25;
          const hy = -23 + breath * 0.65;
          const jawOpen = isSpecial ? 4.8 * actionEnv.intensity : 0.8;
          // Lower jaw
          drawHull(ctx, proj, [
            { x: hx - 2, y: hy + 4, z: 7 },
            { x: hx + 18, y: hy + 3 + jawOpen, z: 7 },
            { x: hx + 15, y: hy + 9 + jawOpen, z: 7 },
            { x: hx - 4, y: hy + 9, z: 7 },
          ], mixColor(P, '#000000', 0.45), '#1E293B', H, { lineWidth: 1 });
          // Upper snout & heavy brow
          drawHull(ctx, proj, [
            { x: hx - 10, y: hy - 6, z: 7 },
            { x: hx + 2, y: hy - 11, z: 8 },
            { x: hx + 13, y: hy - 6, z: 8 },
            { x: hx + 20, y: hy - 1, z: 8 },
            { x: hx + 19, y: hy + 4, z: 8 },
            { x: hx - 7, y: hy + 5, z: 7 },
          ], P, mixColor(P, '#475569', 0.45), H, { glow: actionEnv.charge * 0.85, lineWidth: 1.25 });
          const eye = proj({ x: hx + 5, y: hy - 3, z: 9 });
          drawEye(ctx, eye.sx, eye.sy, 1.9 * eye.factor, eyesClosedNow, actionEnv.charge > 0.2 ? '#BAE6FD' : '#94A3B8');
          if (isSpecial && actionEnv.stage === 'execution') {
            const mp = proj({ x: hx + 18, y: hy + 4, z: 9 });
            drawBreathBeam(ctx, mp, 0.96, -0.06, 48, actionEnv.release, '#E0F2FE', '#38BDF8');
          }
        });

      // ================================================================
      // 5. KING KONG (ape) — Broad triangular gorilla chest + hunched shoulders + sculpted brow & jaw
      // ================================================================
      } else if (arch === 'ape') {
        const bx = gait.bodyShift * 0.3;
        const by = breath * 0.65 - gait.bodyBob * 0.4;
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const lm = gait.limbs[i] || { swing: 0, lift: 0 };
          push(side * 3, () => {
            drawIKLimb(
              ctx, proj,
              { x: side * 11 + bx, y: 11, z: side * 3 },
              { x: side * 13 + lm.swing * 6, y: 33 - lm.lift * 5, z: side * 3 },
              11, 12, 1, 9.0, P, mixColor(P, A, 0.32), H, { footType: 'fist', footDir: side }
            );
          });
        }
        // Broad triangular muscular primate torso (wide shoulders, tapered waist!)
        push(0, () => {
          drawHull(ctx, proj, [
            { x: bx - 22, y: -15 + by, z: 0 },
            { x: bx, y: -21 + by, z: 2 },
            { x: bx + 22, y: -15 + by, z: 0 },
            { x: bx + 16, y: 14 + by, z: 1 },
            { x: bx, y: 18 + by, z: 2 },
            { x: bx - 16, y: 14 + by, z: 1 },
          ], P, mixColor(P, A, 0.38), H, { glow: actionEnv.charge * 0.35, lineWidth: 1.35 });
          // Sculpted pectoral ridges
          const pL = proj({ x: bx - 11, y: -4 + by, z: 4 });
          const pC = proj({ x: bx, y: -2 + by, z: 5 });
          const pR = proj({ x: bx + 11, y: -4 + by, z: 4 });
          ctx.strokeStyle = mixColor(A, H, 0.4);
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pL.sx, pL.sy);
          ctx.lineTo(pC.sx, pC.sy);
          ctx.lineTo(pR.sx, pR.sy);
          ctx.stroke();
          ctx.globalAlpha = 1;
        });
        // Massive swinging / chest-beating arms with fists
        for (const side of [-1, 1]) {
          const beat = isSpecial ? Math.sin(t * 15 + (side === 1 ? Math.PI : 0)) * 13 : 0;
          const target = {
            x: side * (25 - Math.abs(beat) * 0.8),
            y: 12 + Math.sin(t * 3 + side) * 2.5 - Math.abs(beat) * 0.9 + (sleepEnv.crouch || 0) * 0.45,
            z: beat > 0 ? 11 : 3,
          };
          push(target.z, () => {
            drawIKLimb(
              ctx, proj,
              { x: side * 19 + bx, y: -12 + by, z: 0 }, target, 15, 16, side, 8.6, P, A, H, { footType: 'fist', footDir: side }
            );
          });
        }
        // Sculpted gorilla cranium, heavy brow & roaring jaw
        push(10, () => {
          const hy = -25 + breath * 0.7;
          const roar = isSpecial ? 3.5 * actionEnv.intensity : 0;
          drawHull(ctx, proj, [
            { x: bx - 10, y: hy - 9, z: 7 },
            { x: bx, y: hy - 14, z: 8 },
            { x: bx + 10, y: hy - 9, z: 7 },
            { x: bx + 11, y: hy + 4 + roar, z: 8 },
            { x: bx + 6, y: hy + 9 + roar, z: 8 },
            { x: bx - 6, y: hy + 9 + roar, z: 8 },
            { x: bx - 11, y: hy + 4 + roar, z: 8 },
          ], mixColor(P, '#1C1410', 0.4), A, H, { glow: actionEnv.charge * 0.5, lineWidth: 1.3 });
          const eL = proj({ x: bx - 4, y: hy - 2, z: 10 });
          const eR = proj({ x: bx + 4, y: hy - 2, z: 10 });
          drawEye(ctx, eL.sx, eL.sy, 1.7 * eL.factor, eyesClosedNow, H);
          drawEye(ctx, eR.sx, eR.sy, 1.7 * eR.factor, eyesClosedNow, H);
          if (isSpecial) {
            const mp = proj({ x: bx, y: hy + 5 + roar * 0.5, z: 10 });
            const mf = mp.factor;
            ctx.fillStyle = '#450A0A';
            ctx.beginPath();
            ctx.moveTo(mp.sx - 4.5 * mf, mp.sy - 2 * mf);
            ctx.lineTo(mp.sx + 4.5 * mf, mp.sy - 2 * mf);
            ctx.lineTo(mp.sx + 3.5 * mf, mp.sy + (2.5 + roar) * mf);
            ctx.lineTo(mp.sx - 3.5 * mf, mp.sy + (2.5 + roar) * mf);
            ctx.closePath();
            ctx.fill();
            // Fangs
            ctx.fillStyle = '#FEF3C7';
            ctx.beginPath();
            ctx.moveTo(mp.sx - 3 * mf, mp.sy - 2 * mf);
            ctx.lineTo(mp.sx - 2 * mf, mp.sy + 0.5 * mf);
            ctx.lineTo(mp.sx - 1 * mf, mp.sy - 2 * mf);
            ctx.moveTo(mp.sx + 1 * mf, mp.sy - 2 * mf);
            ctx.lineTo(mp.sx + 2 * mf, mp.sy + 0.5 * mf);
            ctx.lineTo(mp.sx + 3 * mf, mp.sy - 2 * mf);
            ctx.fill();
          }
        });

      // ================================================================
      // 6. WAR TITAN (titan) — Geometric armored cuirass + angular pauldrons + greatsword + crested helm
      // ================================================================
      } else if (arch === 'titan') {
        const bx = gait.bodyShift * 0.25;
        const by = breath * 0.55 - gait.bodyBob * 0.4;
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const lm = gait.limbs[i] || { swing: 0, lift: 0 };
          push(side * 3, () => {
            drawIKLimb(
              ctx, proj,
              { x: side * 10 + bx, y: 10, z: side * 3 },
              { x: side * 12 + lm.swing * 5.5, y: 33 - lm.lift * 4.5, z: side * 3 },
              12, 13, 1, 8.0, P, mixColor(P, A, 0.35), H, { footType: 'boot', footDir: side }
            );
          });
        }
        // Geometric chiseled armor cuirass + waist faulds + angular pauldrons
        push(0, () => {
          drawHull(ctx, proj, [
            { x: bx - 17, y: -15 + by, z: 1 },
            { x: bx, y: -20 + by, z: 3 },
            { x: bx + 17, y: -15 + by, z: 1 },
            { x: bx + 11, y: 12 + by, z: 2 },
            { x: bx, y: 16 + by, z: 3 },
            { x: bx - 11, y: 12 + by, z: 2 },
          ], P, A, H, { glow: actionEnv.charge * 0.4, lineWidth: 1.35 });
          // Spiked shoulder pauldrons
          for (const side of [-1, 1]) {
            drawHull(ctx, proj, [
              { x: bx + side * 11, y: -19 + by, z: 3 },
              { x: bx + side * 26, y: -13 + by, z: 2 },
              { x: bx + side * 22, y: -2 + by, z: 2 },
              { x: bx + side * 13, y: -4 + by, z: 3 },
            ], P, A, H, { lineWidth: 1.25 });
          }
          // Glowing chest core diamond
          drawHull(ctx, proj, [
            { x: bx, y: -10 + by, z: 5 },
            { x: bx + 5, y: -3 + by, z: 5 },
            { x: bx, y: 4 + by, z: 5 },
            { x: bx - 5, y: -3 + by, z: 5 },
          ], '#2D0A14', A, H, { glow: 0.65 + actionEnv.charge * 0.8, lineWidth: 1.1 });
        });
        // Armored arms + colossal greatsword
        for (const side of [-1, 1]) {
          const target = {
            x: side * (22 + (isSpecial && side === 1 ? 4 : 0)),
            y: side === 1 && isSpecial ? -12 : 6 + Math.sin(t * 2.2 + side) * 2,
            z: side === 1 ? 7 : 3,
          };
          push(target.z, () => {
            const ik = drawIKLimb(ctx, proj, { x: side * 17 + bx, y: -11 + by, z: 1 }, target, 13, 13, side, 6.2, P, A, H, { footType: 'fist', footDir: side });
            if (side === 1) {
              const swing = isSpecial ? -0.95 + actionEnv.intensity * 1.45 : -0.18;
              const sx = ik.end.x, sy = ik.end.y;
              const dx = Math.sin(swing), dy = -Math.cos(swing);
              const nx = -dy, ny = dx;
              ctx.save();
              ctx.fillStyle = mixColor(A, H, 0.5);
              ctx.strokeStyle = H;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(sx + nx * 3.5, sy + ny * 3.5);
              ctx.lineTo(sx + dx * 38 + nx * 2.5, sy + dy * 38 + ny * 2.5);
              ctx.lineTo(sx + dx * 47, sy + dy * 47);
              ctx.lineTo(sx + dx * 38 - nx * 2.5, sy + dy * 38 - ny * 2.5);
              ctx.lineTo(sx - nx * 3.5, sy - ny * 3.5);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              // Crossguard
              ctx.strokeStyle = A;
              ctx.lineWidth = 3.2;
              ctx.beginPath();
              ctx.moveTo(sx - nx * 9 + dx * 3, sy - ny * 9 + dy * 3);
              ctx.lineTo(sx + nx * 9 + dx * 3, sy + ny * 9 + dy * 3);
              ctx.stroke();
              ctx.restore();
            }
          });
        }
        // Crested war-helm with blazing horizontal visor
        push(10, () => {
          const hy = -25 + breath * 0.65;
          // Helm crest plume
          drawHull(ctx, proj, [
            { x: bx - 2.5, y: hy - 18, z: 7 },
            { x: bx + 2.5, y: hy - 18, z: 7 },
            { x: bx + 3.5, y: hy - 8, z: 8 },
            { x: bx - 3.5, y: hy - 8, z: 8 },
          ], P, A, H, { lineWidth: 1 });
          drawHull(ctx, proj, [
            { x: bx - 8, y: hy - 9, z: 7 },
            { x: bx + 8, y: hy - 9, z: 7 },
            { x: bx + 10, y: hy + 2, z: 8 },
            { x: bx, y: hy + 8, z: 8 },
            { x: bx - 10, y: hy + 2, z: 8 },
          ], '#1C1013', A, H, { glow: actionEnv.charge * 0.65, lineWidth: 1.3 });
          const vL = proj({ x: bx - 6, y: hy - 1.5, z: 10 });
          const vR = proj({ x: bx + 6, y: hy - 1.5, z: 10 });
          ctx.strokeStyle = '#FF4D6D';
          ctx.lineWidth = 2.4 * vL.factor;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vL.sx, vL.sy);
          ctx.lineTo(vR.sx, vR.sy);
          ctx.stroke();
        });

      // ================================================================
      // 7. BEHEMOTH — Massive hunched mountain-back armored quadruped + curved horns
      // ================================================================
      } else if (arch === 'behemoth') {
        const bx = gait.bodyShift * 0.3;
        const by = breath * 0.5 - gait.bodyBob * 0.4;
        for (let i = 0; i < 4; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const frontX = i >= 2 ? 12 : -15;
          const lm = gait.limbs[i] || { swing: 0, lift: 0 };
          push(frontX * 0.15 + side * 2, () => {
            drawIKLimb(
              ctx, proj,
              { x: frontX + bx, y: 12, z: side * 8 },
              { x: frontX + lm.swing * 5.5, y: 33 - lm.lift * 4.5, z: side * 8 },
              11, 12, i >= 2 ? -1 : 1, 8.6, P, mixColor(P, A, 0.3), H, { footType: 'boot', footDir: 1 }
            );
          });
        }
        // Jagged stone mountain armor plates & hunched quadruped torso
        push(0, () => {
          drawHull(ctx, proj, [
            { x: bx - 22, y: -6 + by, z: -2 },
            { x: bx - 10, y: -22 + by, z: -1 },
            { x: bx + 6, y: -18 + by, z: 0 },
            { x: bx + 14, y: -4 + by, z: -1 },
            { x: bx - 2, y: -2 + by, z: -1 },
          ], P, A, H, { lineWidth: 1.2 });
          drawHull(ctx, proj, [
            { x: bx - 28, y: 16 + by, z: 0 },
            { x: bx - 24, y: -4 + by, z: 1 },
            { x: bx - 4, y: -14 + by, z: 2 },
            { x: bx + 18, y: -7 + by, z: 2 },
            { x: bx + 24, y: 14 + by, z: 2 },
            { x: bx + 12, y: 20 + by, z: 1 },
            { x: bx - 18, y: 20 + by, z: 1 },
          ], P, mixColor(P, A, 0.4), H, { glow: actionEnv.charge * 0.4, lineWidth: 1.4 });
        });
        // Low-slung armored bull-horned head
        push(10, () => {
          const hy = 4 + by + (isSpecial ? 6 : 0);
          drawHull(ctx, proj, [
            { x: bx + 14, y: hy - 8, z: 5 },
            { x: bx + 28, y: hy - 6, z: 6 },
            { x: bx + 32, y: hy + 5, z: 6 },
            { x: bx + 24, y: hy + 11, z: 6 },
            { x: bx + 12, y: hy + 9, z: 5 },
          ], mixColor(P, '#20160A', 0.42), A, H, { glow: actionEnv.charge * 0.5, lineWidth: 1.25 });
          // Massive forward-swept twin curved horns
          const hb = proj({ x: bx + 19, y: hy - 7, z: 7 });
          const hl = 19 * anatomy.hornScale * hb.factor;
          ctx.strokeStyle = H;
          ctx.lineWidth = 3.0 * hb.factor;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(hb.sx, hb.sy);
          ctx.quadraticCurveTo(hb.sx + hl * 0.85, hb.sy - hl * 0.3, hb.sx + hl * 0.65, hb.sy - hl * 1.05);
          ctx.stroke();
          const e = proj({ x: bx + 24, y: hy - 1, z: 8 });
          drawEye(ctx, e.sx, e.sy, 1.8 * e.factor, eyesClosedNow, '#FEF08A');
        });

      // ================================================================
      // 8. BABY GRIFFIN (griffin) — Horizontal lion body + feathered chest + 4 limbs + eagle beak head
      // ================================================================
      } else if (arch === 'griffin') {
        const span = 34 * anatomy.wingSpan * (isSpecial ? 1.15 : 1);
        drawArticulatedWing(ctx, push, { x: -4, y: -4 + breath * 0.4, z: -6 }, -1, span, flap, wingFold, P, A, H, { feathered: true });
        drawArticulatedWing(ctx, push, { x: 2, y: -6 + breath * 0.4, z: 4 }, 1, span * 0.96, flap + 0.25, wingFold, P, A, H, { feathered: true });

        // Tufted lion tail
        const tail = bio.solveWaveChain({ x: -16, y: 6, z: -4 }, 4, 7.5, t, {
          dirX: -0.92, dirY: -0.25, waveFreq: 3.1, amp: 5.5, curl: sleepEnv.coil || 0,
        });
        push(-5, () => {
          const pts = drawTaperedChain(ctx, proj, tail, 5.2, 2.2, P, A, H);
          if (pts.length) {
            const tp = pts[pts.length - 1];
            ctx.fillStyle = A;
            ctx.beginPath();
            ctx.moveTo(tp.sx, tp.sy);
            ctx.lineTo(tp.sx - 6 * tp.factor, tp.sy - 4 * tp.factor);
            ctx.lineTo(tp.sx - 5 * tp.factor, tp.sy + 4 * tp.factor);
            ctx.closePath();
            ctx.fill();
          }
        });

        // 4 articulated limbs (front eagle talons + rear lion paws!)
        if (!isFlying) {
          for (let i = 0; i < 4; i++) {
            const front = i >= 2;
            const side = i % 2 === 0 ? -1 : 1;
            const rootX = front ? 9 : -13;
            const lm = gait.limbs[i] || { swing: 0, lift: 0 };
            push(side * 2, () => {
              drawIKLimb(
                ctx, proj,
                { x: rootX, y: 10, z: side * 4 },
                { x: rootX + lm.swing * 5, y: 29 - lm.lift * 4, z: side * 4 },
                9.5, 10, front ? 1 : -1, front ? 4.4 : 5.0, P, A, H, { footType: 'talon', footDir: 1 }
              );
            });
          }
        }

        // Horizontal muscular lion torso + proud feathered chest ruff
        push(0, () => {
          const by = breath * 0.45;
          drawHull(ctx, proj, [
            { x: -19, y: 2 + by, z: 0 },
            { x: -8, y: -4 + by, z: 1 },
            { x: 10, y: -7 + by, z: 2 },
            { x: 18, y: 3 + by, z: 3 },
            { x: 11, y: 14 + by, z: 2 },
            { x: -12, y: 13 + by, z: 1 },
            { x: -20, y: 9 + by, z: 0 },
          ], P, A, H, { glow: actionEnv.charge * 0.35, lineWidth: 1.25 });
        });

        // Sculpted eagle head, ear tufts & sharp hooked golden beak!
        push(8, () => {
          const tuck = sleepEnv.headTuck || 0;
          const hx = 14 - tuck * 8;
          const hy = -12 + breath * 0.55 + tuck * 9;
          // Ear feather tufts
          drawHull(ctx, proj, [
            { x: hx - 6, y: hy - 6, z: 6 },
            { x: hx - 12, y: hy - 14, z: 5 },
            { x: hx - 1, y: hy - 9, z: 6 },
          ], P, A, H, { lineWidth: 0.9 });
          // Eagle cranium
          drawHull(ctx, proj, [
            { x: hx - 9, y: hy - 4, z: 6 },
            { x: hx - 2, y: hy - 10, z: 7 },
            { x: hx + 8, y: hy - 7, z: 7 },
            { x: hx + 11, y: hy + 1, z: 7 },
            { x: hx + 4, y: hy + 7, z: 7 },
            { x: hx - 8, y: hy + 5, z: 6 },
          ], P, A, H, { glow: actionEnv.charge * 0.5, lineWidth: 1.2 });
          // Hooked sharp beak
          drawHull(ctx, proj, [
            { x: hx + 8, y: hy - 3, z: 8 },
            { x: hx + 19, y: hy + 0.5, z: 8 },
            { x: hx + 15, y: hy + 5, z: 8 },
            { x: hx + 8, y: hy + 3, z: 8 },
          ], '#D97706', '#FDE68A', '#FFFBEB', { lineWidth: 0.85 });
          const eye = proj({ x: hx + 3, y: hy - 2.5, z: 9 });
          drawEye(ctx, eye.sx, eye.sy, 1.8 * eye.factor, eyesClosedNow, '#FFF7CC');
        });

      // ================================================================
      // 9. PHOENIX — Sleek avian firebird chest + sweeping triple tail plumes + crested beak head
      // ================================================================
      } else if (arch === 'phoenix') {
        const span = 42 * anatomy.wingSpan * (isSpecial ? 1.18 : 1);
        drawArticulatedWing(ctx, push, { x: -6, y: -6 + breath * 0.4, z: -3 }, -1, span, flap, wingFold, P, A, H, { feathered: true });
        drawArticulatedWing(ctx, push, { x: 6, y: -6 + breath * 0.4, z: -3 }, 1, span, flap, wingFold, P, A, H, { feathered: true });

        // Flowing triple fiery tail plumes
        for (const spread of [-0.6, 0, 0.6]) {
          const tail = bio.solveWaveChain({ x: spread * 4, y: 12, z: -4 }, 4, 8.5, t + spread, {
            dirX: spread * 0.72, dirY: 1.0, waveFreq: 3.2, amp: 6, curl: sleepEnv.coil || 0,
          });
          push(-4, () => {
            drawTaperedChain(ctx, proj, tail, 6.2, 1.2, spread === 0 ? A : P, A, H, { glow: 0.35 + actionEnv.charge * 0.6 });
          });
        }

        // Sleek teardrop avian chest
        push(0, () => {
          const by = breath * 0.45;
          drawHull(ctx, proj, [
            { x: 0, y: -18 + by, z: 1 },
            { x: 10, y: -7 + by, z: 2 },
            { x: 8, y: 8 + by, z: 2 },
            { x: 0, y: 18 + by, z: 1 },
            { x: -8, y: 8 + by, z: 2 },
            { x: -10, y: -7 + by, z: 2 },
          ], P, A, H, { glow: 0.3 + actionEnv.charge * 0.7, lineWidth: 1.25 });
          // Solar flame core diamond
          drawHull(ctx, proj, [
            { x: 0, y: -8 + by, z: 4 },
            { x: 4.5, y: 0 + by, z: 4 },
            { x: 0, y: 8 + by, z: 4 },
            { x: -4.5, y: 0 + by, z: 4 },
          ], A, '#FDE68A', '#FFFFFF', { glow: 0.65, stroke: false });
        });

        // Crowned fiery avian head & sharp beak
        push(8, () => {
          const tuck = sleepEnv.headTuck || 0;
          const hy = -23 + breath * 0.55 + tuck * 8;
          // Triple crown crest
          for (const off of [-6, 0, 6]) {
            drawHull(ctx, proj, [
              { x: off * 0.45, y: hy - 5, z: 6 },
              { x: off * 1.4, y: hy - 18 - (off === 0 ? 4 : 0), z: 5 },
              { x: off * 0.45 + 2.5, y: hy - 5, z: 6 },
            ], A, H, '#FFFFFF', { glow: 0.4, stroke: false });
          }
          drawHull(ctx, proj, [
            { x: -7, y: hy - 4, z: 6 },
            { x: 0, y: hy - 9, z: 7 },
            { x: 7, y: hy - 4, z: 7 },
            { x: 14, y: hy + 0, z: 7 },
            { x: 6, y: hy + 5, z: 7 },
            { x: -6, y: hy + 4, z: 6 },
          ], P, A, H, { glow: 0.4 + actionEnv.charge * 0.7, lineWidth: 1.15 });
          const eye = proj({ x: 3.5, y: hy - 2, z: 9 });
          drawEye(ctx, eye.sx, eye.sy, 1.6 * eye.factor, eyesClosedNow, '#FFF7ED');
          if (isSpecial && actionEnv.stage === 'execution') {
            drawBreathBeam(ctx, { sx: eye.sx + 9 * eye.factor, sy: eye.sy + 3 }, 0.92, -0.18, 42, actionEnv.release, '#FEF3C7', '#F97316');
          }
        });

      // ================================================================
      // 10. COSMIC DRAGON — Faceted wyrm torso + starlit membraned wings + horned diamond skull
      // ================================================================
      } else if (arch === 'dragon') {
        const span = 44 * anatomy.wingSpan * (isSpecial ? 1.16 : 1);
        drawArticulatedWing(ctx, push, { x: -7, y: -6 + breath * 0.4, z: -4 }, -1, span, flap, wingFold, P, A, H, { feathered: false, starry: true });
        drawArticulatedWing(ctx, push, { x: 7, y: -6 + breath * 0.4, z: -4 }, 1, span, flap, wingFold, P, A, H, { feathered: false, starry: true });

        const tail = bio.solveWaveChain({ x: -2, y: 16, z: -4 }, 5, 8.2, t, {
          dirX: -0.92, dirY: 0.35, waveFreq: 2.8, amp: 7, curl: sleepEnv.coil || 0,
        });
        push(-5, () => {
          const pts = drawTaperedChain(ctx, proj, tail, 9, 2.2, P, A, H, { ridge: true, glow: actionEnv.charge * 0.4 });
          if (pts.length) {
            const tp = pts[pts.length - 1];
            ctx.fillStyle = H;
            ctx.beginPath();
            ctx.moveTo(tp.sx, tp.sy);
            ctx.lineTo(tp.sx - 8 * tp.factor, tp.sy - 4 * tp.factor);
            ctx.lineTo(tp.sx - 11 * tp.factor, tp.sy + 2 * tp.factor);
            ctx.lineTo(tp.sx - 4 * tp.factor, tp.sy + 5 * tp.factor);
            ctx.closePath();
            ctx.fill();
          }
        });

        // Armored diamond wyrm chest + constellation core
        push(0, () => {
          const by = breath * 0.5;
          drawHull(ctx, proj, [
            { x: 0, y: -19 + by, z: 2 },
            { x: 13, y: -5 + by, z: 3 },
            { x: 9, y: 12 + by, z: 2 },
            { x: 0, y: 21 + by, z: 1 },
            { x: -9, y: 12 + by, z: 2 },
            { x: -13, y: -5 + by, z: 3 },
          ], P, A, H, { glow: 0.35 + actionEnv.charge * 0.7, lineWidth: 1.35 });
          drawHull(ctx, proj, [
            { x: 0, y: -6 + by, z: 5 },
            { x: 4, y: 0 + by, z: 5 },
            { x: 0, y: 6 + by, z: 5 },
            { x: -4, y: 0 + by, z: 5 },
          ], '#C7D2FE', '#FFFFFF', '#FFFFFF', { glow: 0.75, stroke: false });
        });

        // Horned diamond wyrm skull
        push(8, () => {
          const hy = -25 + breath * 0.6;
          for (const side of [-1, 1]) {
            drawHull(ctx, proj, [
              { x: side * 5, y: hy - 5, z: 6 },
              { x: side * 16, y: hy - 18, z: 4 },
              { x: side * 8, y: hy - 1, z: 6 },
            ], A, H, '#FFFFFF', { lineWidth: 0.85 });
          }
          drawHull(ctx, proj, [
            { x: 0, y: hy - 12, z: 8 },
            { x: 9, y: hy - 2, z: 8 },
            { x: 0, y: hy + 8, z: 8 },
            { x: -9, y: hy - 2, z: 8 },
          ], P, A, H, { glow: 0.45 + actionEnv.charge * 0.8, lineWidth: 1.25 });
          const eL = proj({ x: -3.5, y: hy - 1.5, z: 10 });
          const eR = proj({ x: 3.5, y: hy - 1.5, z: 10 });
          drawEye(ctx, eL.sx, eL.sy, 1.6 * eL.factor, eyesClosedNow, '#FFFFFF');
          drawEye(ctx, eR.sx, eR.sy, 1.6 * eR.factor, eyesClosedNow, '#FFFFFF');
          if (isSpecial && actionEnv.stage === 'execution') {
            drawBreathBeam(ctx, { sx: eR.sx + 5, sy: eR.sy + 4 }, 0.92, -0.18, 44, actionEnv.release, '#FFFFFF', A);
          }
        });

      // ================================================================
      // 11. WORLD EATER — Monolithic jagged dread chassis + event-horizon ring + tattered void wings
      // ================================================================
      } else if (arch === 'world_eater') {
        const span = 46 * anatomy.wingSpan * (isSpecial ? 1.18 : 1);
        drawArticulatedWing(ctx, push, { x: -8, y: -8 + breath * 0.4, z: -5 }, -1, span, flap, wingFold, P, A, H, { feathered: false, tattered: true });
        drawArticulatedWing(ctx, push, { x: 8, y: -8 + breath * 0.4, z: -5 }, 1, span, flap, wingFold, P, A, H, { feathered: false, tattered: true });

        // Rotating event-horizon ring
        for (let r = 0; r < Math.max(1, anatomy.ringCount); r++) {
          const radius = 36 + r * 9;
          const tilt = -0.3 + t * (isSpecial ? 1.6 : 0.42) * (r % 2 === 0 ? 1 : -1);
          push(r === 0 ? -12 : 12, () => {
            const c = proj({ x: 0, y: -2, z: 0 });
            ctx.save();
            ctx.translate(c.sx, c.sy);
            ctx.rotate(tilt);
            ctx.strokeStyle = A;
            ctx.lineWidth = 1.8 + (isSpecial ? 0.9 : 0);
            ctx.globalAlpha = 0.72;
            ctx.setLineDash([12, 6]);
            ctx.beginPath();
            ctx.ellipse(0, 0, radius * c.factor, radius * 0.32 * c.factor, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          });
        }

        // Monolithic jagged armor hull + singularity void core
        push(0, () => {
          const by = breath * 0.5;
          drawHull(ctx, proj, [
            { x: 0, y: -24 + by, z: 2 },
            { x: 20, y: -6 + by, z: 3 },
            { x: 13, y: 24 + by, z: 2 },
            { x: 0, y: 34 + by, z: 1 },
            { x: -13, y: 24 + by, z: 2 },
            { x: -20, y: -6 + by, z: 3 },
          ], '#160921', P, H, { glow: 0.45 + actionEnv.charge * 0.8, lineWidth: 1.4 });
          // Singularity void core diamond fissure
          drawHull(ctx, proj, [
            { x: 0, y: -9 + by, z: 5 },
            { x: 9, y: 0 + by, z: 5 },
            { x: 0, y: 9 + by, z: 5 },
            { x: -9, y: 0 + by, z: 5 },
          ], '#06020A', A, H, { glow: 0.85, lineWidth: 1.8 });
          const c = proj({ x: 0, y: 0 + by, z: 6 });
          ctx.fillStyle = H;
          ctx.beginPath();
          ctx.arc(c.sx, c.sy, 3.2 * c.factor, 0, Math.PI * 2);
          ctx.fill();
        });

        // Crowned dread helm with glowing slit visor
        push(10, () => {
          const hy = -27 + breath * 0.55;
          drawHull(ctx, proj, [
            { x: -11, y: hy + 2, z: 7 },
            { x: -6, y: hy - 14, z: 7 },
            { x: 0, y: hy - 6, z: 8 },
            { x: 6, y: hy - 14, z: 7 },
            { x: 11, y: hy + 2, z: 7 },
            { x: 0, y: hy + 10, z: 8 },
          ], '#1D0B2B', A, H, { glow: 0.55 + actionEnv.charge * 0.7, lineWidth: 1.3 });
          const vL = proj({ x: -6.5, y: hy + 1, z: 10 });
          const vR = proj({ x: 6.5, y: hy + 1, z: 10 });
          ctx.strokeStyle = '#E9D5FF';
          ctx.lineWidth = 2.2 * vL.factor;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vL.sx, vL.sy);
          ctx.lineTo(vR.sx, vR.sy);
          ctx.stroke();
        });

      // ================================================================
      // 12. THE ETERNAL GOD (celestial) — Seraphic ascending silhouette + multi-pair wings + 3 mandala rings + halo
      // ================================================================
      } else {
        const pairs = Math.max(1, anatomy.wingPairs || 1);
        for (let wp = 0; wp < pairs; wp++) {
          const span = (38 + wp * 11) * anatomy.wingSpan * (isSpecial ? 1.15 : 1);
          const rootY = -4 - wp * 8 + breath * 0.4;
          drawArticulatedWing(ctx, push, { x: -7, y: rootY, z: -4 - wp * 4 }, -1, span, flap + wp * 0.35, wingFold, P, A, H, { feathered: true });
          drawArticulatedWing(ctx, push, { x: 7, y: rootY, z: -4 - wp * 4 }, 1, span, flap + wp * 0.35, wingFold, P, A, H, { feathered: true });
        }

        // 1 -> 3 counter-rotating celestial mandala rings
        for (let r = 0; r < anatomy.ringCount; r++) {
          const radius = 35 + r * 9;
          const tilt = (r === 1 ? 0.55 : -0.35) + t * (isSpecial ? 1.7 : 0.45) * (r % 2 === 0 ? 1 : -1);
          push(r === 0 ? -12 : 12, () => {
            const c = proj({ x: 0, y: -3, z: 0 });
            ctx.save();
            ctx.translate(c.sx, c.sy);
            ctx.rotate(tilt);
            ctx.strokeStyle = r % 2 === 0 ? A : H;
            ctx.lineWidth = 1.6 + (isSpecial ? 0.8 : 0);
            ctx.globalAlpha = 0.78;
            ctx.setLineDash(r === 0 ? [10, 5] : []);
            ctx.beginPath();
            ctx.ellipse(0, 0, radius * c.factor, radius * 0.34 * c.factor, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          });
        }

        // Graceful gesturing arms
        for (const side of [-1, 1]) {
          const target = {
            x: side * (20 + (isSpecial ? 6 : 0)),
            y: -4 + Math.sin(t * 1.4 + side) * 4 - (isSpecial ? 9 : 0),
            z: 6,
          };
          push(6, () => {
            drawIKLimb(ctx, proj, { x: side * 10, y: -11, z: 1 }, target, 10, 10, side, 4.0, P, A, H, { footType: 'talon', footDir: side });
          });
        }

        // Ascending seraphic prism silhouette + glowing divine core
        push(0, () => {
          const by = breath * 0.45;
          drawHull(ctx, proj, [
            { x: 0, y: -22 + by, z: 2 },
            { x: 14, y: -4 + by, z: 3 },
            { x: 8, y: 26 + by, z: 2 },
            { x: 0, y: 34 + by, z: 1 },
            { x: -8, y: 26 + by, z: 2 },
            { x: -14, y: -4 + by, z: 3 },
          ], P, A, H, { glow: 0.55 + actionEnv.charge * 0.8, lineWidth: 1.4 });
          drawHull(ctx, proj, [
            { x: 0, y: -9 + by, z: 5 },
            { x: 6, y: 0 + by, z: 5 },
            { x: 0, y: 9 + by, z: 5 },
            { x: -6, y: 0 + by, z: 5 },
          ], '#FEF9C3', '#FFFFFF', '#FFFFFF', { glow: 0.85, stroke: false });
        });

        // Radiant halo & serene crown head
        push(10, () => {
          const hy = -27 + breath * 0.55;
          const halo = proj({ x: 0, y: hy, z: 5 });
          ctx.save();
          ctx.strokeStyle = H;
          ctx.lineWidth = 1.6 * halo.factor;
          ctx.shadowColor = H;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(halo.sx, halo.sy, 11.5 * halo.factor, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          drawHull(ctx, proj, [
            { x: 0, y: hy - 8, z: 8 },
            { x: 6, y: hy, z: 8 },
            { x: 0, y: hy + 8, z: 8 },
            { x: -6, y: hy, z: 8 },
          ], '#FFFBEB', H, '#FFFFFF', { glow: 0.65, lineWidth: 1.1 });
        });
      }

      drawList.sort((a, b) => a.z - b.z);
      for (const item of drawList) item.fn(proj);

      // Environmental particles (gravitational pull inward for void!)
      if (!opts.reducedEffects) {
        const pullIn = arch === 'world_eater';
        ctx.fillStyle = anatomy.accentLight;
        for (const p of particles) {
          p.life += dt * 0.55;
          if (p.life >= 1) {
            p.life = 0;
            p.x = (Math.random() - 0.5) * 86;
            p.y = pullIn ? (Math.random() - 0.5) * 70 : 28;
          }
          if (pullIn) {
            p.x *= 0.96;
            p.y *= 0.96;
          } else {
            p.y += p.vy * dt * 0.65;
            p.x += p.vx * dt * 0.25;
          }
          const alpha = Math.sin(p.life * Math.PI) * (0.45 + actionEnv.charge * 0.45);
          const pr = proj(p);
          ctx.globalAlpha = Math.max(0, Math.min(0.9, alpha));
          ctx.beginPath();
          ctx.arc(pr.sx, pr.sy, p.size * pr.factor, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    }

    function loop(ts) {
      if (!alive) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      if (!opts.paused && !offscreen) {
        elapsed += dt;
        renderFrame(dt);
      }
      if (!opts.reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    }

    renderFrame(0.016);
    if (!opts.reducedMotion) rafId = requestAnimationFrame(loop);

    return {
      canvas,
      update(patch = {}) {
        if (patch.state !== undefined) opts.state = patch.state;
        if (patch.isRare !== undefined) opts.isRare = Boolean(patch.isRare);
        if (patch.tier !== undefined) opts.tier = Number(patch.tier || 1);
        if (patch.paused !== undefined) opts.paused = Boolean(patch.paused);
        if (patch.reducedEffects !== undefined) opts.reducedEffects = Boolean(patch.reducedEffects);
        if (opts.reducedMotion) renderFrame(0.016);
      },
      destroy() {
        alive = false;
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        if (io) { io.disconnect(); io = null; }
        if (canvas.parentElement) canvas.remove();
      },
    };
  }

  return Object.freeze({ rotate3D, project3D, computeTierAnatomy, mount });
});
