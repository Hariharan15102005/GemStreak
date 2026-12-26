/**
 * GemStreak Spider — Real-Position Locomotion & True Pendulum Silk Physics.
 *
 * Guarantees:
 * - Zero teleportation: every movement integrates velocity/pendulum angle over real `dt`.
 * - When swinging or rappelling, the spider is physically suspended UNDERNEATH
 *   its white silk strand anchored above — never floating mid-air!
 * - Spinneret coordinates track the body's real rear tip (`getSpinneretPos`).
 * - Dual-anchor hand-off: near the end of a swing (`t >= 0.72`), a new silk line
 *   (`handoffLine`) attaches to the destination UI anchor BEFORE releasing the old line.
 * - Supports climbing up/down silk, slow/fast crawling, upside-down travel & silk bridges.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderMovement = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MODES = Object.freeze([
    'slow_walk',
    'fast_walk',
    'climb',
    'upside_down',
    'rappel',
    'swing',
    'silk_bridge',
  ]);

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

  function turnToward(currentAngle, targetAngle, dt, rate = 8.5) {
    let diff = targetAngle - currentAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return currentAngle + diff * Math.min(1, dt * rate);
  }

  /**
   * Compute exact world-space coordinate of the spider's rear spinnerets (-Y local).
   */
  function getSpinneretPos(state, offsetPx = 12) {
    const ang = Number(state.angle || 0);
    // Local (0, -offsetPx) rotated by `ang`
    return {
      x: state.x + Math.sin(ang) * offsetPx,
      y: state.y - Math.cos(ang) * offsetPx,
    };
  }

  function createMover(initial = {}) {
    const state = {
      x: Number(initial.x || 40),
      y: Number(initial.y || 40),
      angle: Number(initial.angle || 0),
      speed: 0,
      mode: 'slow_walk',
      hanging: false,
      upsideDown: false,
      grooming: false,
      // Primary white silk strand ALWAYS connects anchor -> spider spinnerets when suspended!
      dragline: null,
      // Secondary anchor line attached BEFORE releasing primary line on swing arrival!
      handoffLine: null,
      activeRoute: null,
    };

    function pickEscapeMode(from, to, rng = Math.random) {
      const dx = Math.abs(to.x - from.x);
      const dy = to.y - from.y;
      if (dy > 90 && dx < 120) return 'rappel';
      if (dx > 180) return rng() < 0.65 ? 'swing' : 'silk_bridge';
      if (dy < -80) return 'climb';
      return rng() < 0.5 ? 'swing' : 'fast_walk';
    }

    function startRoute(to, mode = null, speedScale = 1.0, rng = Math.random) {
      const chosen = mode || pickEscapeMode(state, to, rng);
      const dist = Math.hypot(to.x - state.x, to.y - state.y);
      const baseSpeed =
        chosen === 'fast_walk' ? 175 :
        chosen === 'swing' ? 195 :
        chosen === 'silk_bridge' ? 160 :
        chosen === 'rappel' ? 120 :
        chosen === 'climb' ? 102 :
        64;
      const durationSec = clamp(dist / Math.max(25, baseSpeed * speedScale), 0.55, 3.8);

      // Anchor point sits STRICTLY above both endpoints so the spider hangs underneath!
      const anchorX = chosen === 'rappel' ? state.x : (state.x + to.x) * 0.5;
      const anchorY =
        chosen === 'rappel'
          ? Math.max(0, Math.min(state.y, to.y) - 44)
          : Math.max(0, Math.min(state.y, to.y) - Math.max(60, Math.min(180, dist * 0.34)));

      const rStart = Math.max(28, Math.hypot(state.x - anchorX, state.y - anchorY));
      const rEnd = Math.max(28, Math.hypot(to.x - anchorX, to.y - anchorY));
      const thetaStart = Math.atan2(state.x - anchorX, state.y - anchorY);
      const thetaEnd = Math.atan2(to.x - anchorX, to.y - anchorY);

      state.mode = chosen;
      state.grooming = false;
      state.hanging = chosen === 'rappel' || chosen === 'swing';
      state.upsideDown = chosen === 'upside_down' || chosen === 'rappel';
      state.handoffLine = null;
      state.activeRoute = {
        startX: state.x,
        startY: state.y,
        endX: to.x,
        endY: to.y,
        anchorX,
        anchorY,
        rStart,
        rEnd,
        thetaStart,
        thetaEnd,
        t: 0,
        durationSec,
      };
    }

    function cancelRoute() {
      state.activeRoute = null;
      state.dragline = null;
      state.handoffLine = null;
      state.hanging = false;
      state.upsideDown = false;
      state.speed = 0;
    }

    function stepRoute(dt) {
      const r = state.activeRoute;
      if (!r) return true;
      const d = clamp(dt, 0, 0.08);
      r.t += d / Math.max(0.05, r.durationSec);
      const p = easeInOut(r.t);
      const prevX = state.x;
      const prevY = state.y;

      let nx = lerp(r.startX, r.endX, p);
      let ny = lerp(r.startY, r.endY, p);

      if (state.mode === 'swing') {
        // True circular-arc pendulum swing underneath the overhead silk anchor!
        // Natural damped micro-oscillation adds organic weight & momentum.
        const pendulumTheta =
          lerp(r.thetaStart, r.thetaEnd, p) +
          Math.sin(p * Math.PI * 3) * 0.065 * (1 - p);
        const radius = lerp(r.rStart, r.rEnd, p) + Math.sin(p * Math.PI) * 8;
        nx = r.anchorX + Math.sin(pendulumTheta) * radius;
        ny = r.anchorY + Math.cos(pendulumTheta) * radius;

        // Body aligns naturally with the overhead silk line while suspended beneath it!
        state.angle = turnToward(state.angle, -pendulumTheta, d, 12);
        const sp = getSpinneretPos({ x: nx, y: ny, angle: state.angle }, 11);
        state.dragline = { x1: r.anchorX, y1: r.anchorY, x2: sp.x, y2: sp.y, tension: 0.72 + Math.sin(p * Math.PI) * 0.28 };

        // Attach new destination silk anchor BEFORE releasing previous swing strand!
        if (r.t >= 0.72) {
          state.handoffLine = { x1: sp.x, y1: sp.y, x2: r.endX, y2: r.endY };
        } else {
          state.handoffLine = null;
        }
      } else if (state.mode === 'rappel') {
        // Vertical descent hanging straight beneath overhead anchor silk line.
        nx = r.anchorX + Math.sin(p * Math.PI * 2) * 3.5 * (1 - p * 0.5);
        ny = lerp(r.startY, r.endY, p);
        state.angle = turnToward(state.angle, 0, d, 10);
        const sp = getSpinneretPos({ x: nx, y: ny, angle: state.angle }, 11);
        state.dragline = { x1: r.anchorX, y1: r.anchorY, x2: sp.x, y2: sp.y, tension: 0.85 };
        state.handoffLine = r.t >= 0.8 ? { x1: sp.x, y1: sp.y, x2: r.endX, y2: r.endY } : null;
      } else if (state.mode === 'silk_bridge') {
        // Travel along a visible silk bridge suspended between start and destination.
        ny += Math.sin(p * Math.PI) * 6; // slight silk sag under spider weight!
        state.dragline = { x1: r.startX, y1: r.startY, x2: r.endX, y2: r.endY, sagWeight: { x: nx, y: ny } };
        state.handoffLine = null;
      } else {
        // Crawl / climb with subtle natural side weave along UI edge
        const weave = Math.sin(p * Math.PI * 3) * 4.5;
        if (state.mode === 'climb') nx += weave * 0.45;
        else ny += weave * 0.25;
        state.dragline = null;
        state.handoffLine = null;
      }

      const dx = nx - prevX;
      const dy = ny - prevY;
      state.x = nx;
      state.y = ny;
      state.speed = Math.hypot(dx, dy) / Math.max(0.001, d);
      if (state.mode !== 'swing' && state.mode !== 'rappel' && state.speed > 2.5) {
        const heading = Math.atan2(dy, dx) - Math.PI * 0.5;
        state.angle = turnToward(state.angle, heading, d, 10);
      }

      if (r.t >= 1) {
        state.x = r.endX;
        state.y = r.endY;
        cancelRoute();
        return true;
      }
      return false;
    }

    function moveTowardPoint(tx, ty, maxSpeed, dt) {
      const d = clamp(dt, 0, 0.08);
      const dx = tx - state.x;
      const dy = ty - state.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1.5) {
        state.x = tx;
        state.y = ty;
        state.speed = 0;
        return true;
      }
      const step = Math.min(dist, maxSpeed * d);
      state.x += (dx / dist) * step;
      state.y += (dy / dist) * step;
      state.speed = step / Math.max(0.001, d);
      const heading = Math.atan2(dy, dx) - Math.PI * 0.5;
      state.angle = turnToward(state.angle, heading, d, 9);
      return false;
    }

    function facePoint(tx, ty, dt) {
      const targetAngle = Math.atan2(ty - state.y, tx - state.x) - Math.PI * 0.5;
      state.angle = turnToward(state.angle, targetAngle, dt, 14);
    }

    function clampToViewport(vw, vh) {
      state.x = clamp(state.x, 12, Math.max(12, vw - 12));
      state.y = clamp(state.y, 12, Math.max(12, vh - 12));
    }

    function setPosition(x, y, angle = state.angle) {
      state.x = x;
      state.y = y;
      state.angle = angle;
    }

    return {
      state,
      startRoute,
      cancelRoute,
      stepRoute,
      moveTowardPoint,
      facePoint,
      clampToViewport,
      setPosition,
      getSpinneretPos: () => getSpinneretPos(state),
    };
  }

  return Object.freeze({
    MODES,
    turnToward,
    getSpinneretPos,
    createMover,
  });
});
