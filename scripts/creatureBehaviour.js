/**
 * GemStreak v2.0.1 — 16-State Creature Life Simulation & Safe Virtual Roaming Engine.
 *
 * Implements:
 * - All 16 functional states with entry/exit hooks, cooldowns, and valid next-state graphs.
 * - Locomotion-specific lifecycles:
 *     Flyer:    ENTERING -> IDLE/OBSERVING -> TAKING_OFF -> FLYING -> LANDING -> IDLE/RESTING
 *     Walker:   ENTERING -> BREATHING/OBSERVING -> WALKING -> TURNING/RESTING -> SPECIAL_ACTION
 *     Swimmer:  ENTERING -> SWIMMING -> FLOATING -> OBSERVING -> SPECIAL_ACTION (resurface)
 *     Floater:  ENTERING -> FLOATING -> OBSERVING -> SPECIAL_ACTION (cosmic/divine pulse)
 *     Anchored: ENTERING -> IDLE/OBSERVING -> BREATHING/RESTING -> SPECIAL_ACTION
 * - Safe viewport-margin virtual waypoints (never covers central heatmap/tables).
 * - Synchronized procedural Web Audio hooks via optional soundManager instance.
 * - Single managed timer, pause on hidden tab, reduced-motion & low-perf support, clean teardown.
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
  root.GemStreak.creatureBehaviour = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (creaturesMod) {
  'use strict';

  const { STATES, LOCOMOTION } = creaturesMod;

  // Safe margin-only virtual landing zones (relative to bottom-right origin: { dx, dy } offsets).
  // Kept strictly along viewport borders so LeetCode's central heatmap and lists stay clear.
  const SAFE_ZONES = Object.freeze({
    br: { id: 'br', label: 'bottom-right', anchorX: 'right', anchorY: 'bottom', xRatio: 0.96, yRatio: 0.96 },
    mr: { id: 'mr', label: 'mid-right', anchorX: 'right', anchorY: 'middle', xRatio: 0.96, yRatio: 0.62 },
    tr: { id: 'tr', label: 'upper-right', anchorX: 'right', anchorY: 'top', xRatio: 0.96, yRatio: 0.24 },
    bc: { id: 'bc', label: 'bottom-center', anchorX: 'center', anchorY: 'bottom', xRatio: 0.72, yRatio: 0.96 },
    bl: { id: 'bl', label: 'bottom-left', anchorX: 'left', anchorY: 'bottom', xRatio: 0.04, yRatio: 0.96 },
  });

  function randBetween(min, max, rng = Math.random) {
    return min + rng() * Math.max(0, max - min);
  }

  /**
   * Compute a clamped safe pixel coordinate inside the viewport for a virtual landing zone.
   */
  function computeZonePosition(zoneId, viewportWidth = 1280, viewportHeight = 800, stageWidth = 146, stageHeight = 146) {
    const zone = SAFE_ZONES[zoneId] || SAFE_ZONES.br;
    const pad = 16;
    const minLeft = pad;
    const maxLeft = Math.max(pad, viewportWidth - stageWidth - pad);
    const minTop = Math.max(pad + 48, pad); // Stay below LeetCode top nav bar.
    const maxTop = Math.max(minTop, viewportHeight - stageHeight - pad);

    const rawLeft = zone.xRatio * (viewportWidth - stageWidth);
    const rawTop = zone.yRatio * (viewportHeight - stageHeight);
    return {
      zoneId: zone.id,
      left: Math.round(Math.min(maxLeft, Math.max(minLeft, rawLeft))),
      top: Math.round(Math.min(maxTop, Math.max(minTop, rawTop))),
    };
  }

  /**
   * Pure deterministic transition planner (unit-testable with custom rng/now).
   */
  function pickNextState(creature, context = {}) {
    const allowed = new Set(creature.allowedStates || [STATES.IDLE, STATES.BREATHING]);
    const currentState = context.currentState || STATES.IDLE;
    const now = typeof context.now === 'number' ? context.now : Date.now();
    const lastSpecialAt = typeof context.lastSpecialAt === 'number' ? context.lastSpecialAt : 0;
    const rng = typeof context.rng === 'function' ? context.rng : Math.random;
    const allowRoaming = context.allowRoaming !== false;
    const cfg = creature.behaviour || {};
    const loco = creature.locomotion || LOCOMOTION.WALKER;

    const cooldownReady = now - lastSpecialAt >= (cfg.specialCooldownMs || 16000);

    // Mandatory natural lifecycle sequences.
    if (currentState === STATES.ENTERING) {
      if (loco === LOCOMOTION.SWIMMER && allowed.has(STATES.SWIMMING)) return STATES.SWIMMING;
      if (loco === LOCOMOTION.FLOATER && allowed.has(STATES.FLOATING)) return STATES.FLOATING;
      return allowed.has(STATES.OBSERVING) ? STATES.OBSERVING : STATES.IDLE;
    }
    if (currentState === STATES.TAKING_OFF) {
      return allowed.has(STATES.FLYING) ? STATES.FLYING : STATES.FLOATING;
    }
    if (currentState === STATES.FLYING) {
      return allowed.has(STATES.LANDING) ? STATES.LANDING : STATES.IDLE;
    }
    if (currentState === STATES.LANDING) {
      return allowed.has(STATES.RESTING) && rng() < 0.35 ? STATES.RESTING : STATES.IDLE;
    }
    if (
      currentState === STATES.SPECIAL_ACTION ||
      currentState === STATES.INTERACTING ||
      currentState === STATES.EVOLVING
    ) {
      if (loco === LOCOMOTION.FLOATER && allowed.has(STATES.FLOATING)) return STATES.FLOATING;
      if (loco === LOCOMOTION.SWIMMER && allowed.has(STATES.SWIMMING)) return STATES.SWIMMING;
      return allowed.has(STATES.BREATHING) && rng() < 0.5 ? STATES.BREATHING : STATES.IDLE;
    }

    // Rare signature special action when cooldown elapsed.
    if (
      allowed.has(STATES.SPECIAL_ACTION) &&
      cooldownReady &&
      rng() < (cfg.specialProbability || 0.16)
    ) {
      return STATES.SPECIAL_ACTION;
    }

    // Weighted organic pool adapted to anatomy/locomotion.
    const candidates = [];
    const add = (state, weight) => {
      if (allowed.has(state) && weight > 0) candidates.push([state, weight]);
    };

    add(STATES.IDLE, 2.4);
    add(STATES.BREATHING, 2.5);
    add(STATES.OBSERVING, 1.9);
    add(STATES.TURNING, 1.1);
    add(STATES.RESTING, 0.85);

    if (allowRoaming) {
      if (loco === LOCOMOTION.FLYER) {
        add(STATES.TAKING_OFF, 1.8);
        add(STATES.EXPLORING, 1.0);
        add(STATES.WALKING, 0.7);
      } else if (loco === LOCOMOTION.WALKER) {
        add(STATES.WALKING, 1.7);
        add(STATES.EXPLORING, 1.1);
      } else if (loco === LOCOMOTION.SWIMMER) {
        add(STATES.SWIMMING, 2.4);
        add(STATES.FLOATING, 1.5);
        add(STATES.EXPLORING, 1.1);
      } else if (loco === LOCOMOTION.FLOATER) {
        add(STATES.FLOATING, 2.6);
        add(STATES.EXPLORING, 0.8);
      } else {
        // Anchored creatures sway/explore in place gently using independent appendages.
        add(STATES.EXPLORING, 1.1);
        add(STATES.FLOATING, 0.9);
      }
    } else if (loco === LOCOMOTION.FLOATER) {
      add(STATES.FLOATING, 2.0);
    } else if (loco === LOCOMOTION.SWIMMER) {
      add(STATES.FLOATING, 1.6);
    }

    if (candidates.length === 0) return STATES.IDLE;
    const total = candidates.reduce((sum, [, w]) => sum + w, 0);
    let roll = rng() * total;
    for (const [state, weight] of candidates) {
      roll -= weight;
      if (roll <= 0) return state;
    }
    return candidates[0][0];
  }

  function getStateDurationMs(creature, state, rng = Math.random) {
    const cfg = creature.behaviour || {};
    const [minIdle, maxIdle] = cfg.idleDurationMs || [3200, 6200];
    switch (state) {
      case STATES.ENTERING:
        return 1400;
      case STATES.TAKING_OFF:
        return 950;
      case STATES.FLYING:
        return randBetween(2600, 4200, rng);
      case STATES.LANDING:
        return 900;
      case STATES.WALKING:
      case STATES.EXPLORING:
        return randBetween(2600, 4400, rng);
      case STATES.SWIMMING:
        return randBetween(3200, 5200, rng);
      case STATES.FLOATING:
        return randBetween(3600, 6000, rng);
      case STATES.OBSERVING:
        return randBetween(2400, 4200, rng);
      case STATES.TURNING:
        return 1700;
      case STATES.RESTING:
        return randBetween(4200, 7000, rng);
      case STATES.INTERACTING:
        return 1800;
      case STATES.SPECIAL_ACTION:
        if (creature.clickAction && Number.isFinite(Number(creature.clickAction.durationMs))) {
          return Number(creature.clickAction.durationMs);
        }
        return creature.cinematic === 'divine'
          ? 3800
          : creature.cinematic === 'special'
            ? 3600
            : 2800;
      case STATES.EVOLVING:
        return 3600;
      case STATES.BREATHING:
        return randBetween(minIdle * 0.9, maxIdle * 1.1, rng);
      case STATES.IDLE:
      default:
        return randBetween(minIdle, maxIdle, rng);
    }
  }

  function getSoundCategoryForState(state) {
    switch (state) {
      case STATES.TAKING_OFF: return 'takeoff';
      case STATES.FLYING: return 'wing';
      case STATES.LANDING: return 'landing';
      case STATES.WALKING: return 'footstep';
      case STATES.BREATHING: return 'breathing';
      case STATES.INTERACTING: return 'call';
      case STATES.SPECIAL_ACTION: return 'special';
      case STATES.EVOLVING: return 'evolution';
      default: return null;
    }
  }

  const LOCOMOTION_DEFAULT_MOVEMENT = Object.freeze({
    [LOCOMOTION.FLYER]: 'relocate_upward',
    [LOCOMOTION.WALKER]: 'short_step',
    [LOCOMOTION.SWIMMER]: 'swim_sweep',
    [LOCOMOTION.FLOATER]: 'float_rise',
    [LOCOMOTION.ANCHORED]: 'anchored_appendages',
  });

  const LOCOMOTION_DEFAULT_SOUND = Object.freeze({
    [LOCOMOTION.FLYER]: 'takeoff',
    [LOCOMOTION.WALKER]: 'footstep',
    [LOCOMOTION.SWIMMER]: 'breathing',
    [LOCOMOTION.FLOATER]: 'call',
    [LOCOMOTION.ANCHORED]: 'call',
  });

  /**
   * Pure universal data-driven interaction resolver.
   * Contains ZERO hardcoded creature ID/name checks — works automatically for
   * all configured creatures and any future creature added to creatures.js.
   */
  function resolveInteractionProfile(creature, interactionType = 'single_click') {
    const cfg = creature && creature.behaviour ? creature.behaviour : {};
    const loco = (creature && creature.locomotion) || LOCOMOTION.WALKER;
    const baseAction = creature && creature.clickAction ? creature.clickAction : null;
    const rareOverride = creature && creature.rareAction ? creature.rareAction : null;
    const defaultMove = LOCOMOTION_DEFAULT_MOVEMENT[loco] || 'short_step';
    const defaultSound = LOCOMOTION_DEFAULT_SOUND[loco] || 'call';

    const synthesized = {
      id: baseAction ? baseAction.id : `${loco}_signature`,
      label: baseAction ? baseAction.label : (creature && creature.signatureName) || 'Signature Action',
      durationMs: baseAction && baseAction.durationMs ? Number(baseAction.durationMs) : 2800,
      cooldownMs: baseAction && baseAction.cooldownMs ? Number(baseAction.cooldownMs) : 700,
      movementType: (baseAction && baseAction.movementType) || defaultMove,
      waveType: (baseAction && baseAction.waveType) || (creature && creature.particleType) || 'energy',
      burstCount: Math.min(12, Math.max(4, Number((baseAction && baseAction.burstCount) || 8))),
      soundSequence:
        baseAction && Array.isArray(baseAction.soundSequence) && baseAction.soundSequence.length > 0
          ? baseAction.soundSequence
          : [{ category: defaultSound, delayMs: 0 }, { category: 'special', delayMs: 420 }],
      interactionType,
      isRare: false,
      doubleWave: false,
    };

    if (interactionType === 'hover') {
      return {
        ...synthesized,
        id: 'hover_observe',
        label: cfg.interactionResponse || 'observe',
        durationMs: 1800,
        cooldownMs: 300,
        movementType: 'none',
        burstCount: 0,
        soundSequence: [],
      };
    }

    if (interactionType === 'double_click') {
      if (rareOverride) {
        return {
          ...synthesized,
          ...rareOverride,
          interactionType: 'double_click',
          isRare: true,
          doubleWave: true,
        };
      }
      // Dynamically escalate any creature's configured signature action into a rare special action.
      return {
        ...synthesized,
        label: `Rare · ${synthesized.label}`,
        durationMs: Math.round(synthesized.durationMs * 1.25),
        cooldownMs: Math.round(synthesized.cooldownMs * 1.4),
        burstCount: Math.min(16, synthesized.burstCount + 4),
        soundSequence: [
          ...synthesized.soundSequence,
          { category: loco === LOCOMOTION.FLOATER ? 'evolution' : 'roar', delayMs: Math.round(synthesized.durationMs * 0.55) },
        ],
        interactionType: 'double_click',
        isRare: true,
        doubleWave: true,
      };
    }

    return synthesized;
  }

  /**
   * Create a live behaviour controller bound to a creature's DOM element.
   * Handles both the centered popup Showcase mode (`useViewportRoaming: false`)
   * and full Profile Sanctuary roaming across safe virtual landing zones (`useViewportRoaming: true`).
   */
  function createController(element, creature, options = {}) {
    let active = true;
    let paused = false;
    let timer = null;
    let soundTimers = [];
    let currentState = STATES.IDLE;
    let lastSpecialAt = Number(options.initialLastSpecialAt || 0);
    let lastClickAt = 0;
    let lastInteractAt = 0;
    let isClickPlaying = false;
    let queuedClick = false;
    let activeClickActionId = null;
    let allowedZones = Array.isArray(options.allowedZones) && options.allowedZones.length > 0
      ? [...options.allowedZones]
      : null;
    let currentZoneId =
      options.initialZoneId && SAFE_ZONES[options.initialZoneId] ? options.initialZoneId : 'br';
    let facing = options.initialFacing === -1 ? -1 : 1;
    const stageEl = options.stageEl || null;
    const soundManager = options.soundManager || null;
    const useViewportRoaming = Boolean(options.useViewportRoaming && stageEl);

    const config = {
      roaming: options.roaming !== false,
      interactive: options.interactive !== false,
      intensity: options.intensity || 'normal', // 'low' | 'normal' | 'high'
      reducedEffects: Boolean(options.reducedEffects),
      reducedMotion:
        typeof options.reducedMotion === 'boolean'
          ? options.reducedMotion
          : typeof window !== 'undefined' &&
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      onStateChange: typeof options.onStateChange === 'function' ? options.onStateChange : null,
      onClickBurst: typeof options.onClickBurst === 'function' ? options.onClickBurst : null,
    };

    const intensityScale = config.reducedEffects
      ? 0.45
      : config.intensity === 'low'
        ? 0.6
        : config.intensity === 'high'
          ? 1.25
          : 1.0;

    function moveStageToZone(zoneId, durationMs = 2400) {
      if (!useViewportRoaming || !stageEl || typeof window === 'undefined') return;
      const pos = computeZonePosition(zoneId, window.innerWidth, window.innerHeight);
      const prevLeft = parseFloat(stageEl.style.left);
      if (Number.isFinite(prevLeft)) {
        facing = pos.left >= prevLeft ? 1 : -1;
      }
      currentZoneId = pos.zoneId;
      stageEl.style.setProperty('--gs-move-dur', `${Math.max(400, Math.round(durationMs))}ms`);
      stageEl.style.left = `${pos.left}px`;
      stageEl.style.top = `${pos.top}px`;
      stageEl.style.right = 'auto';
      stageEl.style.bottom = 'auto';
      stageEl.setAttribute('data-gs-zone', pos.zoneId);
    }

    function pickNextZone() {
      const zones =
        allowedZones && allowedZones.length > 0
          ? allowedZones
          : creature.behaviour && Array.isArray(creature.behaviour.roamZones)
            ? creature.behaviour.roamZones
            : ['br'];
      const others = zones.filter((z) => z !== currentZoneId);
      if (others.length === 0) return zones[0] || 'br';
      return others[Math.floor(Math.random() * others.length)];
    }

    function setAllowedZones(nextZones) {
      if (!Array.isArray(nextZones) || nextZones.length === 0) {
        allowedZones = null;
        return;
      }
      allowedZones = nextZones.filter((z) => Boolean(SAFE_ZONES[z]));
      if (allowedZones.length > 0 && !allowedZones.includes(currentZoneId)) {
        currentZoneId = allowedZones[0];
        // Gently relocate to a safe zone for the new page layout without resetting state.
        moveStageToZone(currentZoneId, 1200);
      }
    }

    function applyClasses(state) {
      if (!element) return;
      for (const s of Object.values(STATES)) {
        element.classList.remove(`gs-state-${s.toLowerCase()}`);
      }
      element.classList.add(`gs-state-${state.toLowerCase()}`);
      element.classList.toggle('gs-reduced-effects', config.reducedEffects);
      element.setAttribute('data-gs-state', state);
      element.setAttribute('data-gs-creature', creature.id);
      element.style.setProperty('--gs-breath-dur', `${creature.behaviour.breathFreqSec}s`);
      element.style.setProperty('--gs-intensity', String(intensityScale));
      element.style.setProperty('--gs-facing', String(facing));
      element.style.setProperty('--gs-energy', creature.energyAccent);
      element.style.setProperty('--gs-energy-primary', creature.energyPrimary);
      element.style.setProperty('--gs-energy-glow', creature.energyGlow);
    }

    function clearTimer() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function triggerAudio(state) {
      if (!soundManager || typeof soundManager.play !== 'function') return;
      const cat = getSoundCategoryForState(state);
      if (cat) {
        soundManager.play(cat, creature.soundProfile || creature.id);
      }
    }

    function transition(nextState, forcedDurationMs = null) {
      if (!active) return;
      if (nextState === STATES.SPECIAL_ACTION) {
        lastSpecialAt = Date.now();
      }
      currentState = nextState;

      const durationMs =
        typeof forcedDurationMs === 'number'
          ? forcedDurationMs
          : getStateDurationMs(creature, nextState);

      // Real virtual waypoint locomotion for moving states (never blocks central content!).
      const shouldMove =
        config.roaming &&
        !config.reducedMotion &&
        useViewportRoaming &&
        (nextState === STATES.FLYING ||
          nextState === STATES.WALKING ||
          nextState === STATES.SWIMMING ||
          nextState === STATES.EXPLORING);

      if (shouldMove) {
        const nextZone = pickNextZone();
        const moveDur = Math.round(durationMs / Math.max(0.4, creature.behaviour.moveSpeed || 0.8));
        moveStageToZone(nextZone, Math.min(4800, Math.max(1200, moveDur)));
      } else if (nextState === STATES.TURNING && !config.reducedMotion) {
        facing = facing === 1 ? -1 : 1;
      }

      applyClasses(nextState);
      triggerAudio(nextState);

      if (config.onStateChange) {
        config.onStateChange(nextState, creature);
      }

      clearTimer();
      if (!paused && !config.reducedMotion) {
        timer = setTimeout(tick, durationMs);
      }
    }

    function tick() {
      if (!active || paused || config.reducedMotion) return;
      const next = pickNextState(creature, {
        currentState,
        lastSpecialAt,
        allowRoaming: config.roaming,
      });
      transition(next);
    }

    function clearSoundTimers() {
      for (const id of soundTimers) clearTimeout(id);
      soundTimers = [];
    }

    function clearClickClasses() {
      if (!element) return;
      element.classList.remove('gs-click-active', 'gs-rare-active');
      element.removeAttribute('data-gs-click-action');
      element.removeAttribute('data-gs-interaction-type');
      activeClickActionId = null;
    }

    function scheduleSoundSequence(sequence = []) {
      if (!soundManager || typeof soundManager.play !== 'function') return;
      clearSoundTimers();
      for (const cue of sequence) {
        if (!cue || !cue.category) continue;
        const delay = Math.max(0, Number(cue.delayMs || 0));
        if (delay === 0) {
          soundManager.play(cue.category, creature.soundProfile || creature.id);
        } else {
          const t = setTimeout(() => {
            if (active && !paused) {
              soundManager.play(cue.category, creature.soundProfile || creature.id);
            }
          }, delay);
          soundTimers.push(t);
        }
      }
    }

    function performClickMovement(action) {
      if (!useViewportRoaming || !stageEl || config.reducedMotion) return;
      const moveType = action.movementType;
      if (moveType === 'short_step') {
        // Take a clear, visible grounded step within safe viewport bounds (never leaves margins).
        let curLeft = parseFloat(stageEl.style.left);
        if (!Number.isFinite(curLeft) && typeof stageEl.getBoundingClientRect === 'function') {
          curLeft = stageEl.getBoundingClientRect().left;
        }
        if (Number.isFinite(curLeft) && typeof window !== 'undefined') {
          const stepDir = facing === 1 ? -1 : 1;
          const nextLeft = curLeft + stepDir * 64;
          const minLeft = 16;
          const maxLeft = Math.max(minLeft, window.innerWidth - 162);
          if (nextLeft < minLeft || nextLeft > maxLeft) {
            // Near an edge: flip and step inward so every click visibly moves the creature.
            facing = -stepDir;
            const inwardLeft = Math.min(maxLeft, Math.max(minLeft, curLeft - stepDir * 64));
            stageEl.style.setProperty('--gs-move-dur', '950ms');
            stageEl.style.left = `${Math.round(inwardLeft)}px`;
          } else {
            facing = stepDir;
            stageEl.style.setProperty('--gs-move-dur', '950ms');
            stageEl.style.left = `${Math.round(nextLeft)}px`;
          }
        } else {
          const nextZone = pickNextZone();
          moveStageToZone(nextZone, 1400);
        }
        return;
      }
      // Flyers, swimmers, floaters, and multi-head/tentacled beasts all visibly relocate on click.
      const nextZone = pickNextZone();
      moveStageToZone(nextZone, Math.max(1300, Math.round(Number(action.durationMs || 2400) * 0.78)));
    }

    function finishClickAction() {
      isClickPlaying = false;
      clearClickClasses();
      clearSoundTimers();
      if (!active) return;

      // Consume at most ONE queued click smoothly after completion.
      if (queuedClick && config.interactive) {
        queuedClick = false;
        triggerClickAction();
        return;
      }

      const next = pickNextState(creature, {
        currentState: STATES.SPECIAL_ACTION,
        lastSpecialAt,
        allowRoaming: config.roaming,
      });
      transition(next);
    }

    /**
     * Universal data-driven interaction entry point.
     * Supports 'single_click' (signature action), 'double_click' (rare escalated special),
     * and 'hover' (subtle attention/observation).
     */
    function triggerInteractionEvent(interactionType = 'single_click') {
      if (!active || !config.interactive) return { triggered: false, reason: 'disabled' };
      if (currentState === STATES.EVOLVING) {
        return { triggered: false, reason: 'evolving' };
      }

      if (interactionType === 'hover') {
        if (
          isClickPlaying ||
          currentState === STATES.SPECIAL_ACTION ||
          currentState === STATES.FLYING
        ) {
          return { triggered: false, reason: 'busy' };
        }
        const profile = resolveInteractionProfile(creature, 'hover');
        transition(STATES.OBSERVING, profile.durationMs);
        return { triggered: true, actionId: profile.id, interactionType: 'hover' };
      }

      const action = resolveInteractionProfile(creature, interactionType);

      // If already executing a click action, queue at most ONE follow-up (ignore extra spam).
      if (isClickPlaying) {
        if (!queuedClick) {
          queuedClick = true;
          return { triggered: false, queued: true, reason: 'queued', actionId: action.id };
        }
        return { triggered: false, queued: false, reason: 'busy', actionId: action.id };
      }

      const now = Date.now();
      const cooldown = Number(action.cooldownMs || 700);
      if (now - lastClickAt < cooldown) {
        return { triggered: false, reason: 'cooldown', actionId: action.id };
      }

      lastClickAt = now;
      lastSpecialAt = now;
      isClickPlaying = true;
      activeClickActionId = action.id;
      currentState = STATES.SPECIAL_ACTION;
      clearTimer();

      performClickMovement(action);
      applyClasses(STATES.SPECIAL_ACTION);
      if (element) {
        element.classList.add('gs-click-active');
        if (action.isRare) element.classList.add('gs-rare-active');
        element.setAttribute('data-gs-click-action', action.id);
        element.setAttribute('data-gs-interaction-type', action.interactionType);
      }

      if (config.onClickBurst) {
        config.onClickBurst({ creature, action, reducedEffects: config.reducedEffects });
      }
      scheduleSoundSequence(action.soundSequence || []);
      if (config.onStateChange) {
        config.onStateChange(STATES.SPECIAL_ACTION, creature, action);
      }

      const runMs = config.reducedMotion ? 700 : Math.max(900, Number(action.durationMs || 2800));
      timer = setTimeout(finishClickAction, runMs);

      return {
        triggered: true,
        queued: false,
        actionId: action.id,
        interactionType: action.interactionType,
        isRare: Boolean(action.isRare),
        durationMs: runMs,
      };
    }

    function triggerClickAction() {
      return triggerInteractionEvent('single_click');
    }

    function triggerRareAction() {
      return triggerInteractionEvent('double_click');
    }

    function triggerSpecialAction() {
      if (!active || !config.interactive) return false;
      if (currentState === STATES.EVOLVING || isClickPlaying) return false;
      if (!creature.allowedStates.includes(STATES.SPECIAL_ACTION)) return false;
      transition(STATES.SPECIAL_ACTION);
      return true;
    }

    function triggerInteraction() {
      if (!active || !config.interactive || isClickPlaying) return false;
      const now = Date.now();
      if (now - lastInteractAt < 2600) return false;
      if (currentState === STATES.SPECIAL_ACTION || currentState === STATES.EVOLVING) return false;
      lastInteractAt = now;
      facing = facing === 1 ? -1 : 1;
      transition(STATES.INTERACTING);
      return true;
    }

    function triggerHover() {
      if (!active || !config.interactive || isClickPlaying) return false;
      if (
        currentState === STATES.SPECIAL_ACTION ||
        currentState === STATES.EVOLVING ||
        currentState === STATES.FLYING
      ) {
        return false;
      }
      transition(STATES.OBSERVING, 1800);
      return true;
    }

    function resetPosition() {
      const fallbackZone = allowedZones && allowedZones.length > 0 ? allowedZones[0] : 'br';
      currentZoneId = fallbackZone;
      facing = 1;
      moveStageToZone(fallbackZone, 600);
      applyClasses(currentState);
    }

    function getSnapshot() {
      return {
        creatureId: creature.id,
        zoneId: currentZoneId,
        facing,
        state: currentState,
        lastSpecialAt,
      };
    }

    function clampToViewport() {
      if (useViewportRoaming) {
        moveStageToZone(currentZoneId, 300);
      }
    }

    function setPaused(nextPaused) {
      paused = Boolean(nextPaused);
      if (paused) {
        clearTimer();
        clearSoundTimers();
        if (isClickPlaying) {
          isClickPlaying = false;
          queuedClick = false;
          clearClickClasses();
        }
      } else if (active && !config.reducedMotion && timer === null) {
        timer = setTimeout(tick, randBetween(1200, 2400));
      }
    }

    function setEvolving(isEvolving) {
      if (isEvolving) {
        clearTimer();
        clearSoundTimers();
        isClickPlaying = false;
        queuedClick = false;
        clearClickClasses();
        currentState = STATES.EVOLVING;
        applyClasses(STATES.EVOLVING);
      } else if (currentState === STATES.EVOLVING) {
        transition(
          creature.locomotion === LOCOMOTION.FLOATER && creature.allowedStates.includes(STATES.FLOATING)
            ? STATES.FLOATING
            : STATES.IDLE
        );
      }
    }

    function updateOptions(patch = {}) {
      if (typeof patch.roaming === 'boolean') {
        config.roaming = patch.roaming;
        if (!config.roaming && useViewportRoaming) resetPosition();
      }
      if (typeof patch.interactive === 'boolean') config.interactive = patch.interactive;
      if (patch.intensity) config.intensity = patch.intensity;
      if (typeof patch.reducedEffects === 'boolean') config.reducedEffects = patch.reducedEffects;
      applyClasses(currentState);
    }

    function destroy() {
      active = false;
      isClickPlaying = false;
      queuedClick = false;
      clearTimer();
      clearSoundTimers();
      clearClickClasses();
      if (element) {
        for (const s of Object.values(STATES)) {
          element.classList.remove(`gs-state-${s.toLowerCase()}`);
        }
      }
    }

    // Initialize position (respecting persisted zone & allowedZones for this page layout).
    const initialZone =
      allowedZones && allowedZones.length > 0 && !allowedZones.includes(currentZoneId)
        ? allowedZones[0]
        : currentZoneId;
    currentZoneId = initialZone;
    if (useViewportRoaming) {
      moveStageToZone(currentZoneId, 0);
    }
    const validInitialState =
      options.initialState &&
      creature.allowedStates.includes(options.initialState) &&
      options.initialState !== STATES.SPECIAL_ACTION &&
      options.initialState !== STATES.EVOLVING
        ? options.initialState
        : null;
    const startState = validInitialState
      ? validInitialState
      : !options.skipEntrance &&
          !config.reducedMotion &&
          creature.allowedStates.includes(STATES.ENTERING)
        ? STATES.ENTERING
        : STATES.IDLE;
    applyClasses(startState);
    currentState = startState;
    if (!config.reducedMotion) {
      timer = setTimeout(tick, getStateDurationMs(creature, startState));
    }

    return {
      getState: () => currentState,
      getZone: () => currentZoneId,
      getSnapshot,
      getClickState: () => ({
        isPlaying: isClickPlaying,
        isQueued: queuedClick,
        actionId: activeClickActionId,
        cooldownRemainingMs: Math.max(
          0,
          Number((creature.clickAction && creature.clickAction.cooldownMs) || 700) -
            (Date.now() - lastClickAt)
        ),
      }),
      triggerInteractionEvent,
      triggerClickAction,
      triggerRareAction,
      triggerSpecialAction,
      triggerInteraction,
      triggerHover,
      setAllowedZones,
      resetPosition,
      clampToViewport,
      setPaused,
      setEvolving,
      updateOptions,
      destroy,
    };
  }

  return Object.freeze({
    SAFE_ZONES,
    computeZonePosition,
    resolveInteractionProfile,
    pickNextState,
    getStateDurationMs,
    getSoundCategoryForState,
    createController,
  });
});
