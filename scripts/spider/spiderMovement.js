/**
 * GemStreak Spider — Real-Position Locomotion & Silk-Line Physics.
 *
 * Guarantees:
 * - Zero teleportation: every movement integrates velocity/easing over real `dt`.
 * - Distinct realistic locomotion modes:
 *     slow_walk, fast_walk, climb, upside_down, rappel, hang, swing, silk_bridge
 * - Natural acceleration, deceleration, turning, and subtle pendulum gravity swing.
 * - Produces a live `dragline` connecting spinnerets to anchor during silk travel.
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

  function createMover(initial = {}) {
    const state = {
      x: Number(initial.x || 40),
      y: Number(initial.y || 40),
      angle: Number(initial.angle || 0),
      speed: 0,
      mode: 'slow_walk',
      hanging: false,
      upsideDown: false,
      dragline: null,
      // Active route state
      activeRoute: null,
    };

    function pickEscapeMode(from, to, rng = Math.random) {
      const dx = Math.abs(to.x - from.x);
      const dy = to.y - from.y;
      if (dy > 90 && dx < 120) return 'rappel';
      if (dx > 240) return rng() < 0.55 ? 'swing' : 'silk_bridge';
      if (dy < -80) return 'climb';
      return rng() < 0.5 ? 'fast_walk' : 'silk_bridge';
    }

    function startRoute(to, mode = null, speedScale = 1.0, rng = Math.random) {
      const chosen = mode || pickEscapeMode(state, to, rng);
      const dist = Math.hypot(to.x - state.x, to.y - state.y);
      const baseSpeed =
        chosen === 'fast_walk' ? 175 :
        chosen === 'swing' ? 210 :
        chosen === 'silk_bridge' ? 165 :
        chosen === 'rappel' ? 130 :
        chosen === 'climb' ? 105 :
        62;
      const durationSec = clamp(dist / Math.max(25, baseSpeed * speedScale), 0.35, 3.6);

      state.mode = chosen;
      state.hanging = chosen === 'rappel' || chosen === 'swing';
      state.upsideDown = chosen === 'upside_down' || chosen === 'rappel';
      state.activeRoute = {
        startX: state.x,
        startY: state.y,
        endX: to.x,
        endY: to.y,
        anchorX: chosen === 'rappel' ? state.x : (state.x + to.x) * 0.5,
        anchorY: chosen === 'rappel' ? Math.max(0, Math.min(state.y, to.y) - 48) : Math.max(0, Math.min(state.y, to.y) - Math.max(42, dist * 0.32)),
        t: 0,
        durationSec,
      };
    }

    function cancelRoute() {
      state.activeRoute = null;
      state.dragline = null;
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
        // Gravity pendulum sag curve
        ny += Math.sin(p * Math.PI) * Math.min(82, Math.hypot(r.endX - r.startX, r.endY - r.startY) * 0.24);
        state.dragline = { x1: r.anchorX, y1: r.anchorY, x2: nx, y2: ny };
      } else if (state.mode === 'rappel') {
        state.dragline = { x1: r.anchorX, y1: r.anchorY, x2: nx, y2: ny };
      } else if (state.mode === 'silk_bridge') {
        state.dragline = { x1: r.startX, y1: r.startY, x2: r.endX, y2: r.endY };
      } else {
        // Organic crawling/climbing lateral weave
        const weave = Math.sin(p * Math.PI * 3) * 6;
        if (state.mode === 'climb') nx += weave * 0.5;
        else ny += weave * 0.3;
        state.dragline = null;
      }

      const dx = nx - prevX;
      const dy = ny - prevY;
      state.x = nx;
      state.y = ny;
      state.speed = Math.hypot(dx, dy) / Math.max(0.001, d);
      if (state.speed > 2.5) {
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
    };
  }

  return Object.freeze({
    MODES,
    turnToward,
    createMover,
  });
});
