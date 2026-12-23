/**
 * GemStreak v2.2.0 — Procedural 3D-Projected Biomechanical Canvas Engine.
 *
 * Driven purely by `creature.anatomy3d`, `creature.locomotionProfiles`,
 * `creature.sleepPose`, and shared `biomechanics.js` solvers:
 * - Analytical 2-bone IK limbs (`solveTwoBoneIK`) with ground contact & weight transfer.
 * - 3-joint articulated feathered/membraned wings (`solveWingJoints`) with sleep folding.
 * - Travelling-wave chains (`solveWaveChain`) for serpentine spines, tails & tentacles.
 * - Independent per-head AI brains (`createHeadBrains` / `stepHeadBrains`) for multi-headed beasts.
 * - Smooth Preparation -> Execution -> Recovery envelope (`evaluateActionPhase`).
 * - Smooth Sleep / Wake pose transitions (`computeSleepEnvelope`).
 * - Mouth-originating volumetric breath beams (Atomic, Solar Flame, Cosmic, Venom, Tidal).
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

  function drawLitSphere(ctx, sx, sy, r, primary, accent, highlight, glow = 0) {
    if (r <= 0.5) return;
    if (glow > 0.03) {
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = Math.min(26, glow * 20);
    }
    const grad = ctx.createRadialGradient(sx - r * 0.36, sy - r * 0.38, r * 0.08, sx, sy, r);
    grad.addColorStop(0, mixColor(accent, highlight, 0.65));
    grad.addColorStop(0.45, accent);
    grad.addColorStop(0.82, primary);
    grad.addColorStop(1, mixColor(primary, '#05070B', 0.74));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = mixColor(accent, highlight, 0.55);
    ctx.lineWidth = Math.max(0.6, r * 0.07);
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.92, -Math.PI * 0.85, -Math.PI * 0.25);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (glow > 0.03) ctx.restore();
  }

  function drawEye(ctx, x, y, r, closed, color) {
    if (closed) {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.8, r * 0.65);
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawIKLimb(ctx, proj, root3, target3, len1, len2, bendDir, thickness, primary, accent, highlight) {
    const r2 = proj(root3);
    const t2 = proj(target3);
    const ik = bio.solveTwoBoneIK(
      { x: r2.sx, y: r2.sy },
      { x: t2.sx, y: t2.sy },
      len1 * r2.factor,
      len2 * r2.factor,
      bendDir
    );
    ctx.strokeStyle = mixColor(primary, accent, 0.42);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.5, thickness * r2.factor);
    ctx.beginPath();
    ctx.moveTo(ik.root.x, ik.root.y);
    ctx.lineTo(ik.joint.x, ik.joint.y);
    ctx.lineTo(ik.end.x, ik.end.y);
    ctx.stroke();
    drawLitSphere(ctx, ik.joint.x, ik.joint.y, thickness * 0.48 * r2.factor, primary, accent, highlight, 0);
    drawLitSphere(ctx, ik.end.x, ik.end.y, thickness * 0.52 * r2.factor, primary, accent, highlight, 0);
    return ik;
  }

  function drawArticulatedWing(ctx, push, shoulder, side, span, flap, foldRatio, primary, accent, highlight, feathered = true) {
    const w = bio.solveWingJoints(shoulder, side, span, flap, foldRatio);
    const avgZ = (w.elbow.z + w.wrist.z + w.tip.z) / 3;
    push(avgZ, (proj) => {
      const s = proj(w.shoulder), e = proj(w.elbow), wr = proj(w.wrist), tip = proj(w.tip);
      // Membrane / feather fan surface
      ctx.beginPath();
      ctx.moveTo(s.sx, s.sy);
      ctx.lineTo(e.sx, e.sy);
      ctx.lineTo(wr.sx, wr.sy);
      ctx.lineTo(tip.sx, tip.sy);
      const dropScale = (1 - foldRatio * 0.65) * s.factor;
      ctx.lineTo(wr.sx - side * 4 * s.factor, wr.sy + (feathered ? 15 : 19) * dropScale);
      ctx.lineTo(e.sx - side * 5 * s.factor, e.sy + (feathered ? 14 : 17) * dropScale);
      ctx.closePath();

      const grad = ctx.createLinearGradient(s.sx, s.sy, tip.sx, tip.sy);
      grad.addColorStop(0, mixColor(primary, accent, 0.35));
      grad.addColorStop(0.65, accent);
      grad.addColorStop(1, mixColor(accent, highlight, 0.5));
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.94;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = mixColor(accent, highlight, 0.58);
      ctx.lineWidth = 1;
      ctx.stroke();

      // Individual feather/membrane struts fanning off elbow/wrist joints
      ctx.strokeStyle = mixColor(primary, '#000000', 0.4);
      ctx.lineWidth = 0.85;
      for (const frac of [0.25, 0.5, 0.75, 1]) {
        const bx = wr.sx + (tip.sx - wr.sx) * frac;
        const by = wr.sy + (tip.sy - wr.sy) * frac;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - side * (4 + frac * 3) * s.factor, by + (14 - frac * 4) * dropScale);
        ctx.stroke();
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
    let lastHeadCount = 0;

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

      // Smooth Preparation -> Execution -> Recovery envelope
      if (isSpecial) {
        actionElapsed += dt;
      } else {
        actionElapsed = 0;
      }
      const actionEnv = isSpecial
        ? bio.evaluateActionPhase(Math.min(1, actionElapsed / Math.max(1.2, actionDurSec)))
        : { stage: 'idle', intensity: 0, charge: 0, release: 0 };

      // Smooth Sleep / Wake pose transition
      sleepRatio += ((isResting ? 1 : 0) - sleepRatio) * Math.min(1, dt * 2.2);
      const sleepEnv = bio.computeSleepEnvelope(creature.sleepPose || 'titan_crouch', sleepRatio);

      // Independent eye blinking (closed during sleep)
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        eyeClosed = !eyeClosed;
        blinkTimer = eyeClosed ? 0.14 : 2.6 + Math.random() * 3.8;
      }
      const eyesClosedNow = sleepEnv.eyeClose > 0.6 || eyeClosed;

      const cx = width * 0.5;
      const cy = height * (['serpent', 'phoenix', 'dragon', 'celestial', 'world_eater'].includes(anatomy.archetype) ? 0.5 : 0.58);
      const baseScale = anatomy.scale * (Math.min(width, height) / 128);

      const yaw =
        Math.sin(t * 0.45) * 0.16 +
        (isObserving ? Math.sin(t * 2.0) * 0.24 : 0) +
        (isSpecial && anatomy.archetype === 'celestial' ? Math.sin(t * 1.3) * 0.35 : 0);
      const pitch =
        Math.sin(t * 0.6) * 0.05 +
        (sleepEnv.bodyDrop || 0) * 0.02 +
        (isFlying ? -0.09 : 0);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Ground contact shadow responds dynamically to lift & sleep
      const lift =
        isFlying
          ? 16 + Math.sin(t * 5.2) * 4
          : ['phoenix', 'dragon', 'celestial', 'world_eater'].includes(anatomy.archetype)
            ? (8 + Math.sin(t * 2.0) * 4) * (1 - sleepRatio * 0.5)
            : isSpecial && anatomy.archetype === 'ape'
              ? actionEnv.release * 6
              : 0;
      const shadowY = height * 0.88;
      const shadowRx = Math.max(12, 30 * baseScale - lift * 0.42 + sleepRatio * 4);
      const sg = ctx.createRadialGradient(cx, shadowY, 2, cx, shadowY, shadowRx);
      sg.addColorStop(0, 'rgba(0,0,0,0.52)');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(cx, shadowY, shadowRx, Math.max(4, shadowRx * 0.22), 0, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic energy aura
      const auraGlow =
        (creature.behaviour.particleIntensity || 0.5) *
        (0.28 + anatomy.tier * 0.08 + actionEnv.charge * 0.45 + (opts.isRare && isSpecial ? 0.3 : 0));
      const ag = ctx.createRadialGradient(cx, cy - lift * 0.5, 4, cx, cy - lift * 0.5, 52 * baseScale);
      ag.addColorStop(0, mixColor(anatomy.accent, anatomy.accentLight, 0.3));
      ag.addColorStop(1, 'transparent');
      ctx.save();
      ctx.globalAlpha = Math.min(0.55, auraGlow * 0.5);
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(cx, cy - lift * 0.5, 52 * baseScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const drawList = [];
      const dropY = sleepEnv.bodyDrop || 0;
      const proj = (pt) => project3D(rotate3D({ x: pt.x, y: pt.y - lift + dropY, z: pt.z }, yaw, pitch), cx, cy, 260, baseScale);
      const push = (z, fn) => drawList.push({ z, fn });

      const breath = Math.sin(t * ((Math.PI * 2) / (creature.behaviour.breathFreqSec || 3.4))) * 2.5 * sleepEnv.breathScale;
      const flapFreq = isFlying ? 8.2 : isSpecial ? 6.2 : 2.6;
      const flap = Math.sin(t * flapFreq) * (isFlying ? 0.72 : 0.34) * (1 - (sleepEnv.wingFold || 0) * 0.9);
      const wingFold = sleepEnv.wingFold || 0;

      const arch = anatomy.archetype;
      const primaryProfile = (creature.locomotionProfiles && creature.locomotionProfiles[0]) || 'bipedal_walk';
      const gait = bio.solveGait(primaryProfile, t * (bio.LOCOMOTION_PROFILES[primaryProfile]?.stepFreq || 3.6), isWalking);

      // ---- Archetype Renderers Powered by biomechanics.js ----
      if (arch === 'hydra') {
        if (headBrains.length !== anatomy.headCount) {
          headBrains = bio.createHeadBrains(anatomy.headCount);
          lastHeadCount = anatomy.headCount;
        }
        void lastHeadCount;
        bio.stepHeadBrains(headBrains, dt, { sleeping: isResting, attacking: isSpecial });

        // Coiled base
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const pt = { x: Math.cos(ang) * 19, y: 24 + Math.sin(ang) * 5, z: Math.sin(ang) * 10 };
          push(pt.z, () => {
            const p = proj(pt);
            drawLitSphere(ctx, p.sx, p.sy, 11 * p.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.35);
          });
        }
        // Each head driven by its OWN independent brain (yaw, pitch, blink, jaw, forked tongue!)
        for (const h of headBrains) {
          const base = { x: h.spread * 10, y: 18, z: -Math.abs(h.spread) * 4 };
          const chain = bio.solveWaveChain(base, 4, 9.5, t + h.index * 1.4, {
            dirX: Math.sin(h.yaw),
            dirY: -0.95 + h.pitch * 0.7,
            amp: isResting ? 2 : 7,
            curl: isResting ? 0.5 : 0,
            waveFreq: 2.0 + (h.index % 3) * 0.4,
          });
          const tip = chain[chain.length - 1];
          push(tip.z, () => {
            const pts = chain.map(proj);
            ctx.strokeStyle = mixColor(anatomy.primary, anatomy.accent, 0.46);
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(4, 7.2 * pts[0].factor);
            ctx.beginPath();
            ctx.moveTo(pts[0].sx, pts[0].sy);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
            ctx.stroke();

            const hd = pts[pts.length - 1];
            drawLitSphere(ctx, hd.sx, hd.sy, 7.6 * hd.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.7);
            drawEye(ctx, hd.sx + h.spread * 2 * hd.factor, hd.sy - 1.6 * hd.factor, 1.5 * hd.factor, h.eyeClosed, anatomy.accentLight);

            // Forked tongue & elemental jaw opening
            if (h.tongueOut > 0.25) {
              ctx.strokeStyle = '#FB7185';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(hd.sx + 4 * hd.factor, hd.sy + 2.5 * hd.factor);
              ctx.lineTo(hd.sx + 10 * hd.factor, hd.sy + 4 * hd.factor);
              ctx.stroke();
            }
            if (isSpecial && actionEnv.release > 0.15 && h.index % 2 === 0) {
              drawBreathBeam(ctx, { sx: hd.sx + 5 * hd.factor, sy: hd.sy + 1 }, Math.sin(h.yaw) * 0.55 + 0.35, -0.1, 30, actionEnv.release * 0.75, '#D1FAE5', '#10B981');
            }
          });
        }
      } else if (arch === 'kraken') {
        const n = anatomy.tentacleCount;
        for (let i = 0; i < n; i++) {
          const spread = (i / Math.max(1, n - 1) - 0.5) * 2;
          const chain = bio.solveWaveChain({ x: spread * 8, y: 10, z: Math.sin(i) * 4 }, 5, 7.8, t + i * 0.85, {
            dirX: spread * 0.85,
            dirY: 0.75,
            waveFreq: isSpecial ? 4.2 : 1.9,
            amp: isSpecial ? 14 : 7,
            curl: sleepEnv.curl || (isSpecial ? -0.35 : 0.2),
          });
          push(chain[3].z, () => {
            const p2 = chain.map(proj);
            ctx.strokeStyle = mixColor(anatomy.primary, anatomy.accent, 0.45);
            ctx.lineCap = 'round';
            for (let s = 0; s < p2.length - 1; s++) {
              ctx.lineWidth = Math.max(1.8, (7.4 - s * 1.1) * p2[s].factor);
              ctx.beginPath();
              ctx.moveTo(p2[s].sx, p2[s].sy);
              ctx.lineTo(p2[s + 1].sx, p2[s + 1].sy);
              ctx.stroke();
              if (anatomy.tier >= 2 && s >= 1) {
                ctx.fillStyle = anatomy.accentLight;
                ctx.beginPath();
                ctx.arc(p2[s].sx, p2[s].sy + 1.8, Math.max(0.8, 1.3 * p2[s].factor), 0, Math.PI * 2);
                ctx.fill();
              }
            }
          });
        }
        push(2, () => {
          const m = proj({ x: 0, y: -12 + breath * 0.7, z: 0 });
          drawLitSphere(ctx, m.sx, m.sy, 20 * m.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.5);
          drawEye(ctx, m.sx - 6.5 * m.factor, m.sy + 6 * m.factor, 2.3 * m.factor, eyesClosedNow, anatomy.accentLight);
          drawEye(ctx, m.sx + 6.5 * m.factor, m.sy + 6 * m.factor, 2.3 * m.factor, eyesClosedNow, anatomy.accentLight);
        });
      } else if (arch === 'serpent') {
        const chain = bio.solveWaveChain({ x: 26, y: 0, z: 0 }, anatomy.segmentCount - 1, 9.8, t * (isSpecial ? 1.65 : 1), {
          dirX: -1,
          dirY: 0,
          waveFreq: bio.LOCOMOTION_PROFILES.aquatic_undulation.waveFreq,
          waveLen: bio.LOCOMOTION_PROFILES.aquatic_undulation.waveLength,
          amp: isResting ? 4.5 : bio.LOCOMOTION_PROFILES.aquatic_undulation.amplitude,
          curl: sleepEnv.coil || 0,
        });
        for (let i = chain.length - 1; i >= 0; i--) {
          const f = i / Math.max(1, chain.length - 1);
          const pt = chain[i];
          const r = (i === 0 ? 11 : 10 * (1 - f * 0.58)) * (0.9 + anatomy.tier * 0.04);
          push(pt.z, () => {
            const p = proj(pt);
            drawLitSphere(ctx, p.sx, p.sy, r * p.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.45);
            if (i % 2 === 1 || i === 0) {
              ctx.fillStyle = mixColor(anatomy.accent, anatomy.accentLight, 0.4);
              ctx.beginPath();
              ctx.moveTo(p.sx, p.sy - r * p.factor);
              ctx.lineTo(p.sx - 5 * p.factor, p.sy - (r + 10) * p.factor);
              ctx.lineTo(p.sx + 4 * p.factor, p.sy - (r - 1) * p.factor);
              ctx.closePath();
              ctx.fill();
            }
            if (i === 0) {
              drawEye(ctx, p.sx + 4 * p.factor, p.sy - 2 * p.factor, 1.8 * p.factor, eyesClosedNow, '#FFFFFF');
              if (isSpecial && actionEnv.release > 0.15) {
                drawBreathBeam(ctx, { sx: p.sx + 8 * p.factor, sy: p.sy + 1 }, 0.96, 0.08, 38, actionEnv.release * 0.85, '#E0F2FE', '#0EA5E9');
              }
            }
          });
        }
      } else if (arch === 'kaiju') {
        // Godzilla: travelling-wave tail + IK pillar legs + sequential dorsal charge + mouth-originating Atomic Breath!
        const tailChain = bio.solveWaveChain({ x: -10, y: 18, z: -6 }, 5, 8.6, t, {
          dirX: -1, dirY: -0.08, waveFreq: 2.3, amp: 8.5, curl: sleepEnv.coil || 0,
        });
        for (let i = 1; i < tailChain.length; i++) {
          const f = i / tailChain.length;
          const pt = tailChain[i];
          push(pt.z, () => {
            const p = proj(pt);
            drawLitSphere(ctx, p.sx, p.sy, (9 - f * 5.2) * p.factor, anatomy.primary, '#1E293B', anatomy.accentLight, 0);
          });
        }
        // Sequential bottom-to-top dorsal plate charge (calm slate until Atomic Breath!)
        const sc = anatomy.spineCount;
        for (let s = 0; s < sc; s++) {
          const f = s / Math.max(1, sc - 1);
          const lit = isSpecial ? Math.min(1, Math.max(0, actionEnv.charge * sc - s + 0.6)) : 0;
          const sp = { x: -12 + f * 6, y: 18 - f * 34 + breath * 0.4, z: -8 };
          push(sp.z, () => {
            const p = proj(sp);
            const h = (11 + Math.sin(f * Math.PI) * 9) * p.factor * (0.85 + anatomy.tier * 0.08);
            ctx.save();
            if (lit > 0.1) { ctx.shadowColor = '#38BDF8'; ctx.shadowBlur = 18 * lit; }
            ctx.fillStyle = lit > 0.05 ? mixColor('#1E3A5F', '#BAE6FD', lit) : '#1E293B';
            ctx.beginPath();
            ctx.moveTo(p.sx + 4 * p.factor, p.sy + 5 * p.factor);
            ctx.lineTo(p.sx - h * 0.9, p.sy - h * 0.4);
            ctx.lineTo(p.sx + 4 * p.factor, p.sy - 5 * p.factor);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          });
        }
        // 2-Bone IK heavy pillar legs
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const lm = gait.limbs[i] || { swing: 0, lift: 0 };
          push(side * 4, () => {
            drawIKLimb(
              ctx, proj,
              { x: side * 9 + gait.bodyShift * 0.3, y: 10, z: side * 4 },
              { x: side * 10 + lm.swing * 6, y: 31 - lm.lift * 5, z: side * 4 },
              12, 12, 1, 7.5, anatomy.primary, '#1E293B', anatomy.accentLight
            );
          });
        }
        push(0, () => {
          const b = proj({ x: gait.bodyShift * 0.3, y: 2 + breath * 0.5 - gait.bodyBob * 0.4, z: 0 });
          drawLitSphere(ctx, b.sx, b.sy, 19 * b.factor, anatomy.primary, mixColor(anatomy.primary, '#334155', 0.45), anatomy.accentLight, actionEnv.charge * 0.3);
        });
        push(8, () => {
          const hd = proj({ x: 12 + gait.bodyShift * 0.25, y: -20 + breath * 0.7, z: 8 });
          drawLitSphere(ctx, hd.sx, hd.sy, 10.5 * hd.factor, anatomy.primary, mixColor(anatomy.primary, '#475569', 0.45), anatomy.accentLight, actionEnv.charge * 0.85);
          drawEye(ctx, hd.sx + 4 * hd.factor, hd.sy - 2 * hd.factor, 1.9 * hd.factor, eyesClosedNow, actionEnv.charge > 0.2 ? '#BAE6FD' : '#94A3B8');
          // Beam originates strictly from mouth during EXECUTION phase!
          if (isSpecial && actionEnv.stage === 'execution') {
            drawBreathBeam(ctx, { sx: hd.sx + 9 * hd.factor, sy: hd.sy + 2.5 * hd.factor }, 0.96, -0.06, 48, actionEnv.release, '#E0F2FE', '#38BDF8');
          }
        });
      } else if (arch === 'ape' || arch === 'titan' || arch === 'behemoth') {
        const isQuad = arch === 'behemoth';
        const count = isQuad ? 4 : 2;
        for (let i = 0; i < count; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const frontX = isQuad ? (i >= 2 ? 12 : -14) : side * 11;
          const lm = gait.limbs[i] || { swing: 0, lift: 0 };
          push(frontX * 0.15, () => {
            drawIKLimb(
              ctx, proj,
              { x: frontX + gait.bodyShift * 0.25, y: isQuad ? 10 : 8, z: side * (isQuad ? 8 : 4) },
              { x: frontX + lm.swing * 6, y: 31 - lm.lift * 5, z: side * (isQuad ? 8 : 4) },
              12, 12, isQuad ? (i >= 2 ? -1 : 1) : 1, 7.2, anatomy.primary, mixColor(anatomy.primary, anatomy.accent, 0.35), anatomy.accentLight
            );
          });
        }
        push(0, () => {
          const b = proj({ x: gait.bodyShift * 0.35, y: (isQuad ? 4 : -2) + breath * 0.65 - gait.bodyBob * 0.4, z: 0 });
          drawLitSphere(ctx, b.sx, b.sy, (isQuad ? 21 : 19) * b.factor, anatomy.primary, mixColor(anatomy.primary, anatomy.accent, 0.42), anatomy.accentLight, actionEnv.charge * 0.4);
        });
        if (!isQuad) {
          for (const side of [-1, 1]) {
            const beat = isSpecial && arch === 'ape' ? Math.sin(t * 15 + (side === 1 ? Math.PI : 0)) * 12 : 0;
            const target = {
              x: side * (22 - Math.abs(beat) * 0.72),
              y: -2 + Math.sin(t * 3 + side) * 3 - Math.abs(beat) * 0.6 + (sleepEnv.crouch || 0) * 0.5,
              z: beat > 0 ? 12 : 3,
            };
            push(target.z, () => {
              const ik = drawIKLimb(
                ctx, proj,
                { x: side * 14, y: -10, z: 0 }, target, 14, 14, side, 6.8, anatomy.primary, anatomy.accent, anatomy.accentLight
              );
              if (arch === 'titan' && side === 1) {
                const swing = isSpecial ? -0.9 + actionEnv.intensity * 1.4 : -0.2;
                ctx.strokeStyle = anatomy.accentLight;
                ctx.lineWidth = 3.2;
                ctx.beginPath();
                ctx.moveTo(ik.end.x, ik.end.y);
                ctx.lineTo(ik.end.x + Math.sin(swing) * 34, ik.end.y - Math.cos(swing) * 34);
                ctx.stroke();
              }
            });
          }
        }
        push(10, () => {
          const hd = proj({ x: isQuad ? 20 : 0, y: (isQuad ? 2 : -22) + breath * 0.7 + (isSpecial && isQuad ? 6 : 0), z: 8 });
          drawLitSphere(ctx, hd.sx, hd.sy, 10.5 * hd.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.55);
          if (isQuad) {
            const hl = 14 * anatomy.hornScale * hd.factor;
            ctx.strokeStyle = anatomy.accentLight;
            ctx.lineWidth = 2.6 * hd.factor;
            ctx.beginPath();
            ctx.moveTo(hd.sx + 4, hd.sy - 5);
            ctx.quadraticCurveTo(hd.sx + hl, hd.sy - 14, hd.sx + hl * 0.9, hd.sy - hl);
            ctx.stroke();
          }
          drawEye(ctx, hd.sx - 3.5 * hd.factor, hd.sy - 1.5 * hd.factor, 1.7 * hd.factor, eyesClosedNow, anatomy.accentLight);
          drawEye(ctx, hd.sx + 3.5 * hd.factor, hd.sy - 1.5 * hd.factor, 1.7 * hd.factor, eyesClosedNow, anatomy.accentLight);
        });
      } else {
        // Winged / Cosmic / Divine archetypes (Griffin, Phoenix, Dragon, World Eater, Eternal God)
        const pairs = anatomy.wingPairs || 1;
        const feathered = ['griffin', 'phoenix', 'celestial'].includes(arch);
        for (let wp = 0; wp < pairs; wp++) {
          const span = (36 + wp * 12) * anatomy.wingSpan * (isSpecial ? 1.14 : 1);
          const rootY = -4 - wp * 7 + breath * 0.45;
          drawArticulatedWing(ctx, push, { x: -8, y: rootY, z: -4 - wp * 5 }, -1, span, flap + wp * 0.35, wingFold, anatomy.primary, anatomy.accent, anatomy.accentLight, feathered);
          drawArticulatedWing(ctx, push, { x: 8, y: rootY, z: -4 - wp * 5 }, 1, span, flap + wp * 0.35, wingFold, anatomy.primary, anatomy.accent, anatomy.accentLight, feathered);
        }
        // Rotating 3D rings (1 -> 3 on Eternal God!)
        for (let r = 0; r < anatomy.ringCount; r++) {
          const radius = 34 + r * 9;
          const tilt = (r === 1 ? 0.55 : -0.35) + t * (isSpecial ? 1.7 : 0.45) * (r % 2 === 0 ? 1 : -1);
          push(r === 0 ? -12 : 12, () => {
            const center = proj({ x: 0, y: -4, z: 0 });
            ctx.save();
            ctx.translate(center.sx, center.sy);
            ctx.rotate(tilt);
            ctx.strokeStyle = r % 2 === 0 ? anatomy.accent : anatomy.accentLight;
            ctx.lineWidth = 1.6 + (isSpecial ? 0.8 : 0);
            ctx.globalAlpha = 0.72;
            ctx.setLineDash(r === 0 ? [10, 5] : []);
            ctx.beginPath();
            ctx.ellipse(0, 0, radius * center.factor, radius * 0.34 * center.factor, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          });
        }
        // 4 IK legs for Griffin / Cosmic Dragon while grounded
        if ((arch === 'griffin' || arch === 'dragon') && !isFlying) {
          for (let i = 0; i < 2; i++) {
            const side = i === 0 ? -1 : 1;
            const lm = gait.limbs[i] || { swing: 0, lift: 0 };
            push(side * 2, () => {
              drawIKLimb(ctx, proj, { x: side * 8, y: 9, z: side * 2 }, { x: side * 8 + lm.swing * 5, y: 27 - lm.lift * 4, z: side * 2 }, 10, 10, 1, 4.2, anatomy.primary, anatomy.accent, anatomy.accentLight);
            });
          }
        }
        // Celestial gesturing arms for Eternal God
        if (arch === 'celestial') {
          for (const side of [-1, 1]) {
            const target = {
              x: side * (18 + (isSpecial ? 6 : 0)),
              y: -4 + Math.sin(t * 1.4 + side) * 4 - (isSpecial ? 8 : 0),
              z: 6,
            };
            push(6, () => {
              drawIKLimb(ctx, proj, { x: side * 9, y: -10, z: 0 }, target, 10, 10, side, 3.8, anatomy.primary, anatomy.accent, anatomy.accentLight);
            });
          }
        }
        // Tail wave chain
        if (creature.anatomy3d && creature.anatomy3d.hasTail) {
          const tail = bio.solveWaveChain({ x: -6, y: 12, z: -8 }, 4, 8, t, {
            dirX: -0.9, dirY: 0.45, waveFreq: 2.8, amp: 6, curl: sleepEnv.coil || 0,
          });
          for (let i = 1; i < tail.length; i++) {
            const tp = tail[i];
            push(tp.z, () => {
              const p = proj(tp);
              drawLitSphere(ctx, p.sx, p.sy, (6 - i * 1.1) * p.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.3);
            });
          }
        }
        // Core torso
        push(0, () => {
          const b = proj({ x: 0, y: breath * 0.5, z: 0 });
          drawLitSphere(ctx, b.sx, b.sy, (arch === 'celestial' ? 13.5 : 16) * b.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.65);
          if (arch === 'world_eater') {
            ctx.strokeStyle = anatomy.accentLight;
            ctx.lineWidth = 1.4 + actionEnv.intensity * 0.8;
            ctx.beginPath();
            ctx.moveTo(b.sx - 6, b.sy - 4); ctx.lineTo(b.sx, b.sy + 2); ctx.lineTo(b.sx + 7, b.sy - 5);
            ctx.stroke();
          }
        });
        // Head (tucks gently during bird_tuck sleep pose!)
        push(8, () => {
          const tuck = sleepEnv.headTuck || 0;
          const hd = proj({ x: (arch === 'griffin' ? 10 : 0) - tuck * 6, y: -19 + breath * 0.6 + tuck * 8, z: 6 });
          drawLitSphere(ctx, hd.sx, hd.sy, 9.5 * hd.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, actionEnv.charge * 0.7);
          if (isSpecial && actionEnv.stage === 'execution' && (arch === 'phoenix' || arch === 'dragon')) {
            drawBreathBeam(ctx, { sx: hd.sx + 6 * hd.factor, sy: hd.sy + 2 }, 0.92, -0.18, 42, actionEnv.release, '#FFFFFF', anatomy.accent);
          }
          drawEye(ctx, hd.sx - 3 * hd.factor, hd.sy - 1.5 * hd.factor, 1.5 * hd.factor, eyesClosedNow, anatomy.accentLight);
          drawEye(ctx, hd.sx + 3 * hd.factor, hd.sy - 1.5 * hd.factor, 1.5 * hd.factor, eyesClosedNow, anatomy.accentLight);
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
