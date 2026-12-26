/**
 * GemStreak Spider — Master Controller & Shadow DOM Coordinator.
 *
 * Orchestrates all independent spider modules cleanly inside an isolated
 * Shadow DOM root (zero CSS conflicts, zero LeetCode layout modifications,
 * zero hardcoded creature IDs or names):
 *   - environmentScanner.js
 *   - anchorManager.js
 *   - webBuilder.js
 *   - silkRenderer.js
 *   - spiderAI.js
 *   - spiderMovement.js
 *   - spiderAnimation.js
 *   - spiderInteraction.js
 *   - spiderStorage.js
 *
 * Supports:
 *   - `mode: 'viewport'` — Persistent 1-minute (60s) nest builder across LeetCode pages
 *   - `mode: 'preview'`  — Compact isolated showroom preview inside popup (no storage writes)
 */
(function (root, factory) {
  let mods = {};
  if (typeof module !== 'undefined' && module.exports) {
    mods = {
      scannerMod: require('./environmentScanner.js'),
      anchorMod: require('./anchorManager.js'),
      webMod: require('./webBuilder.js'),
      silkMod: require('./silkRenderer.js'),
      aiMod: require('./spiderAI.js'),
      moveMod: require('./spiderMovement.js'),
      animMod: require('./spiderAnimation.js'),
      interactMod: require('./spiderInteraction.js'),
      storageMod: require('./spiderStorage.js'),
      nestMod: require('./spiderNestManager.js'),
    };
  } else {
    const GS = root.GemStreak || {};
    mods = {
      scannerMod: GS.spiderEnvironmentScanner,
      anchorMod: GS.spiderAnchorManager,
      webMod: GS.spiderWebBuilder,
      silkMod: GS.spiderSilkRenderer,
      aiMod: GS.spiderAI,
      moveMod: GS.spiderMovement,
      animMod: GS.spiderAnimation,
      interactMod: GS.spiderInteraction,
      storageMod: GS.spiderStorage,
      nestMod: GS.spiderNestManager,
    };
  }
  const api = factory(mods);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderController = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (mods) {
  'use strict';

  const HOST_ID = 'gemstreak-spider-host';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const SHADOW_CSS = `
    :host { all: initial; position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; pointer-events: none !important; z-index: 2147481990; overflow: visible; }
    .gs-spider-svg-layer { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; display: block; overflow: visible; pointer-events: none !important; }
    .gs-spider-svg-layer.is-preview { position: static; display: block; width: 100%; height: 100%; }
    .gs-silk-shadow { stroke: rgba(0, 0, 0, 0.58); stroke-linecap: round; }
    .gs-silk-strand { stroke: rgba(255, 255, 255, 0.94); stroke-linecap: round; }
    .gs-silk--frame, .gs-silk--anchor { stroke: rgba(255, 255, 255, 0.98); }
    .gs-silk--radial, .gs-silk--reinforce { stroke: rgba(255, 255, 255, 0.9); }
    .gs-silk--spiral, .gs-silk--hub { stroke: rgba(255, 255, 255, 0.8); }
    .gs-silk-node { fill: rgba(255, 255, 255, 0.95); }
    .gs-silk-dragline, .gs-silk-handoff { stroke: rgba(255, 255, 255, 0.98); stroke-width: 1.35; stroke-linecap: round; }
    .gs-silk-handoff { stroke-dasharray: 3 2; stroke: rgba(255, 255, 255, 0.86); }
    .gs-spider-femur { stroke: #1A1F2A; stroke-width: 2.55; }
    .gs-spider-tibia { stroke: #0D1118; stroke-width: 1.55; }
    .gs-spider-joint { fill: #334155; }
    .gs-spider-setae { stroke: rgba(203, 213, 225, 0.34); stroke-width: 0.45; stroke-linecap: round; }
    .gs-spider-abdomen { fill: #1A1F2B; stroke: rgba(203, 213, 225, 0.38); stroke-width: 0.8; }
    .gs-spider-mark { fill: rgba(203, 213, 225, 0.24); }
    .gs-spider-spinneret { fill: #334155; }
    .gs-spider-ceph { fill: #141923; stroke: rgba(203, 213, 225, 0.4); stroke-width: 0.75; }
    .gs-spider-groove { stroke: rgba(0, 0, 0, 0.65); stroke-width: 0.6; }
    .gs-spider-palp { stroke: #334155; stroke-width: 1.25; }
    .gs-spider-fang { fill: #0B0F17; stroke: rgba(226, 232, 240, 0.5); stroke-width: 0.5; }
    .gs-spider-eye { fill: #020617; }
    .gs-spider-eye-glint { fill: #E2E8F0; }
    .gs-spider-hit { position: fixed; width: 38px; height: 38px; margin: -19px 0 0 -19px; padding: 0; border: none; border-radius: 50%; background: transparent; cursor: pointer; pointer-events: auto; z-index: 2147481995; outline-offset: 2px; }
    .gs-spider-hit:focus-visible { outline: 1px solid rgba(203, 213, 225, 0.72); }
  `;

  /**
   * Create a pure headless spider session (unit-testable in Node.js with zero DOM).
   */
  function createSession(options = {}) {
    const rng = options.rng || Math.random;
    const isPreview = options.mode === 'preview';
    const buildDurationMs = isPreview
      ? Number(options.durationMs || 28000)
      : Number(options.durationMs || mods.webMod.FULL_BUILD_DURATION_MS);
    const scanner = options.scanner || mods.scannerMod.createScanner({
      width: options.width || 1280,
      height: options.height || 720,
    });
    const detector = mods.interactMod.createDetector({
      threatRadiusPx: isPreview ? 44 : 84,
      sensitivity: options.sensitivity || 1.0,
      reactionDelayMs: isPreview ? 80 : 180,
      cooldownMs: isPreview ? 1200 : 2400,
    });

    let aiState = mods.aiMod.STATES.EXPLORING;
    let nest = null;
    let fadingNest = null;
    let threatPointer = null;
    let alertTimerSec = 0;
    let idleRollTimerSec = 2.4;
    let elapsedSec = 0;
    let escapesCount = 0;
    let isRebuilding = false;
    let battleHeld = false;
    let abandonMode = options.abandonMode || 'fade'; // 'fade' keeps old nest during travel then gently dismantles
    const preferredCorner = options.preferredCorner || 'tr';

    const env = scanner.scan(true);
    const startCluster = isPreview
      ? mods.anchorMod.selectNestCluster(env, { compact: true, rng })
      : mods.anchorMod.selectNestCluster(env, {
          compact: false,
          rng: () => (preferredCorner === 'tr' ? 0.01 : preferredCorner === 'br' ? 0.3 : preferredCorner === 'tl' ? 0.6 : 0.9),
        });
    nest = mods.webMod.createNestBlueprint(startCluster, { durationMs: buildDurationMs, rng });

    const mover = mods.moveMod.createMover({
      x: isPreview ? startCluster.cx - startCluster.radius * 0.4 : startCluster.anchors[0].x,
      y: isPreview ? 10 : startCluster.anchors[0].y,
      angle: 0,
    });

    function hydrate(saved) {
      if (!saved || !saved.nestId || !Array.isArray(saved.threads) || !saved.cluster) return false;
      // Reject older longer-duration cached nests (e.g. legacy 10-minute blueprints)
      // so the fresh 1-minute timeline & scaled thread windows take effect cleanly.
      if (Number(saved.durationMs || 0) > buildDurationMs) return false;
      const freshEnv = scanner.scan(true);
      const revalidated = mods.anchorMod.revalidateCluster(saved.cluster, freshEnv);
      if (!revalidated) return false;

      nest = {
        nestId: saved.nestId,
        createdAt: saved.createdAt || Date.now(),
        durationMs: saved.durationMs || buildDurationMs,
        elapsedMs: Math.min(saved.durationMs || buildDurationMs, Number(saved.elapsedMs || 0)),
        phase: saved.phase || 'EXPLORE',
        progressPct: saved.progressPct || 0,
        complete: Boolean(saved.complete),
        abandoned: false,
        alpha: 1,
        cluster: revalidated,
        threads: saved.threads.map((t) => ({ ...t, vibration: 0 })),
      };
      mods.webMod.rescaleNest(nest, revalidated);
      if (saved.spider && Number.isFinite(saved.spider.x) && Number.isFinite(saved.spider.y)) {
        mover.setPosition(saved.spider.x, saved.spider.y, saved.spider.angle || 0);
        mover.clampToViewport(freshEnv.vw, freshEnv.vh);
      } else {
        mover.setPosition(revalidated.cx, revalidated.cy, 0);
      }
      aiState = saved.aiState && mods.aiMod.STATES[saved.aiState]
        ? saved.aiState
        : mods.aiMod.STATES.EXPLORING;
      return true;
    }

    function beginEscape(pointer) {
      threatPointer = pointer || null;
      aiState = mods.aiMod.STATES.THREATENED;
      alertTimerSec = 0.28;
      mover.cancelRoute();
    }

    function startEscapeRoute(avoidPos = null, avoidCorner = null) {
      const freshEnv = scanner.scan(false);
      const nextCluster = mods.anchorMod.selectNestCluster(freshEnv, {
        compact: isPreview,
        rng,
        avoidPos: avoidPos || threatPointer || { x: mover.state.x, y: mover.state.y },
        avoidSectorId: avoidCorner || (nest && nest.cluster ? nest.cluster.sectorId : null),
      });

      if (nest) {
        if (abandonMode === 'fade' && mods.nestMod) {
          fadingNest = mods.nestMod.beginRelocation(nest, 'fade_after_travel');
        } else if (abandonMode === 'fade') {
          nest.abandoned = true;
          fadingNest = nest;
        }
      }
      nest = mods.webMod.createNestBlueprint(nextCluster, { durationMs: buildDurationMs, rng });
      isRebuilding = true;
      const dest = nextCluster.anchors[0] || { x: nextCluster.cx, y: nextCluster.cy };
      mover.startRoute(dest, null, 1.0, rng);
      aiState = mods.aiMod.STATES.ESCAPING;
      escapesCount += 1;
      return {
        sectorId: nextCluster.sectorId,
        x: Math.round(nextCluster.cx),
        y: Math.round(nextCluster.cy),
        nestId: nest.nestId,
      };
    }

    function getDiscoveryInfo() {
      if (mods.nestMod) {
        return mods.nestMod.buildDiscoveryInfo(nest, mover.state, aiState, abandonMode === 'fade' ? 'fade_after_travel' : 'keep_intact');
      }
      return {
        spiderPosition: { x: Math.round(mover.state.x), y: Math.round(mover.state.y) },
        nestId: nest && nest.nestId,
        nestPosition: { x: Math.round((nest && nest.cluster && nest.cluster.cx) || 0), y: Math.round((nest && nest.cluster && nest.cluster.cy) || 0) },
        spiderState: aiState,
      };
    }

    function holdForBattle(pointer) {
      battleHeld = true;
      threatPointer = pointer || threatPointer;
      mover.cancelRoute();
      aiState = mods.aiMod.STATES.THREATENED;
    }

    function retreatFromBattle() {
      battleHeld = false;
      startEscapeRoute();
    }

    function releaseFromBattle() {
      battleHeld = false;
      if (aiState === mods.aiMod.STATES.THREATENED) {
        aiState = mods.aiMod.STATES.SETTLING;
      }
    }

    function triggerThreat(pointer, nowMs = Date.now()) {
      const res = detector.triggerDirect(pointer, nowMs);
      if (!res.threatened) return false;
      beginEscape(res.pointer);
      return true;
    }

    function notifyPointer(pointer, nowMs = Date.now()) {
      const res = detector.evaluateProximity(pointer, { x: mover.state.x, y: mover.state.y }, nowMs);
      if (res.threatened) {
        beginEscape(res.pointer);
        return true;
      }
      return false;
    }

    function handleViewportChange() {
      const freshEnv = scanner.scan(true);
      if (nest && nest.cluster) {
        const revalidated = mods.anchorMod.revalidateCluster(nest.cluster, freshEnv);
        if (revalidated) mods.webMod.rescaleNest(nest, revalidated);
      }
      mover.clampToViewport(freshEnv.vw, freshEnv.vh);
    }

    function step(dtMs) {
      const safeDtMs = Math.min(2000, Math.max(0, Number(dtMs || 16)));
      const dtSec = Math.min(0.08, safeDtMs / 1000);
      elapsedSec += dtSec;

      // Fade abandoned nest gracefully AFTER spider leaves (visual continuity!).
      if (fadingNest && aiState !== mods.aiMod.STATES.ESCAPING) {
        if (mods.nestMod) {
          fadingNest = mods.nestMod.stepRelocationFade(fadingNest, dtSec, abandonMode === 'fade' ? 'fade_after_travel' : 'keep_intact');
        } else {
          fadingNest.alpha = Math.max(0, (fadingNest.alpha || 1) - dtSec * 0.28);
          if (fadingNest.alpha <= 0) fadingNest = null;
        }
      }

      // Held in defensive battle standoff (only while user-authorized battle is running).
      if (battleHeld) {
        if (threatPointer) mover.facePoint(threatPointer.x, threatPointer.y, dtSec);
        return;
      }

      // Alert reaction: briefly turn toward cursor/touch before fleeing.
      if (aiState === mods.aiMod.STATES.THREATENED) {
        if (threatPointer) {
          mover.facePoint(threatPointer.x, threatPointer.y, dtSec);
        }
        alertTimerSec -= dtSec;
        if (alertTimerSec <= 0) {
          startEscapeRoute();
        }
        return;
      }

      // Natural silk-line escape travel (zero teleportation!).
      if (aiState === mods.aiMod.STATES.ESCAPING) {
        const arrived = mover.stepRoute(dtSec);
        if (arrived) {
          aiState = isRebuilding ? mods.aiMod.STATES.REBUILDING : mods.aiMod.STATES.SETTLING;
        }
        return;
      }

      // Advance 1-minute nest blueprint using REAL elapsed milliseconds.
      const build = mods.webMod.advanceNest(nest, safeDtMs);
      const target = build.spiderTarget || { x: nest.cluster.cx, y: nest.cluster.cy };
      const dyToTarget = target.y - mover.state.y;
      const distToTarget = Math.hypot(target.x - mover.state.x, dyToTarget);

      idleRollTimerSec -= dtSec;
      const idleExpired = idleRollTimerSec <= 0;
      if (idleExpired) idleRollTimerSec = 2.2 + rng() * 3.2;

      const nextState = mods.aiMod.decideNextState(
        {
          currentState: aiState,
          threatened: false,
          arrivedAtEscape: true,
          arrivedAtTarget: distToTarget <= 12,
          nest,
          distToTarget,
          dyToTarget,
          idleRollExpired: idleExpired,
          hasDamagedThreads: nest.threads.some((t) => t.damaged),
          isRebuilding,
        },
        rng
      );
      aiState = nextState;

      // Execute locomotion appropriate to current AI state.
      if (
        aiState === mods.aiMod.STATES.CRAWLING ||
        aiState === mods.aiMod.STATES.CLIMBING ||
        aiState === mods.aiMod.STATES.DESCENDING
      ) {
        if (!mover.state.activeRoute) {
          const mode =
            aiState === mods.aiMod.STATES.CLIMBING ? 'climb' :
            aiState === mods.aiMod.STATES.DESCENDING ? 'rappel' :
            distToTarget > 180 ? 'silk_bridge' : 'slow_walk';
          mover.startRoute(target, mode, 1.0, rng);
        }
        mover.stepRoute(dtSec);
      } else if (
        aiState === mods.aiMod.STATES.ATTACHING_SILK ||
        aiState === mods.aiMod.STATES.BUILDING_NEST ||
        aiState === mods.aiMod.STATES.INSPECTING_NEST ||
        aiState === mods.aiMod.STATES.REBUILDING ||
        aiState === mods.aiMod.STATES.REPAIRING_NEST
      ) {
        mover.cancelRoute();
        mover.moveTowardPoint(target.x, target.y, isPreview ? 72 : 110, dtSec);
        if (build.activeThread) {
          mover.state.dragline = {
            x1: build.activeThread.x1,
            y1: build.activeThread.y1,
            x2: mover.state.x,
            y2: mover.state.y,
          };
        }
      } else if (
        aiState === mods.aiMod.STATES.EXPLORING ||
        aiState === mods.aiMod.STATES.SEARCHING ||
        aiState === mods.aiMod.STATES.TESTING_SURFACE ||
        aiState === mods.aiMod.STATES.SELECTING_ANCHORS
      ) {
        const anchors = nest.cluster.anchors || [];
        const idx = Math.floor(elapsedSec * 0.4) % Math.max(1, anchors.length);
        const pt = anchors[idx] || target;
        mover.moveTowardPoint(pt.x, pt.y, isPreview ? 44 : 68, dtSec);
      } else {
        // IDLE / RESTING / SETTLING near the hub with subtle breathing/turning
        mover.cancelRoute();
        mover.state.speed = 0;
        mover.state.angle += Math.sin(elapsedSec * 0.7) * dtSec * 0.25;
      }
    }

    function getSnapshot() {
      return mods.storageMod.serializeNestState(nest, mover.state, aiState);
    }

    function getState() {
      return {
        aiState,
        phase: nest ? nest.phase : 'EXPLORE',
        elapsedMs: nest ? Math.round(nest.elapsedMs) : 0,
        durationMs: nest ? nest.durationMs : buildDurationMs,
        progressPct: nest ? nest.progressPct : 0,
        complete: Boolean(nest && nest.complete),
        sectorId: nest && nest.cluster ? nest.cluster.sectorId : null,
        spiderX: mover.state.x,
        spiderY: mover.state.y,
        travelMode: mover.state.mode,
        escapesCount,
        threadsBuilt: nest ? nest.threads.filter((t) => t.built).length : 0,
        totalThreads: nest ? nest.threads.length : 0,
      };
    }

    function getRenderData() {
      return {
        nest,
        fadingNest,
        moverState: mover.state,
        aiState,
        elapsedSec,
      };
    }

    function seedStarterProgress(targetMs = 26000) {
      if (!nest) return;
      const desired = Math.min(nest.durationMs, Math.max(0, Number(targetMs || 0)));
      if (nest.elapsedMs < desired) {
        mods.webMod.advanceNest(nest, desired - nest.elapsedMs);
        aiState = mods.aiMod.STATES.BUILDING_NEST;
        mover.setPosition(nest.cluster.cx, nest.cluster.cy, 0);
      }
    }

    return {
      hydrate,
      seedStarterProgress,
      step,
      triggerThreat,
      holdForBattle,
      retreatFromBattle: startEscapeRoute,
      releaseFromBattle,
      getDiscoveryInfo,
      notifyPointer,
      handleViewportChange,
      getSnapshot,
      getState,
      getRenderData,
    };
  }

  /**
   * Mount the complete Shadow DOM isolated Spider AI & Dynamic Nest Builder.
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

    // Single-instance guard on viewport mode.
    if (isViewport) {
      document.querySelectorAll(`#${HOST_ID}`).forEach((el) => el.remove());
    } else {
      containerEl.innerHTML = '';
    }

    const host = document.createElement('div');
    if (isViewport) {
      host.id = HOST_ID;
      host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147481990;overflow:visible;';
    } else {
      host.style.cssText = `width:${width}px;height:${height}px;pointer-events:none;display:block;position:relative;`;
    }

    // Isolate spider CSS & SVG completely via Shadow DOM when supported.
    const rootNode = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host;

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_CSS;
    rootNode.appendChild(styleEl);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', `gs-spider-svg-layer${isViewport ? '' : ' is-preview'}`);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    if (isViewport) {
      svg.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;display:block;pointer-events:none;overflow:visible;';
    }
    svg.setAttribute('aria-hidden', 'true');
    rootNode.appendChild(svg);

    const webGroup = document.createElementNS(SVG_NS, 'g');
    const fadeGroup = document.createElementNS(SVG_NS, 'g');
    const spiderGroup = document.createElementNS(SVG_NS, 'g');
    svg.appendChild(fadeGroup);
    svg.appendChild(webGroup);
    svg.appendChild(spiderGroup);

    const silkRenderer = mods.silkMod.createRenderer(webGroup);
    const fadeRenderer = mods.silkMod.createRenderer(fadeGroup);
    const spiderAnimator = mods.animMod.createAnimator(spiderGroup);

    const scanner = mods.scannerMod.createScanner({ width, height });
    const session = createSession({
      mode,
      width,
      height,
      scanner,
      durationMs: initialOptions.durationMs,
      sensitivity: initialOptions.sensitivity,
      preferredCorner: initialOptions.preferredCorner || 'tr',
      abandonMode: initialOptions.abandonMode || 'fade',
    });

    // Tiny transparent interactive hit button tracking ONLY the spider body (nameless!).
    let hitBtn = null;
    if (isViewport) {
      hitBtn = document.createElement('button');
      hitBtn.type = 'button';
      hitBtn.className = 'gs-spider-hit';
      hitBtn.setAttribute('aria-label', 'Interact with companion');
      rootNode.appendChild(hitBtn);
    }

    let alive = true;
    let rafId = null;
    let lastTs = 0;
    let lastWallMs = Date.now();
    let persistTimer = null;
    let scrollTimer = null;

    const opts = {
      paused: Boolean(initialOptions.paused),
      reducedEffects: Boolean(initialOptions.reducedEffects),
      interactive: initialOptions.interactive !== false,
      soundManager: initialOptions.soundManager || null,
      reducedMotion:
        typeof initialOptions.reducedMotion === 'boolean'
          ? initialOptions.reducedMotion
          : typeof window !== 'undefined' &&
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    };

    function scheduleSave() {
      if (!isViewport || persistTimer) return;
      persistTimer = setTimeout(() => {
        persistTimer = null;
        if (alive && mods.storageMod) {
          mods.storageMod.save(session.getSnapshot());
        }
      }, 4500);
    }

    function flushSave() {
      if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      if (isViewport && mods.storageMod) {
        mods.storageMod.save(session.getSnapshot());
      }
    }

    function handleInteract(e) {
      if (!alive || !opts.interactive) return;
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      const pt = e && typeof e.clientX === 'number' ? { x: e.clientX, y: e.clientY } : null;

      // Clicking the SPIDER NEVER starts a battle! Spider reacts strictly independently.
      if (session.triggerThreat(pt)) {
        if (opts.soundManager && typeof opts.soundManager.unlock === 'function') opts.soundManager.unlock();
        if (opts.soundManager && typeof opts.soundManager.play === 'function') {
          opts.soundManager.play('call', (creature && creature.soundProfile) || 'weaver');
        }
        flushSave();
      }
    }

    const battleHandle = Object.freeze({
      getPosition: () => {
        const s = session.getState();
        return { x: s.spiderX, y: s.spiderY };
      },
      getDiscoveryInfo: () => session.getDiscoveryInfo(),
      onCreatureApproaching: (ptr) => session.holdForBattle(ptr),
      relocateAwayFrom: (ptr, avoidCorner) => {
        session.releaseFromBattle();
        return session.retreatFromBattle(ptr, avoidCorner);
      },
      onBattleChallenge: (ptr) => session.holdForBattle(ptr),
      onBattleRetreat: (ptr, avoidCorner) => session.retreatFromBattle(ptr, avoidCorner),
      onBattleEnd: () => session.releaseFromBattle(),
    });

    function handleKey(e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleInteract(e);
      }
    }

    function handlePointerMove(e) {
      if (!alive || !opts.interactive || !isViewport || opts.paused) return;
      if (session.notifyPointer({ x: e.clientX, y: e.clientY })) {
        scheduleSave();
      }
    }

    function handleTouchStart(e) {
      if (!alive || !opts.interactive || !isViewport || opts.paused) return;
      const touch = e && e.touches && e.touches[0];
      if (!touch) return;
      if (session.notifyPointer({ x: touch.clientX, y: touch.clientY })) {
        scheduleSave();
      }
    }

    function handleViewportUpdate() {
      if (!alive || !isViewport || scrollTimer) return;
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        if (!alive) return;
        const nw = window.innerWidth || width;
        const nh = window.innerHeight || height;
        svg.setAttribute('viewBox', `0 0 ${nw} ${nh}`);
        svg.setAttribute('width', String(nw));
        svg.setAttribute('height', String(nh));
        scanner.invalidate();
        session.handleViewportChange();
      }, 220);
    }

    containerEl.appendChild(host);

    if (hitBtn) {
      hitBtn.addEventListener('click', handleInteract);
      hitBtn.addEventListener('keydown', handleKey);
    }
    if (isViewport && typeof window !== 'undefined') {
      window.addEventListener('mousemove', handlePointerMove, { passive: true });
      window.addEventListener('touchstart', handleTouchStart, { passive: true });
      window.addEventListener('scroll', handleViewportUpdate, { passive: true });
      window.addEventListener('resize', handleViewportUpdate, { passive: true });
    }

    // Immediately show the crisp white starter web scaffold (outer frame + main anchors +
    // first radial spokes) on reload while the spider progressively weaves the remaining
    // radials, 6 spiral rings, reinforcements & hub over the rest of the 1-minute timeline.
    const STARTER_MS = 26000;
    if (isViewport && initialOptions.seedVisibleStarter !== false) {
      session.seedStarterProgress(STARTER_MS);
    }

    // Hydrate persisted 1-minute nest across page refreshes & SPA navigation!
    if (isViewport && mods.storageMod && typeof mods.storageMod.load === 'function') {
      mods.storageMod.load().then((saved) => {
        if (!alive) return;
        if (saved && session.hydrate(saved)) {
          // Upgrade any previously cached empty (0-6s) nest so the white web is always visible!
          if ((saved.elapsedMs || 0) < STARTER_MS) {
            session.seedStarterProgress(STARTER_MS);
          }
        }
      });
    }

    function render(dtMs) {
      session.step(dtMs);
      const { nest, fadingNest, moverState, aiState, elapsedSec } = session.getRenderData();
      fadeRenderer.render(fadingNest, null, elapsedSec, { reducedEffects: opts.reducedEffects });
      silkRenderer.render(nest, moverState.dragline, elapsedSec, {
        reducedEffects: opts.reducedEffects,
        handoffLine: moverState.handoffLine,
      });
      if (spiderAnimator) {
        spiderAnimator.update(moverState, aiState, elapsedSec, isViewport ? 0.86 : 0.68);
      }
      if (hitBtn) {
        hitBtn.style.left = `${Math.round(moverState.x)}px`;
        hitBtn.style.top = `${Math.round(moverState.y)}px`;
      }
      scheduleSave();
    }

    function loop(ts) {
      if (!alive) return;
      const nowWall = Date.now();
      const elapsedWallMs = Math.max(8, nowWall - lastWallMs);
      lastWallMs = nowWall;
      if (!lastTs) lastTs = ts;
      lastTs = ts;

      if (!opts.paused) {
        // Real elapsed wall time keeps the 1-minute timer accurate even after background throttling!
        render(elapsedWallMs);
      }
      if (!opts.reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    }

    render(16);
    if (!opts.reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    return {
      host,
      canvas: svg, // compatibility alias
      triggerInteraction: handleInteract,
      getBattleHandle: () => battleHandle,
      getState: () => session.getState(),
      update(patch = {}) {
        if (patch.paused !== undefined) opts.paused = Boolean(patch.paused);
        if (patch.reducedEffects !== undefined) opts.reducedEffects = Boolean(patch.reducedEffects);
        if (patch.interactive !== undefined) opts.interactive = Boolean(patch.interactive);
        if (patch.soundManager !== undefined) opts.soundManager = patch.soundManager;
        if (patch.state === 'SPECIAL_ACTION') session.triggerThreat(null);
        if (opts.reducedMotion) render(16);
      },
      destroy() {
        if (!alive) return;
        alive = false;
        flushSave();
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (scrollTimer) {
          clearTimeout(scrollTimer);
          scrollTimer = null;
        }
        if (hitBtn) {
          hitBtn.removeEventListener('click', handleInteract);
          hitBtn.removeEventListener('keydown', handleKey);
          hitBtn = null;
        }
        if (isViewport && typeof window !== 'undefined') {
          window.removeEventListener('mousemove', handlePointerMove);
          window.removeEventListener('touchstart', handleTouchStart);
          window.removeEventListener('scroll', handleViewportUpdate);
          window.removeEventListener('resize', handleViewportUpdate);
        }
        silkRenderer.destroy();
        fadeRenderer.destroy();
        if (spiderAnimator) spiderAnimator.destroy();
        if (host.parentNode) host.parentNode.removeChild(host);
      },
    };
  }

  return Object.freeze({
    HOST_ID,
    createSession,
    mount,
  });
});
