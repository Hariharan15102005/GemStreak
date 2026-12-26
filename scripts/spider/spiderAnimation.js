/**
 * GemStreak Spider — Detailed Realistic Spider SVG Anatomy & Leg IK Animator.
 *
 * Features:
 * - Eight independently articulated legs (coxa/femur -> patella-tibia/tarsus)
 *   driven by alternating tetrapod gait & analytical 2-bone IK.
 * - Distinct sculpted teardrop abdomen (opisthosoma) with subtle dorsal chevron & spinnerets.
 * - Distinct cephalothorax (prosoma) with carapace groove.
 * - Fine sensory hairs (setae) across legs and abdomen.
 * - Dual animated pedipalps & curved fangs (chelicerae).
 * - 8 small reflective eyes arranged realistically in two rows.
 * - Zero round glow aura halos; subtle natural contact shadow only.
 */
(function (root, factory) {
  let bioMod = null;
  if (typeof module !== 'undefined' && module.exports) {
    bioMod = require('../biomechanics.js');
  } else if (root.GemStreak && root.GemStreak.biomechanics) {
    bioMod = root.GemStreak.biomechanics;
  }
  const api = factory(bioMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderAnimation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (bioMod) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const LEG_SPECS = Object.freeze([
    { side: -1, idx: 0, rx: -3.2, ry: 4.5, tx: -16.5, ty: 15.0, l1: 11.2, l2: 14.0, bend: -1 },
    { side: -1, idx: 1, rx: -4.2, ry: 1.5, tx: -19.5, ty: 4.0, l1: 10.2, l2: 12.6, bend: -1 },
    { side: -1, idx: 2, rx: -4.2, ry: -1.5, tx: -18.5, ty: -8.0, l1: 10.2, l2: 12.6, bend: 1 },
    { side: -1, idx: 3, rx: -3.2, ry: -4.2, tx: -15.5, ty: -17.5, l1: 11.8, l2: 14.6, bend: 1 },
    { side: 1, idx: 0, rx: 3.2, ry: 4.5, tx: 16.5, ty: 15.0, l1: 11.2, l2: 14.0, bend: 1 },
    { side: 1, idx: 1, rx: 4.2, ry: 1.5, tx: 19.5, ty: 4.0, l1: 10.2, l2: 12.6, bend: 1 },
    { side: 1, idx: 2, rx: 4.2, ry: -1.5, tx: 18.5, ty: -8.0, l1: 10.2, l2: 12.6, bend: -1 },
    { side: 1, idx: 3, rx: 3.2, ry: -4.2, tx: 15.5, ty: -17.5, l1: 11.8, l2: 14.6, bend: -1 },
  ]);

  function solveLegIK(rootPt, targetPt, len1, len2, bendDir) {
    if (bioMod && typeof bioMod.solveTwoBoneIK === 'function') {
      return bioMod.solveTwoBoneIK(rootPt, targetPt, len1, len2, bendDir);
    }
    const dx = targetPt.x - rootPt.x;
    const dy = targetPt.y - rootPt.y;
    const d = Math.max(0.001, Math.min(len1 + len2 - 0.001, Math.hypot(dx, dy)));
    const base = Math.atan2(dy, dx);
    const cosA = Math.max(-1, Math.min(1, (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d)));
    const ja = base + bendDir * Math.acos(cosA);
    return {
      root: rootPt,
      joint: { x: rootPt.x + Math.cos(ja) * len1, y: rootPt.y + Math.sin(ja) * len1 },
      end: targetPt,
    };
  }

  function createAnimator(svgGroupRoot) {
    const doc = svgGroupRoot && svgGroupRoot.ownerDocument ? svgGroupRoot.ownerDocument : typeof document !== 'undefined' ? document : null;
    if (!svgGroupRoot || !doc) return null;

    function el(tag, attrs = {}) {
      const n = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    }

    const rootG = el('g', { class: 'gs-spider-body' });

    // Subtle grounded contact shadow (NO round glow halo!)
    rootG.appendChild(
      el('ellipse', {
        cx: '0', cy: '3.5', rx: '11.5', ry: '7.5',
        fill: 'rgba(0,0,0,0.34)',
      })
    );

    // Eight independent leg SVG elements
    const legNodes = LEG_SPECS.map((spec) => {
      const femur = el('path', { class: 'gs-spider-femur', fill: 'none', 'stroke-linecap': 'round' });
      const tibia = el('path', { class: 'gs-spider-tibia', fill: 'none', 'stroke-linecap': 'round' });
      const joint = el('circle', { class: 'gs-spider-joint', r: '1.2' });
      const hairs = el('path', { class: 'gs-spider-setae', fill: 'none' });
      rootG.appendChild(femur);
      rootG.appendChild(tibia);
      rootG.appendChild(joint);
      rootG.appendChild(hairs);
      return { spec, femur, tibia, joint, hairs };
    });

    // Teardrop sculpted abdomen (opisthosoma) facing rear (-Y)
    rootG.appendChild(
      el('path', {
        class: 'gs-spider-abdomen',
        d: 'M 0 -1.5 C 7.6 -2.5, 9.4 -11, 5.2 -16 Q 0 -19 -5.2 -16 C -9.4 -11, -7.6 -2.5, 0 -1.5 Z',
      })
    );
    // Subtle dorsal chevron chitin mark
    rootG.appendChild(
      el('polygon', {
        class: 'gs-spider-mark',
        points: '0,-14.4 2.4,-11 0,-8.4 -2.4,-11',
      })
    );
    // Twin spinnerets at rear tip
    rootG.appendChild(el('ellipse', { class: 'gs-spider-spinneret', cx: '-1.4', cy: '-17.5', rx: '0.8', ry: '1.4' }));
    rootG.appendChild(el('ellipse', { class: 'gs-spider-spinneret', cx: '1.4', cy: '-17.5', rx: '0.8', ry: '1.4' }));

    // Sculpted cephalothorax (prosoma) facing forward (+Y)
    rootG.appendChild(
      el('ellipse', {
        class: 'gs-spider-ceph',
        cx: '0', cy: '3.2', rx: '5.1', ry: '5.7',
      })
    );
    rootG.appendChild(el('line', { class: 'gs-spider-groove', x1: '0', y1: '0.6', x2: '0', y2: '4.6' }));

    // Dual animated pedipalps
    const palpL = el('path', { class: 'gs-spider-palp', fill: 'none', 'stroke-linecap': 'round' });
    const palpR = el('path', { class: 'gs-spider-palp', fill: 'none', 'stroke-linecap': 'round' });
    rootG.appendChild(palpL);
    rootG.appendChild(palpR);

    // Curved fangs (chelicerae)
    rootG.appendChild(el('path', { class: 'gs-spider-fang', d: 'M -1.8 8.2 Q -2.2 11.2 -0.7 11.5 L -0.5 8.6 Z' }));
    rootG.appendChild(el('path', { class: 'gs-spider-fang', d: 'M 1.8 8.2 Q 2.2 11.2 0.7 11.5 L 0.5 8.6 Z' }));

    // 8 small reflective eyes arranged in two realistic rows
    const eyeCoords = [
      [-1.3, 7.4, 0.92], [1.3, 7.4, 0.92],
      [-2.8, 6.9, 0.6], [2.8, 6.9, 0.6],
      [-2.0, 5.9, 0.54], [2.0, 5.9, 0.54],
      [-3.5, 5.7, 0.5], [3.5, 5.7, 0.5],
    ];
    for (const [ex, ey, er] of eyeCoords) {
      rootG.appendChild(el('circle', { class: 'gs-spider-eye', cx: ex, cy: ey, r: er }));
      rootG.appendChild(el('circle', { class: 'gs-spider-eye-glint', cx: ex - 0.25, cy: ey - 0.2, r: Math.max(0.26, er * 0.36) }));
    }

    svgGroupRoot.appendChild(rootG);

    function update(moverState, aiState, time, scale = 0.88) {
      const deg = (moverState.angle * 180) / Math.PI;
      rootG.setAttribute(
        'transform',
        `translate(${moverState.x.toFixed(1)}, ${moverState.y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${scale.toFixed(2)})`
      );

      const walking = moverState.speed > 4;
      const threatened = aiState === 'THREATENED' || aiState === 'ESCAPING';
      const hanging = moverState.hanging;
      const grooming = Boolean(moverState.grooming || aiState === 'RESTING');

      for (const ln of legNodes) {
        const { side, idx, rx, ry, tx, ty, l1, l2, bend } = ln.spec;
        const group = (idx + (side === 1 ? 1 : 0)) % 2;
        const phase = time * (walking ? 17 : grooming ? 7.5 : 1.75) + group * Math.PI + idx * 0.48;
        const amp = walking ? 4.4 : threatened ? 2.2 : 0.7;
        const tuck = hanging ? 0.78 : 1.0;
        const alertLift = threatened && idx === 0 ? 1 : 0;
        // Hold overhead silk strand naturally with rear/front legs while hanging/swinging
        const gripSilk = hanging && (idx === 0 || idx === 3);
        // Subtle leg-cleaning (grooming) motion on front pair while resting
        const cleanFront = grooming && !walking && !hanging && idx === 0 ? Math.sin(time * 6.5) * 4 : 0;

        const target = {
          x:
            (gripSilk ? side * 5.2 : tx * tuck) +
            Math.sin(phase) * (walking ? 1.8 : 0.65) +
            alertLift * side * 2.5 -
            cleanFront * side * 0.5,
          y:
            (gripSilk ? (idx === 3 ? -20 : 12) : ty * tuck) +
            Math.cos(phase) * amp +
            alertLift * 6.5 +
            Math.abs(cleanFront) * 0.4,
        };
        const ik = solveLegIK({ x: rx, y: ry }, target, l1, l2, bend);

        ln.femur.setAttribute(
          'd',
          `M ${ik.root.x.toFixed(1)} ${ik.root.y.toFixed(1)} L ${ik.joint.x.toFixed(1)} ${ik.joint.y.toFixed(1)}`
        );
        ln.tibia.setAttribute(
          'd',
          `M ${ik.joint.x.toFixed(1)} ${ik.joint.y.toFixed(1)} L ${ik.end.x.toFixed(1)} ${ik.end.y.toFixed(1)}`
        );
        ln.joint.setAttribute('cx', ik.joint.x.toFixed(1));
        ln.joint.setAttribute('cy', ik.joint.y.toFixed(1));

        // Subtle sensory hairs along femur & tibia midpoint
        const mx1 = (ik.root.x + ik.joint.x) * 0.5;
        const my1 = (ik.root.y + ik.joint.y) * 0.5;
        const mx2 = (ik.joint.x + ik.end.x) * 0.5;
        const my2 = (ik.joint.y + ik.end.y) * 0.5;
        ln.hairs.setAttribute(
          'd',
          `M ${mx1.toFixed(1)} ${my1.toFixed(1)} l ${(side * 2.0).toFixed(1)} -1.1 M ${mx2.toFixed(1)} ${my2.toFixed(1)} l ${(side * 1.7).toFixed(1)} 1.0`
        );
      }

      // Pedipalp tapping / scanning animation
      const ps = Math.sin(time * (threatened ? 18 : 5.4)) * 1.3;
      palpL.setAttribute('d', `M -2.4 7.6 Q ${(-4.4 - ps * 0.35).toFixed(1)} 10.5 ${(-2.5 + ps * 0.25).toFixed(1)} 12.2`);
      palpR.setAttribute('d', `M 2.4 7.6 Q ${(4.4 + ps * 0.35).toFixed(1)} 10.5 ${(2.5 - ps * 0.25).toFixed(1)} 12.2`);
    }

    function destroy() {
      if (rootG && rootG.parentNode) rootG.parentNode.removeChild(rootG);
    }

    return Object.freeze({ update, destroy });
  }

  return Object.freeze({
    LEG_SPECS,
    solveLegIK,
    createAnimator,
  });
});
