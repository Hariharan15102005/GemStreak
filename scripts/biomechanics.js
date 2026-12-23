/**
 * GemStreak v2.2.0 — Shared Procedural Biomechanics, IK & Multi-Head AI Module.
 *
 * Pure mathematical, deterministic, zero-dependency module providing:
 * - 10 reusable locomotion profiles.
 * - Analytical 2-bone Inverse Kinematics (IK) with joint clamping.
 * - 3-joint articulated wing solver (shoulder -> elbow -> wrist -> tip + feathered spread/fold).
 * - Travelling-wave spine/tail/tentacle solver with inertia lag.
 * - Independent per-head AI brain scheduler (orientation, eye blink, jaw, tongue, state).
 * - Diagonal quadruped / alternating bipedal gait & weight-transfer solver.
 * - Unique sleep/wake pose envelopes per locomotion family.
 * - Action preparation -> execution -> recovery phase envelope.
 *
 * Zero hardcoded creature names or IDs anywhere.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.biomechanics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * 10 Reusable Locomotion Profiles (configured per creature in creatures.js).
   */
  const LOCOMOTION_PROFILES = Object.freeze({
    avian_flight: Object.freeze({
      id: 'avian_flight',
      flapFreq: 7.4,
      bankFactor: 0.24,
      glideThreshold: 0.45,
      tailSteer: 0.35,
      wingFoldOnRest: true,
    }),
    winged_reptilian_flight: Object.freeze({
      id: 'winged_reptilian_flight',
      flapFreq: 4.8,
      bankFactor: 0.18,
      glideThreshold: 0.52,
      tailSteer: 0.45,
      wingFoldOnRest: true,
    }),
    quadrupedal_walk: Object.freeze({
      id: 'quadrupedal_walk',
      stepFreq: 5.2,
      weightShift: 2.8,
      phaseOffsets: Object.freeze([0, Math.PI, Math.PI, 0]), // Diagonal trot FL/RR, FR/RL
    }),
    bipedal_walk: Object.freeze({
      id: 'bipedal_walk',
      stepFreq: 3.6,
      weightShift: 4.2,
      phaseOffsets: Object.freeze([0, Math.PI]),
    }),
    knuckle_walk: Object.freeze({
      id: 'knuckle_walk',
      stepFreq: 3.8,
      weightShift: 5.0,
      phaseOffsets: Object.freeze([0, Math.PI, Math.PI * 0.65, Math.PI * 1.65]),
    }),
    serpentine_slither: Object.freeze({
      id: 'serpentine_slither',
      waveFreq: 2.6,
      waveLength: 3.8,
      amplitude: 10.5,
    }),
    aquatic_undulation: Object.freeze({
      id: 'aquatic_undulation',
      waveFreq: 2.8,
      waveLength: 4.2,
      amplitude: 13.5,
    }),
    tentacle_locomotion: Object.freeze({
      id: 'tentacle_locomotion',
      waveFreq: 2.1,
      curlAmp: 0.58,
      extendRatio: 1.24,
    }),
    heavy_titan_walk: Object.freeze({
      id: 'heavy_titan_walk',
      stepFreq: 2.2,
      weightShift: 6.2,
      phaseOffsets: Object.freeze([0, Math.PI]),
    }),
    magical_floating: Object.freeze({
      id: 'magical_floating',
      bobFreq: 1.5,
      bobAmp: 6.5,
      driftAmp: 4.0,
    }),
  });

  const SLEEP_POSES = Object.freeze({
    bird_tuck: 'bird_tuck',
    serpent_coil: 'serpent_coil',
    tentacle_wrap: 'tentacle_wrap',
    titan_crouch: 'titan_crouch',
    celestial_meditation: 'celestial_meditation',
  });

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  /**
   * Analytical 2-bone Inverse Kinematics (2D plane with bend direction).
   * Returns exact { joint, end } coordinates respecting bone lengths (never stretches or breaks!).
   */
  function solveTwoBoneIK(rootPt, targetPt, len1, len2, bendDir = 1) {
    const dx = targetPt.x - rootPt.x;
    const dy = targetPt.y - rootPt.y;
    const rawDist = Math.hypot(dx, dy) || 0.0001;
    const maxReach = Math.max(0.001, (len1 + len2) * 0.995);
    const minReach = Math.max(0.001, Math.abs(len1 - len2) + 0.01);
    const dist = clamp(rawDist, minReach, maxReach);

    const baseAngle = Math.atan2(dy, dx);
    const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const angleA = Math.acos(cosA) * (bendDir >= 0 ? 1 : -1);

    const joint = {
      x: rootPt.x + Math.cos(baseAngle + angleA) * len1,
      y: rootPt.y + Math.sin(baseAngle + angleA) * len1,
    };
    const end = {
      x: rootPt.x + (dx / rawDist) * dist,
      y: rootPt.y + (dy / rawDist) * dist,
    };
    return { root: rootPt, joint, end };
  }

  /**
   * 3-joint articulated wing solver (shoulder -> elbow -> wrist -> tip).
   * Automatically folds cleanly toward the torso when `foldRatio` approaches 1 (resting/sleeping).
   */
  function solveWingJoints(shoulder, side, span, flapAngle, foldRatio = 0) {
    const f = clamp(foldRatio, 0, 1);
    const open = 1 - f * 0.72;
    const upper = span * 0.36 * open;
    const forearm = span * 0.34 * open;
    const hand = span * 0.30 * open;

    const a1 = flapAngle * (1 - f * 0.85) + f * 1.15;
    const elbow = {
      x: shoulder.x + side * Math.cos(a1) * upper,
      y: shoulder.y - Math.sin(a1) * upper + f * 8,
      z: shoulder.z - 4 * open + f * 5,
    };
    const a2 = a1 - (0.35 + Math.sin(flapAngle) * 0.28) * (1 - f);
    const wrist = {
      x: elbow.x + side * Math.cos(a2) * forearm,
      y: elbow.y - Math.sin(a2) * forearm + f * 10,
      z: elbow.z - 5 * open,
    };
    const a3 = a2 - (0.28 - Math.cos(flapAngle) * 0.22) * (1 - f);
    const tip = {
      x: wrist.x + side * Math.cos(a3) * hand,
      y: wrist.y - Math.sin(a3) * hand + f * 9,
      z: wrist.z - 6 * open,
    };
    return { shoulder, elbow, wrist, tip, foldRatio: f };
  }

  /**
   * Travelling-wave chain solver for tails, serpentine spines, necks, and tentacles.
   * Produces organic base-to-tip propagation with inertia lag.
   */
  function solveWaveChain(origin, segmentCount, segmentLen, time, opts = {}) {
    const dirX = opts.dirX ?? 1;
    const dirY = opts.dirY ?? 0;
    const waveFreq = opts.waveFreq ?? 2.4;
    const waveLen = opts.waveLen ?? 3.6;
    const amp = opts.amp ?? 8;
    const curl = opts.curl ?? 0; // Positive curls inward (e.g., sleeping coil or Kraken grip).
    const baseAngle = Math.atan2(dirY, dirX);

    const nodes = [{ x: origin.x, y: origin.y, z: origin.z || 0 }];
    let angle = baseAngle;
    for (let i = 1; i <= segmentCount; i++) {
      const f = i / Math.max(1, segmentCount);
      const wave = Math.sin(time * waveFreq - f * waveLen) * (amp / 22) * (0.4 + f * 0.9);
      angle = baseAngle + wave + curl * f * f;
      const prev = nodes[i - 1];
      nodes.push({
        x: prev.x + Math.cos(angle) * segmentLen,
        y: prev.y + Math.sin(angle) * segmentLen,
        z: (origin.z || 0) + Math.cos(time * (waveFreq * 0.8) - f * waveLen) * (amp * 0.55) * f,
      });
    }
    return nodes;
  }

  /**
   * Independent AI brain pool for multi-headed organisms (e.g., Hydra 2->6 heads).
   * Guarantees heads look in different directions, blink independently, rest independently,
   * and coordinate only during `SPECIAL_ACTION` attacks.
   */
  function createHeadBrains(count, rng = Math.random) {
    const brains = [];
    for (let i = 0; i < count; i++) {
      const spread = count === 1 ? 0 : (i / (count - 1) - 0.5) * 2;
      brains.push({
        index: i,
        spread,
        state: i % 3 === 1 ? 'observe' : 'idle',
        yaw: spread * 0.45,
        pitch: 0,
        targetYaw: spread * 0.45 + (rng() - 0.5) * 0.4,
        targetPitch: (rng() - 0.5) * 0.25,
        eyeClosed: false,
        jawOpen: 0,
        tongueOut: 0,
        blinkTimer: 1.5 + rng() * 4,
        thinkTimer: 1.2 + rng() * 3.5,
      });
    }
    return brains;
  }

  function stepHeadBrains(brains, dt, options = {}) {
    const rng = options.rng || Math.random;
    const isSleeping = Boolean(options.sleeping);
    const isAttacking = Boolean(options.attacking);

    for (const h of brains) {
      h.thinkTimer -= dt;
      h.blinkTimer -= dt;

      if (isSleeping) {
        h.state = 'rest';
        h.targetYaw = h.spread * 0.7;
        h.targetPitch = 0.45;
        h.eyeClosed = true;
        h.jawOpen = Math.max(0, h.jawOpen - dt * 2.5);
        h.tongueOut = 0;
      } else if (isAttacking) {
        h.state = 'attack';
        h.targetYaw = h.spread * 0.22;
        h.targetPitch = -0.18;
        h.eyeClosed = false;
        h.jawOpen = Math.min(1, h.jawOpen + dt * 3.2);
        h.tongueOut = h.index % 2 === 0 ? Math.sin(dt * 10 + h.index) * 0.5 + 0.5 : 0;
      } else {
        if (h.thinkTimer <= 0) {
          h.thinkTimer = 1.6 + rng() * 3.2;
          const roll = rng();
          h.state = roll < 0.2 ? 'hiss' : roll < 0.45 ? 'observe' : roll < 0.6 ? 'rest' : 'idle';
          h.targetYaw = h.spread * 0.55 + (rng() - 0.5) * 0.85;
          h.targetPitch = h.state === 'rest' ? 0.35 : (rng() - 0.5) * 0.45;
        }
        if (h.blinkTimer <= 0) {
          h.eyeClosed = !h.eyeClosed;
          h.blinkTimer = h.eyeClosed ? 0.14 + rng() * 0.08 : 2.6 + rng() * 4.5;
        }
        const wantJaw = h.state === 'hiss' ? 0.75 : 0;
        h.jawOpen += (wantJaw - h.jawOpen) * clamp(dt * 4, 0, 1);
        h.tongueOut = h.state === 'hiss' ? 1 : Math.max(0, h.tongueOut - dt * 3);
      }

      const lerpRate = clamp(dt * 3.2, 0, 1);
      h.yaw += (h.targetYaw - h.yaw) * lerpRate;
      h.pitch += (h.targetPitch - h.pitch) * lerpRate;
    }
    return brains;
  }

  /**
   * Gait & weight-transfer solver returning foot lift + body bob for bipedal/quadruped steps.
   */
  function solveGait(profileId, phase, isMoving) {
    const profile = LOCOMOTION_PROFILES[profileId] || LOCOMOTION_PROFILES.bipedal_walk;
    const offsets = profile.phaseOffsets || [0, Math.PI];
    const limbs = offsets.map((off) => {
      if (!isMoving) return { swing: 0, lift: 0, grounded: true };
      const s = Math.sin(phase + off);
      return {
        swing: s,
        lift: Math.max(0, s),
        grounded: s <= 0,
      };
    });
    const bodyShift = isMoving ? Math.sin(phase) * (profile.weightShift || 2.5) : 0;
    const bodyBob = isMoving ? Math.abs(Math.cos(phase)) * 2.4 : 0;
    return { limbs, bodyShift, bodyBob };
  }

  /**
   * Action Preparation -> Execution -> Recovery envelope (0..1 progress input).
   */
  function evaluateActionPhase(progress01) {
    const p = clamp(progress01, 0, 1);
    if (p < 0.28) {
      const k = p / 0.28;
      return { stage: 'preparation', intensity: k * k, charge: k, release: 0 };
    }
    if (p < 0.78) {
      const k = (p - 0.28) / 0.5;
      return { stage: 'execution', intensity: 1, charge: 1, release: Math.sin(k * Math.PI) * 0.4 + 0.6 };
    }
    const k = 1 - (p - 0.78) / 0.22;
    return { stage: 'recovery', intensity: Math.max(0, k), charge: Math.max(0, k), release: Math.max(0, k * 0.5) };
  }

  /**
   * Sleep pose envelope parameters (smooth transition between awake=0 and asleep=1).
   */
  function computeSleepEnvelope(sleepPose, sleepRatio01) {
    const s = clamp(sleepRatio01, 0, 1);
    switch (sleepPose) {
      case SLEEP_POSES.bird_tuck:
        return { pose: sleepPose, wingFold: s, headTuck: s * 0.85, bodyDrop: s * 6, eyeClose: s, breathScale: 1 - s * 0.35 };
      case SLEEP_POSES.serpent_coil:
        return { pose: sleepPose, coil: s * 0.75, bodyDrop: s * 5, eyeClose: s, breathScale: 1 - s * 0.4 };
      case SLEEP_POSES.tentacle_wrap:
        return { pose: sleepPose, curl: s * 0.9, bodyDrop: s * 4, eyeClose: s, breathScale: 1 - s * 0.38 };
      case SLEEP_POSES.celestial_meditation:
        return { pose: sleepPose, wingFold: s * 0.45, floatSlow: s * 0.5, eyeClose: s, breathScale: 1 - s * 0.3 };
      case SLEEP_POSES.titan_crouch:
      default:
        return { pose: sleepPose || SLEEP_POSES.titan_crouch, crouch: s * 9, bodyDrop: s * 8, eyeClose: s, breathScale: 1 - s * 0.32 };
    }
  }

  return Object.freeze({
    LOCOMOTION_PROFILES,
    SLEEP_POSES,
    solveTwoBoneIK,
    solveWingJoints,
    solveWaveChain,
    createHeadBrains,
    stepHeadBrains,
    solveGait,
    evaluateActionPhase,
    computeSleepEnvelope,
  });
});
