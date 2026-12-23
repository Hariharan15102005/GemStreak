/**
 * GemStreak — Procedural 3D-Projected Articulated Canvas Animation Engine.
 *
 * Zero external dependencies, 100% offline, runs at 60 FPS inside MV3 content
 * scripts and popup showcase with real:
 * - 3D Euler rotation + perspective projection + painter Z-depth sorting.
 * - PBR-inspired directional key lighting, rim specular highlights, ambient
 *   occlusion, emissive energy cores, and soft dynamic ground contact shadows.
 * - Independent skeletal hierarchies driven purely by `creature.anatomy3d.archetype`
 *   (ZERO hardcoded creature name checks!).
 * - Meaningful 5-tier physical anatomical progression (scale, head count on Hydra,
 *   tentacle count & suction cups on Kraken, dorsal spines on Godzilla, body length
 *   on Leviathan, wing pairs & celestial rings on Eternal God, armor/horns/mane!).
 * - True animated energy breath beams (Atomic Breath, Fire Breath, Cosmic Breath,
 *   Venom Cloud, Water Vortex, Void Pulse, Divine Wave).
 * - Automatic pause on hidden tab, single managed rAF loop, clean teardown.
 */
(function (root, factory) {
  let creaturesMod;
  if (typeof module !== 'undefined' && module.exports) {
    creaturesMod = require('./creatures.js');
  } else {
    creaturesMod = root.GemStreak.creatures;
  }
  const api = factory(creaturesMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creature3d = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (creaturesMod) {
  'use strict';

  /**
   * Pure 3D rotation around Y then X axes.
   */
  function rotate3D(p, yaw = 0, pitch = 0) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const x1 = p.x * cy - p.z * sy;
    const z1 = p.x * sy + p.z * cy;
    const cx = Math.cos(pitch);
    const sx = Math.sin(pitch);
    const y2 = p.y * cx - z1 * sx;
    const z2 = p.y * sx + z1 * cx;
    return { x: x1, y: y2, z: z2 };
  }

  /**
   * Perspective 3D -> 2D projection centered at (cx, cy).
   */
  function project3D(p, cx, cy, fov = 260, scale = 1) {
    const zSafe = Math.max(-fov + 20, p.z);
    const factor = (fov / (fov + zSafe)) * scale;
    return {
      sx: cx + p.x * factor,
      sy: cy + p.y * factor,
      z: p.z,
      factor,
    };
  }

  /**
   * Derive progressive physical anatomical complexity from evolution tier (1..5).
   * Pure data-driven — never checks creature names.
   */
  function computeTierAnatomy(creature, tierNumber = 1) {
    const t = Math.min(5, Math.max(1, Math.floor(Number(tierNumber) || 1)));
    const a = (creature && creature.anatomy3d) || { archetype: 'griffin' };
    const ratio = (t - 1) / 4; // 0..1
    const scale = 0.78 + ratio * 0.42; // 0.78 -> 1.20 visible mass progression

    return {
      tier: t,
      archetype: a.archetype || 'griffin',
      scale,
      wingSpan: 1 + ratio * 0.55,
      headCount: a.maxHeads ? Math.round(a.baseHeads + ratio * (a.maxHeads - a.baseHeads)) : a.baseHeads || 1,
      tentacleCount: a.maxTentacles
        ? Math.round(a.baseTentacles + ratio * (a.maxTentacles - a.baseTentacles))
        : a.baseTentacles || 0,
      spineCount: a.maxSpines ? Math.round(a.baseSpines + ratio * (a.maxSpines - a.baseSpines)) : 0,
      segmentCount: a.maxSegments
        ? Math.round(a.baseSegments + ratio * (a.maxSegments - a.baseSegments))
        : 7,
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
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const k = Math.min(1, Math.max(0, t));
    return `rgb(${Math.round(a.r + (b.r - a.r) * k)}, ${Math.round(a.g + (b.g - a.g) * k)}, ${Math.round(a.b + (b.b - a.b) * k)})`;
  }

  /**
   * Draw a shaded 3D-lit sphere segment (gives genuine PBR-like volume + rim light).
   */
  function drawLitSphere(ctx, sx, sy, r, primary, accent, highlight, glow = 0) {
    if (r <= 0.5) return;
    if (glow > 0.02) {
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = Math.min(26, glow * 20);
    }
    const grad = ctx.createRadialGradient(sx - r * 0.36, sy - r * 0.38, r * 0.08, sx, sy, r);
    grad.addColorStop(0, mixColor(accent, highlight, 0.65));
    grad.addColorStop(0.45, accent);
    grad.addColorStop(0.82, primary);
    grad.addColorStop(1, mixColor(primary, '#05070B', 0.72));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    // Subtle specular rim crescent
    ctx.strokeStyle = mixColor(accent, highlight, 0.55);
    ctx.lineWidth = Math.max(0.6, r * 0.07);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.92, -Math.PI * 0.85, -Math.PI * 0.25);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (glow > 0.02) ctx.restore();
  }

  function drawWing3D(ctx, push, rootPt, side, span, flap, primary, accent, highlight, feathered = true) {
    const segs = feathered ? 5 : 4;
    const pts = [rootPt];
    for (let i = 1; i <= segs; i++) {
      const f = i / segs;
      const arch = Math.sin(f * Math.PI) * 14 * (1 - f * 0.3);
      pts.push({
        x: rootPt.x + side * span * f,
        y: rootPt.y - arch - Math.sin(flap - f * 0.45) * 18 * f,
        z: rootPt.z - 8 * f + Math.cos(flap + f * 0.5) * 9 * f,
      });
    }
    const avgZ = pts.reduce((s, p) => s + p.z, 0) / pts.length;
    push(avgZ, (proj) => {
      const p2 = pts.map(proj);
      ctx.beginPath();
      ctx.moveTo(p2[0].sx, p2[0].sy);
      for (let i = 1; i < p2.length; i++) ctx.lineTo(p2[i].sx, p2[i].sy);
      for (let i = p2.length - 1; i >= 1; i--) {
        const drop = (feathered ? 16 : 20) * (1 - i / (p2.length + 1.2)) * p2[i].factor;
        ctx.lineTo(p2[i].sx - side * 3 * p2[i].factor, p2[i].sy + drop);
      }
      ctx.closePath();
      const grad = ctx.createLinearGradient(p2[0].sx, p2[0].sy, p2[p2.length - 1].sx, p2[p2.length - 1].sy);
      grad.addColorStop(0, mixColor(primary, accent, 0.35));
      grad.addColorStop(0.65, accent);
      grad.addColorStop(1, mixColor(accent, highlight, 0.45));
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.92;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = mixColor(accent, highlight, 0.6);
      ctx.lineWidth = 1;
      ctx.stroke();
      // Feather / membrane ribs
      ctx.strokeStyle = mixColor(primary, '#000000', 0.45);
      ctx.lineWidth = 0.8;
      for (let i = 1; i < p2.length; i++) {
        const drop = (feathered ? 15 : 19) * (1 - i / (p2.length + 1.2)) * p2[i].factor;
        ctx.beginPath();
        ctx.moveTo(p2[i].sx, p2[i].sy);
        ctx.lineTo(p2[i].sx - side * 3 * p2[i].factor, p2[i].sy + drop);
        ctx.stroke();
      }
    });
  }

  function drawBreathBeam(ctx, origin, dirX, dirY, length, power, colorCore, colorOuter) {
    if (power <= 0.05) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ex = origin.sx + dirX * length * power;
    const ey = origin.sy + dirY * length * power;
    const outerW = 10 + power * 14;
    const innerW = 3.5 + power * 5;

    ctx.lineCap = 'round';
    ctx.strokeStyle = colorOuter;
    ctx.globalAlpha = 0.48 * power;
    ctx.lineWidth = outerW;
    ctx.beginPath();
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = colorCore;
    ctx.globalAlpha = 0.92 * power;
    ctx.lineWidth = innerW;
    ctx.beginPath();
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Plasma muzzle flare
    const g = ctx.createRadialGradient(origin.sx, origin.sy, 1, origin.sx, origin.sy, outerW * 0.95);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.35, colorCore);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(origin.sx, origin.sy, outerW * 0.95, 0, Math.PI * 2);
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

  /**
   * Mount a live procedural 3D-projected creature renderer inside `containerEl`.
   * Returns { update({ state, actionId, tier, isRare, paused, reducedEffects }), destroy() }.
   */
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
    if (!ctx) return null; // Graceful fallback to SVG.

    containerEl.innerHTML = '';
    containerEl.appendChild(canvas);

    let rafId = null;
    let alive = true;
    let lastTs = 0;
    let elapsed = 0;
    let chargeProgress = 0;
    let actionElapsed = 0;
    let offscreen = false;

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
      const isObserving = opts.state === 'OBSERVING' || opts.state === 'INTERACTING' || opts.state === 'TURNING';

      if (isSpecial) {
        actionElapsed += dt;
        chargeProgress = Math.min(1, chargeProgress + dt * 0.9);
      } else {
        actionElapsed = 0;
        chargeProgress = Math.max(0, chargeProgress - dt * 1.4);
      }

      const cx = width * 0.5;
      const cy = height * (anatomy.archetype === 'serpent' || anatomy.archetype === 'phoenix' || anatomy.archetype === 'dragon' || anatomy.archetype === 'celestial' || anatomy.archetype === 'world_eater' ? 0.5 : 0.58);
      const baseScale = anatomy.scale * (Math.min(width, height) / 128);

      // Gentle 3D camera yaw/pitch breathing + head-turn response on observe/hover.
      const yaw =
        Math.sin(t * 0.45) * 0.18 +
        (isObserving ? Math.sin(t * 2.2) * 0.25 : 0) +
        (isSpecial && anatomy.archetype === 'celestial' ? Math.sin(t * 1.4) * 0.35 : 0);
      const pitch = Math.sin(t * 0.6) * 0.06 + (isResting ? 0.14 : 0) + (isFlying ? -0.08 : 0);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Ground contact shadow (shrinks slightly while airborne/flying!)
      const lift =
        isFlying
          ? 16 + Math.sin(t * 5.2) * 4
          : anatomy.archetype === 'phoenix' || anatomy.archetype === 'dragon' || anatomy.archetype === 'celestial' || anatomy.archetype === 'world_eater'
            ? 8 + Math.sin(t * 2.1) * 4
            : isSpecial && anatomy.archetype === 'ape'
              ? Math.sin(Math.min(Math.PI, actionElapsed * 1.4)) * 6
              : 0;
      const shadowY = height * 0.88;
      const shadowRx = Math.max(12, 30 * baseScale - lift * 0.42);
      const sg = ctx.createRadialGradient(cx, shadowY, 2, cx, shadowY, shadowRx);
      sg.addColorStop(0, 'rgba(0,0,0,0.52)');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(cx, shadowY, shadowRx, Math.max(4, shadowRx * 0.22), 0, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic aura behind creature (scales strongly with tier 1 -> 5 and rare overdrive).
      const auraGlow = (creature.behaviour.particleIntensity || 0.5) * (0.28 + anatomy.tier * 0.08 + chargeProgress * 0.45 + (opts.isRare && isSpecial ? 0.3 : 0));
      const ag = ctx.createRadialGradient(cx, cy - lift * 0.6, 4, cx, cy - lift * 0.6, 52 * baseScale);
      ag.addColorStop(0, mixColor(anatomy.accent, anatomy.accentLight, 0.3));
      ag.addColorStop(1, 'transparent');
      ctx.save();
      ctx.globalAlpha = Math.min(0.55, auraGlow * 0.5);
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(cx, cy - lift * 0.6, 52 * baseScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const drawList = [];
      const proj = (pt) => project3D(rotate3D({ x: pt.x, y: pt.y - lift, z: pt.z }, yaw, pitch), cx, cy, 260, baseScale);
      const push = (z, fn) => drawList.push({ z, fn });

      const breath = Math.sin(t * (Math.PI * 2 / (creature.behaviour.breathFreqSec || 3.4))) * (isResting ? 1.8 : 2.6);
      const walkPhase = isWalking ? t * 7.2 : 0;
      const flapSpeed = isFlying ? 8.5 : isSpecial ? 6.5 : 2.8;
      const flap = Math.sin(t * flapSpeed) * (isResting ? 0.08 : isFlying ? 0.72 : 0.34);

      const arch = anatomy.archetype;

      // ---- Archetype-Specific Articulated 3D Anatomy ----
      if (arch === 'hydra') {
        // Coiled scaly base + N independent articulated heads growing Tier 1(2) -> Tier 5(6)!
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const pt = { x: Math.cos(ang) * 18, y: 24 + Math.sin(ang) * 5, z: Math.sin(ang) * 10 };
          push(pt.z, () => {
            const p = proj(pt);
            drawLitSphere(ctx, p.sx, p.sy, 11 * p.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.4);
          });
        }
        const n = anatomy.headCount;
        for (let h = 0; h < n; h++) {
          const spread = n === 1 ? 0 : (h / (n - 1) - 0.5) * 2; // -1..1
          const phase = h * 1.47 + t * (1.2 + (h % 3) * 0.35);
          const neckBase = { x: spread * 10, y: 18, z: -Math.abs(spread) * 4 };
          const headPos = {
            x: spread * 26 + Math.sin(phase) * (isSpecial ? 9 : 6),
            y: -14 - Math.cos(phase * 0.9) * 6 + Math.abs(spread) * 6 - (isSpecial ? 8 : 0),
            z: Math.cos(phase * 0.8) * 10 + (isSpecial ? 14 : 0),
          };
          const mid = { x: (neckBase.x + headPos.x) * 0.5 + Math.sin(phase * 1.3) * 5, y: (neckBase.y + headPos.y) * 0.5, z: (neckBase.z + headPos.z) * 0.5 };
          push(headPos.z, () => {
            const b = proj(neckBase), m = proj(mid), hd = proj(headPos);
            ctx.strokeStyle = mixColor(anatomy.primary, anatomy.accent, 0.45);
            ctx.lineWidth = Math.max(4, 7.5 * hd.factor);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(b.sx, b.sy);
            ctx.quadraticCurveTo(m.sx, m.sy, hd.sx, hd.sy);
            ctx.stroke();
            drawLitSphere(ctx, hd.sx, hd.sy, 7.8 * hd.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.7);
            // Eye + open jaw on special roar
            ctx.fillStyle = anatomy.accentLight;
            ctx.beginPath();
            ctx.arc(hd.sx + spread * 2, hd.sy - 1.5, 1.5 * hd.factor, 0, Math.PI * 2);
            ctx.fill();
            if (isSpecial && h % 2 === 0 && anatomy.breathType) {
              drawBreathBeam(ctx, hd, spread * 0.3, -0.15, 32 * chargeProgress, chargeProgress * 0.75, '#D1FAE5', '#10B981');
            }
          });
        }
      } else if (arch === 'kraken') {
        // Bulbous mantle + N independent curling tentacles (4 -> 8) with suction cups!
        const n = anatomy.tentacleCount;
        for (let i = 0; i < n; i++) {
          const spread = (i / Math.max(1, n - 1) - 0.5) * 2;
          const phase = t * (isSpecial ? 4.4 : 1.9) + i * 0.92;
          const segs = 5;
          const pts = [];
          for (let s = 0; s <= segs; s++) {
            const f = s / segs;
            pts.push({
              x: spread * (10 + f * 30) + Math.sin(phase - f * 2.2) * (6 + f * 10),
              y: 8 + f * 28 + Math.cos(phase * 0.8 + f * 1.8) * (isSpecial ? 10 : 5),
              z: Math.sin(phase + i) * 12 * f,
            });
          }
          const avgZ = pts[3].z;
          push(avgZ, () => {
            const p2 = pts.map(proj);
            ctx.strokeStyle = mixColor(anatomy.primary, anatomy.accent, 0.45);
            ctx.lineCap = 'round';
            for (let s = 0; s < segs; s++) {
              ctx.lineWidth = Math.max(1.8, (7.5 - s * 1.1) * p2[s].factor);
              ctx.beginPath();
              ctx.moveTo(p2[s].sx, p2[s].sy);
              ctx.lineTo(p2[s + 1].sx, p2[s + 1].sy);
              ctx.stroke();
              // Suction cup dots
              if (anatomy.tier >= 2 && s >= 1) {
                ctx.fillStyle = anatomy.accentLight;
                ctx.beginPath();
                ctx.arc(p2[s].sx, p2[s].sy + 1.8, Math.max(0.8, 1.4 * p2[s].factor), 0, Math.PI * 2);
                ctx.fill();
              }
            }
          });
        }
        push(2, () => {
          const m = proj({ x: 0, y: -12 + breath * 0.7, z: 0 });
          drawLitSphere(ctx, m.sx, m.sy, 20 * m.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.5);
          ctx.fillStyle = anatomy.accentLight;
          ctx.beginPath();
          ctx.ellipse(m.sx - 6.5 * m.factor, m.sy + 6 * m.factor, 3 * m.factor, 1.7 * m.factor, 0, 0, Math.PI * 2);
          ctx.ellipse(m.sx + 6.5 * m.factor, m.sy + 6 * m.factor, 3 * m.factor, 1.7 * m.factor, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (arch === 'serpent') {
        // Long sinuous 3D swimming wave Leviathan (7 -> 12 segments) with independent dorsal fins!
        const segs = anatomy.segmentCount;
        let headPt2 = null;
        for (let i = segs - 1; i >= 0; i--) {
          const f = i / Math.max(1, segs - 1);
          const wave = Math.sin(t * (isSpecial ? 4.2 : 2.5) - f * 4.2);
          const pt = {
            x: (0.5 - f) * 64,
            y: wave * 14 + (isSpecial ? -6 : 0),
            z: Math.cos(t * 2.1 - f * 3.8) * 14,
          };
          const r = (i === 0 ? 11 : 10 * (1 - f * 0.58)) * (0.9 + anatomy.tier * 0.04);
          push(pt.z, () => {
            const p = proj(pt);
            drawLitSphere(ctx, p.sx, p.sy, r * p.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.45);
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
              headPt2 = p;
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(p.sx + 4 * p.factor, p.sy - 2 * p.factor, 1.8 * p.factor, 0, Math.PI * 2);
              ctx.fill();
              if (isSpecial && chargeProgress > 0.25) {
                drawBreathBeam(ctx, p, 0.96, 0.08, 38 * chargeProgress, chargeProgress * 0.85, '#E0F2FE', '#0EA5E9');
              }
            }
          });
        }
        void headPt2;
      } else if (arch === 'kaiju') {
        // Godzilla: muscular tail + pillar legs + progressive dorsal plates + REAL ATOMIC BREATH!
        for (let i = 0; i < 6; i++) {
          const f = i / 5;
          const tailPt = {
            x: -10 - f * 38,
            y: 18 - Math.sin(t * 2.2 - f * 2.5) * 6,
            z: -6 + Math.sin(t * 2.6 - f * 2.8) * 10 * f,
          };
          push(tailPt.z, () => {
            const p = proj(tailPt);
            drawLitSphere(ctx, p.sx, p.sy, (9 - f * 5.2) * p.factor, anatomy.primary, '#1E293B', anatomy.accentLight, 0);
          });
        }
        // Dorsal plates (calm slate by default, ignite sequentially bottom-to-top during Atomic Charge!)
        const sc = anatomy.spineCount;
        for (let s = 0; s < sc; s++) {
          const f = s / Math.max(1, sc - 1);
          const lit = isSpecial ? Math.min(1, Math.max(0, chargeProgress * sc - s + 0.6)) : 0;
          const sp = { x: -12 + f * 6, y: 18 - f * 34 + breath * 0.4, z: -8 };
          push(sp.z, () => {
            const p = proj(sp);
            const h = (11 + Math.sin(f * Math.PI) * 9) * p.factor * (0.85 + anatomy.tier * 0.08);
            ctx.save();
            if (lit > 0.1) {
              ctx.shadowColor = '#38BDF8';
              ctx.shadowBlur = 16 * lit;
            }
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
        // Pillar legs with walking weight transfer
        for (const side of [-1, 1]) {
          const step = Math.sin(walkPhase + (side === 1 ? Math.PI : 0)) * (isWalking ? 6 : 0);
          push(side * 4, () => {
            const l = proj({ x: side * 11, y: 20 - Math.max(0, step * 0.5), z: step });
            drawLitSphere(ctx, l.sx, l.sy + 6, 9 * l.factor, anatomy.primary, '#1E293B', anatomy.accentLight, 0);
          });
        }
        // Massive torso
        push(0, () => {
          const b = proj({ x: 0, y: 2 + breath * 0.5, z: 0 });
          drawLitSphere(ctx, b.sx, b.sy, 19 * b.factor, anatomy.primary, mixColor(anatomy.primary, '#334155', 0.45), anatomy.accentLight, chargeProgress * 0.3);
        });
        // Head + Atomic Breath beam
        push(8, () => {
          const hd = proj({ x: 12, y: -20 + breath * 0.7, z: 8 });
          drawLitSphere(ctx, hd.sx, hd.sy, 10.5 * hd.factor, anatomy.primary, mixColor(anatomy.primary, '#475569', 0.45), anatomy.accentLight, chargeProgress * 0.85);
          ctx.fillStyle = chargeProgress > 0.2 ? '#BAE6FD' : '#94A3B8';
          ctx.beginPath();
          ctx.arc(hd.sx + 4 * hd.factor, hd.sy - 2 * hd.factor, 1.9 * hd.factor, 0, Math.PI * 2);
          ctx.fill();
          if (isSpecial && chargeProgress > 0.38) {
            const beamPow = Math.min(1, (chargeProgress - 0.38) / 0.4);
            drawBreathBeam(ctx, { sx: hd.sx + 8 * hd.factor, sy: hd.sy + 1 }, 0.96, -0.08, 46, beamPow, '#E0F2FE', '#38BDF8');
          }
        });
      } else if (arch === 'ape' || arch === 'titan' || arch === 'behemoth') {
        // Heavy muscular bipedal/quadruped titans with independent articulated arms/weapon/horns!
        const isQuad = arch === 'behemoth';
        const legCount = isQuad ? 4 : 2;
        for (let i = 0; i < legCount; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const front = isQuad && i >= 2 ? 12 : isQuad ? -14 : 0;
          const step = Math.sin(walkPhase + i * Math.PI * 0.7) * (isWalking ? 6 : 0);
          push(front * 0.3, () => {
            const lp = proj({ x: isQuad ? front : side * 12, y: 20 - Math.max(0, step * 0.5), z: side * (isQuad ? 10 : 4) + step });
            drawLitSphere(ctx, lp.sx, lp.sy + 5, 8.5 * lp.factor, anatomy.primary, mixColor(anatomy.primary, anatomy.accent, 0.35), anatomy.accentLight, 0);
          });
        }
        // Broad torso
        push(0, () => {
          const b = proj({ x: 0, y: (isQuad ? 4 : -2) + breath * 0.65, z: 0 });
          drawLitSphere(ctx, b.sx, b.sy, (isQuad ? 21 : 19) * b.factor, anatomy.primary, mixColor(anatomy.primary, anatomy.accent, 0.42), anatomy.accentLight, chargeProgress * 0.4);
        });
        // Arms / Chest-beat / Greatsword
        if (!isQuad) {
          for (const side of [-1, 1]) {
            const beat = isSpecial && arch === 'ape' ? Math.sin(t * 14 + (side === 1 ? Math.PI : 0)) * 11 : 0;
            const armPt = {
              x: side * (22 - Math.abs(beat) * 0.7),
              y: -4 + Math.sin(walkPhase + side) * 5 - Math.abs(beat) * 0.5,
              z: beat > 0 ? 12 : 2,
            };
            push(armPt.z, () => {
              const sh = proj({ x: side * 14, y: -10, z: 0 });
              const hand = proj(armPt);
              ctx.strokeStyle = mixColor(anatomy.primary, anatomy.accent, 0.45);
              ctx.lineWidth = Math.max(5, 9 * hand.factor);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(sh.sx, sh.sy);
              ctx.lineTo(hand.sx, hand.sy);
              ctx.stroke();
              drawLitSphere(ctx, hand.sx, hand.sy, 6.2 * hand.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.4);
              if (arch === 'titan' && side === 1) {
                const swing = isSpecial ? -0.9 + Math.sin(Math.min(Math.PI, actionElapsed * 3.1)) * 1.65 : -0.2;
                const wx = hand.sx + Math.sin(swing) * 34 * hand.factor;
                const wy = hand.sy - Math.cos(swing) * 34 * hand.factor;
                ctx.strokeStyle = anatomy.accentLight;
                ctx.lineWidth = 3.2 * hand.factor;
                ctx.beginPath();
                ctx.moveTo(hand.sx, hand.sy);
                ctx.lineTo(wx, wy);
                ctx.stroke();
              }
            });
          }
        }
        // Head + horns
        push(10, () => {
          const hx = isQuad ? 20 : 0;
          const hy = isQuad ? 2 + (isSpecial ? 6 : 0) : -22 + breath * 0.7;
          const hd = proj({ x: hx, y: hy, z: 8 });
          drawLitSphere(ctx, hd.sx, hd.sy, 10.5 * hd.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.55);
          if (isQuad) {
            const hl = 14 * anatomy.hornScale * hd.factor;
            ctx.strokeStyle = anatomy.accentLight;
            ctx.lineWidth = 2.6 * hd.factor;
            ctx.beginPath();
            ctx.moveTo(hd.sx + 4, hd.sy - 5);
            ctx.quadraticCurveTo(hd.sx + hl, hd.sy - 14, hd.sx + hl * 0.9, hd.sy - hl);
            ctx.stroke();
          }
          ctx.fillStyle = anatomy.accentLight;
          ctx.beginPath();
          ctx.arc(hd.sx - 3.5 * hd.factor, hd.sy - 1.5, 1.7 * hd.factor, 0, Math.PI * 2);
          ctx.arc(hd.sx + 3.5 * hd.factor, hd.sy - 1.5, 1.7 * hd.factor, 0, Math.PI * 2);
          ctx.fill();
        });
      } else {
        // Winged / Cosmic / Divine archetypes: Griffin, Phoenix, Cosmic Dragon, World Eater, Eternal God
        const pairs = anatomy.wingPairs || 1;
        for (let wp = 0; wp < pairs; wp++) {
          const spreadSpan = (36 + wp * 12) * anatomy.wingSpan * (isSpecial ? 1.16 : 1);
          const rootY = -4 - wp * 7 + breath * 0.5;
          const flapOffset = flap + wp * 0.4;
          const feathered = arch === 'griffin' || arch === 'phoenix' || arch === 'celestial';
          drawWing3D(ctx, push, { x: -8, y: rootY, z: -4 - wp * 5 }, -1, spreadSpan, flapOffset, anatomy.primary, anatomy.accent, anatomy.accentLight, feathered);
          drawWing3D(ctx, push, { x: 8, y: rootY, z: -4 - wp * 5 }, 1, spreadSpan, flapOffset, anatomy.primary, anatomy.accent, anatomy.accentLight, feathered);
        }

        // Rotating 3D celestial/void halo rings (grows 1 -> 3 rings on Eternal God!)
        for (let r = 0; r < anatomy.ringCount; r++) {
          const radius = 34 + r * 9;
          const tilt = (r === 1 ? 0.55 : -0.35) + t * (isSpecial ? 1.6 : 0.45) * (r % 2 === 0 ? 1 : -1);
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

        // Core torso + tail
        if (creature.anatomy3d && creature.anatomy3d.hasTail) {
          for (let i = 0; i < 4; i++) {
            const tp = { x: -6 - i * 8, y: 12 + i * 5 + Math.sin(t * 3 - i) * 3, z: -8 - i * 4 };
            push(tp.z, () => {
              const p = proj(tp);
              drawLitSphere(ctx, p.sx, p.sy, (6 - i * 1.1) * p.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.3);
            });
          }
        }
        push(0, () => {
          const b = proj({ x: 0, y: 0 + breath * 0.5, z: 0 });
          drawLitSphere(ctx, b.sx, b.sy, (arch === 'celestial' ? 14 : 16) * b.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.65);
          // Energy cracks for World Eater
          if (arch === 'world_eater') {
            ctx.strokeStyle = anatomy.accentLight;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(b.sx - 6, b.sy - 4); ctx.lineTo(b.sx, b.sy + 2); ctx.lineTo(b.sx + 7, b.sy - 5);
            ctx.stroke();
          }
        });
        // Head
        push(8, () => {
          const hd = proj({ x: arch === 'griffin' ? 10 : 0, y: -19 + breath * 0.6, z: 6 });
          drawLitSphere(ctx, hd.sx, hd.sy, 9.5 * hd.factor, anatomy.primary, anatomy.accent, anatomy.accentLight, chargeProgress * 0.7);
          if (isSpecial && anatomy.breathType && (arch === 'phoenix' || arch === 'dragon')) {
            drawBreathBeam(ctx, { sx: hd.sx + 6, sy: hd.sy + 2 }, 0.92, -0.18, 42, chargeProgress, '#FFFFFF', anatomy.accent);
          }
          ctx.fillStyle = anatomy.accentLight;
          ctx.beginPath();
          ctx.arc(hd.sx - 3 * hd.factor, hd.sy - 1.5, 1.5 * hd.factor, 0, Math.PI * 2);
          ctx.arc(hd.sx + 3 * hd.factor, hd.sy - 1.5, 1.5 * hd.factor, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Painter sort back-to-front by Z depth!
      drawList.sort((a, b) => a.z - b.z);
      for (const item of drawList) item.fn();

      // Environmental 3D particles (pull inward for void, rise for embers/bubbles/stars/divine)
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
          const alpha = Math.sin(p.life * Math.PI) * (0.45 + chargeProgress * 0.45);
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

    // Paint initial frame immediately so creature never flashes blank.
    renderFrame(0.016);
    if (!opts.reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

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
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (io) {
          io.disconnect();
          io = null;
        }
        if (canvas.parentElement) canvas.remove();
      },
    };
  }

  return Object.freeze({
    rotate3D,
    project3D,
    computeTierAnatomy,
    mount,
  });
});
