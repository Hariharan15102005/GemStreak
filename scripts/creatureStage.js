/**
 * GemStreak v2.0.1 — Profile Creature Sanctuary Stage, Sound Sync & Evolution Cinematic.
 *
 * Enforces:
 * - Only one creature overlay exists at a time.
 * - Safe viewport-margin roaming via virtual waypoints (never covers central heatmap/lists).
 * - Proper resize clamping, hidden-tab pausing, and listener/audio teardown on navigation.
 * - Procedural Web Audio sound synchronized with creature actions (default muted, user-gesture unlock).
 * - Multi-phase evolution cinematic (previous pulse -> energy build -> reveal -> next goal).
 */
(function (root, factory) {
  const GS = root.GemStreak || {};
  const api = factory(
    GS.creatures,
    GS.creatureArt,
    GS.creature3d,
    GS.spiderEngine,
    GS.battleController,
    GS.ecosystemController,
    GS.battleAnimation,
    GS.creatureBehaviour,
    GS.soundManager,
    GS.storageManager
  );
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creatureStage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  creaturesMod,
  creatureArt,
  creature3d,
  spiderEngine,
  battleControllerMod,
  ecosystemControllerMod,
  battleAnimationMod,
  creatureBehaviour,
  soundMod,
  storageManager
) {
  'use strict';

  const STAGE_ID = 'gemstreak-creature-stage';
  const EVO_OVERLAY_ID = 'gemstreak-evolution-overlay';
  const STATE_FRESH_MS = 2 * 60 * 60 * 1000;

  let mountedEl = null;
  let controller = null;
  let renderer3d = null;
  let activeSpider = null;
  let battleCtrl = null;
  let ecoCtrl = null;
  let ecoAnimator = null;
  let activeCreature = null;
  let lastSettings = {};
  let mountedTier = 1;
  let sound = null;
  let mountedCreatureId = null;
  let currentLayout = 'general';
  let nearPointerTimer = null;
  let pointerListenerBound = false;
  let resizeListenerBound = false;
  let activeEvoTimer = null;
  let persistTimer = null;
  let isMounting = false;

  /**
   * Detect the active LeetCode page layout so roaming stays clear of core UI
   * (problem statements, code editor, test cases, contest controls, nav bars).
   */
  function detectPageLayout(pathname = typeof location !== 'undefined' ? location.pathname : '/') {
    const p = String(pathname || '/').toLowerCase();
    if (/^\/problems\/[^/]+/.test(p)) return 'problem';
    if (/^\/contest(\/|$)/.test(p)) return 'contest';
    if (/^\/submissions(\/|$)/.test(p)) return 'submissions';
    if (/^\/discuss(\/|$)/.test(p)) return 'discuss';
    if (/^\/u\/[^/]+/.test(p)) return 'profile';
    if (p === '/' || p === '') return 'home';
    return 'general';
  }

  function getLayoutAllowedZones(layout, creature) {
    const base =
      creature && creature.behaviour && Array.isArray(creature.behaviour.roamZones)
        ? creature.behaviour.roamZones
        : ['br'];
    if (layout === 'problem') {
      // Problem page: keep strictly to far right safe edge so editor & testcases stay unobstructed.
      return ['br', 'tr'];
    }
    if (layout === 'contest' || layout === 'submissions') {
      return ['br', 'bl'];
    }
    return base;
  }

  function applyLayoutClass(stageEl, layout) {
    if (!stageEl) return;
    const layouts = ['problem', 'contest', 'submissions', 'discuss', 'profile', 'home', 'general'];
    for (const l of layouts) stageEl.classList.remove(`gs-layout-${l}`);
    stageEl.classList.add(`gs-layout-${layout}`);
    stageEl.setAttribute('data-gs-layout', layout);
  }

  function schedulePersist() {
    if (!storageManager || !controller || typeof storageManager.saveCompanionState !== 'function') return;
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      if (controller && typeof controller.getSnapshot === 'function') {
        storageManager.saveCompanionState(controller.getSnapshot()).catch(() => {});
      }
    }, 350);
  }

  function flushPersist() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (storageManager && controller && typeof controller.getSnapshot === 'function') {
      storageManager.saveCompanionState(controller.getSnapshot()).catch(() => {});
    }
  }

  function ensureSound(settings = {}) {
    if (!soundMod || typeof soundMod.createSoundManager !== 'function') return null;
    if (!sound) {
      sound = soundMod.createSoundManager(settings);
    } else {
      sound.updateSettings(settings);
    }
    return sound;
  }

  function buildParticlesHtml(creature, particleIntensity = 'normal', reducedEffects = false) {
    if (reducedEffects) return '';
    const baseCount = Math.round((creature.behaviour.particleIntensity || 0.5) * 8);
    const scale = particleIntensity === 'low' ? 0.45 : particleIntensity === 'high' ? 1.3 : 1.0;
    const count = Math.max(0, Math.min(12, Math.round(baseCount * scale)));
    if (count === 0) return '';

    const nodes = [];
    for (let i = 0; i < count; i++) {
      const left = 12 + ((i * 23) % 76);
      const top = 18 + ((i * 31) % 66);
      const size = 2.5 + ((i * 1.3) % 4);
      const dur = 2.4 + ((i * 0.7) % 2.8);
      const delay = ((i * 0.53) % 3.2).toFixed(2);
      const dx = (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 7);
      nodes.push(
        `<span class="gs-particle" style="left:${left}%;top:${top}%;width:${size}px;height:${size}px;--p-dur:${dur}s;--p-delay:${delay}s;--p-dx:${dx}px;"></span>`
      );
    }
    return `<div class="gs-particles gs-particles--${creature.particleType}" aria-hidden="true">${nodes.join('')}</div>`;
  }

  function handlePointerProximity(event) {
    if (!mountedEl || !controller) return;
    if (nearPointerTimer) return;
    nearPointerTimer = setTimeout(() => {
      nearPointerTimer = null;
    }, 800);

    const rect = mountedEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dist = Math.hypot(event.clientX - cx, event.clientY - cy);
    // Brief observation when cursor passes near (never chases cursor!).
    if (dist > 74 && dist < 195) {
      controller.triggerInteraction();
    }
  }

  function handleResize() {
    if (controller && typeof controller.clampToViewport === 'function') {
      controller.clampToViewport();
    }
  }

  function unmountCreatureOnly() {
    isMounting = false;
    flushPersist();
    if (renderer3d) {
      renderer3d.destroy();
      renderer3d = null;
    }
    if (controller) {
      controller.destroy();
      controller = null;
    }
    if (mountedEl && mountedEl.parentElement) {
      mountedEl.remove();
    }
    if (typeof document !== 'undefined') {
      document.querySelectorAll(`#${STAGE_ID}`).forEach((el) => el.remove());
    }
    mountedEl = null;
    mountedCreatureId = null;
    activeCreature = null;

    if (pointerListenerBound) {
      window.removeEventListener('mousemove', handlePointerProximity);
      pointerListenerBound = false;
    }
    if (resizeListenerBound) {
      window.removeEventListener('resize', handleResize);
      resizeListenerBound = false;
    }
    if (nearPointerTimer) {
      clearTimeout(nearPointerTimer);
      nearPointerTimer = null;
    }
  }

  function unmount() {
    if (ecoCtrl) {
      ecoCtrl.destroy();
      ecoCtrl = null;
    }
    if (ecoAnimator) {
      ecoAnimator.destroy();
      ecoAnimator = null;
    }
    if (battleCtrl) {
      battleCtrl.destroy();
      battleCtrl = null;
    }
    if (activeSpider) {
      activeSpider.destroy();
      activeSpider = null;
    }
    unmountCreatureOnly();
    if (sound) {
      sound.stopAmbient();
    }
  }

  function ensureEcosystemController() {
    if (!ecosystemControllerMod || typeof ecosystemControllerMod.createEcosystemController !== 'function') {
      return null;
    }
    if (!ecoCtrl) {
      if (!ecoAnimator && battleAnimationMod && typeof document !== 'undefined' && document.body) {
        ecoAnimator = battleAnimationMod.createAnimator(document.body);
      }
      ecoCtrl = ecosystemControllerMod.createEcosystemController({
        preferredSpiderCorner: 'tr',
        preferredCreatureCorner: 'br',
        animator: ecoAnimator,
      });
    }
    return ecoCtrl;
  }

  function createDiscoveryCreatureHandle() {
    let savedLeft = '';
    let savedTop = '';
    let savedRight = '';
    let savedBottom = '';
    let savedMoveDur = '';
    return Object.freeze({
      getPosition: () => {
        if (!mountedEl || typeof mountedEl.getBoundingClientRect !== 'function') {
          return { x: 1000, y: 560 };
        }
        const r = mountedEl.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      },
      requestDiscoveryControl: () => {
        if (!controller) return { allowed: false, reason: 'no_controller' };
        const st = controller.getState();
        if (st === 'EVOLVING') return { allowed: false, reason: 'evolving' };
        if (mountedEl) {
          savedLeft = mountedEl.style.left;
          savedTop = mountedEl.style.top;
          savedRight = mountedEl.style.right;
          savedBottom = mountedEl.style.bottom;
          savedMoveDur = mountedEl.style.getPropertyValue('--gs-move-dur');
        }
        return { allowed: true, savedState: st };
      },
      setPosition: (x, y, facing, phase) => {
        if (!mountedEl) return;
        // Disable CSS transition while discovery engine drives smooth frame-by-frame motion.
        mountedEl.style.setProperty('--gs-move-dur', '0ms');
        mountedEl.style.right = 'auto';
        mountedEl.style.bottom = 'auto';
        mountedEl.style.left = `${Math.round(x - 64)}px`;
        mountedEl.style.top = `${Math.round(y - 64)}px`;
        const actor = mountedEl.querySelector('.gs-creature-actor');
        if (actor && facing) actor.style.setProperty('--gs-facing', String(facing));
        if (renderer3d) {
          const animState =
            phase === 'SEARCHING' || phase === 'RETURNING'
              ? activeCreature && activeCreature.locomotion === 'flyer'
                ? 'FLYING'
                : 'WALKING'
              : phase === 'CONFRONTING'
                ? 'SPECIAL_ACTION'
                : phase === 'DISCOVERING_NEST'
                  ? 'OBSERVING'
                  : 'IDLE';
          renderer3d.update({ state: animState, tier: mountedTier });
        }
      },
      triggerConfrontation: () => {
        if (controller && typeof controller.triggerSpecialAction === 'function') {
          controller.triggerSpecialAction();
        }
      },
      restoreAfterDiscovery: (savedState) => {
        if (mountedEl) {
          if (savedMoveDur) mountedEl.style.setProperty('--gs-move-dur', savedMoveDur);
          else mountedEl.style.removeProperty('--gs-move-dur');
          mountedEl.style.left = savedLeft;
          mountedEl.style.top = savedTop;
          mountedEl.style.right = savedRight;
          mountedEl.style.bottom = savedBottom;
        }
        if (renderer3d && savedState) {
          renderer3d.update({ state: savedState, tier: mountedTier, isRare: false });
        }
      },
    });
  }

  function ensureSpiderEcosystem(settings, snd) {
    if (!spiderEngine || typeof spiderEngine.mount !== 'function' || typeof document === 'undefined' || !document.body) {
      return;
    }
    const reducedEffects = Boolean(settings.reducedEffects);
    const interactive = settings.creatureInteractive !== false;
    if (activeSpider) {
      activeSpider.update({ reducedEffects, interactive, soundManager: snd });
      return;
    }
    const ec = ensureEcosystemController();
    const corners = ec ? ec.getAssignedCorners() : { spiderCorner: 'tr', creatureCorner: 'br' };
    activeSpider = spiderEngine.mount(document.body, null, {
      mode: 'viewport',
      preferredCorner: corners.spiderCorner,
      abandonMode: 'fade',
      reducedEffects,
      interactive,
      soundManager: snd,
    });
  }

  /**
   * Spawn a temporary, auto-cleaned burst wave + radial particle effect on click.
   */
  function spawnClickBurst(targetEl, creature, action, reducedEffects = false) {
    if (!targetEl || !creature || !action) return;
    targetEl.querySelectorAll('.gs-burst-layer').forEach((n) => n.remove());

    const layer = document.createElement('div');
    layer.className = 'gs-burst-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('--gs-energy', creature.energyAccent);

    const wave = document.createElement('span');
    wave.className = `gs-burst-wave gs-burst-wave--${action.waveType || 'energy'}`;
    layer.appendChild(wave);

    if (action.doubleWave) {
      const wave2 = document.createElement('span');
      wave2.className = `gs-burst-wave gs-burst-wave--${action.waveType || 'energy'} gs-burst-wave--secondary`;
      layer.appendChild(wave2);
    }

    if (!reducedEffects) {
      const count = Math.min(12, Math.max(4, Number(action.burstCount || 8)));
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count;
        const dist = 34 + (i % 3) * 14;
        const bp = document.createElement('span');
        bp.className = 'gs-burst-particle';
        bp.style.setProperty('--bp-x', `${Math.round(Math.cos(angle) * dist)}px`);
        bp.style.setProperty('--bp-y', `${Math.round(Math.sin(angle) * dist)}px`);
        bp.style.setProperty('--bp-delay', `${(i % 4) * 45}ms`);
        layer.appendChild(bp);
      }
    }

    targetEl.appendChild(layer);
    setTimeout(() => {
      if (layer.parentElement) layer.remove();
    }, Math.min(1600, Math.max(900, Number(action.durationMs || 1400))));
  }

  async function hydratePersistedState(creatureId) {
    if (!storageManager || typeof storageManager.getCompanionState !== 'function') return null;
    try {
      const snap = await storageManager.getCompanionState();
      if (!snap || snap.creatureId !== creatureId) return null;
      if (Date.now() - Number(snap.updatedAt || 0) > STATE_FRESH_MS) return null;
      return snap;
    } catch (_) {
      return null;
    }
  }

  function syncStage(evolution, settings = {}, pathname = typeof location !== 'undefined' ? location.pathname : '/') {
    if (!creaturesMod || !creatureArt || !creatureBehaviour) return;
    if (!settings.creatureVisible || !evolution || !evolution.active) {
      unmount();
      if (sound) sound.dispose();
      sound = null;
      return;
    }

    const creature = evolution.active;
    const tierNumber = evolution.activeTier ? evolution.activeTier.tier : 1;
    const layout = detectPageLayout(pathname);
    currentLayout = layout;
    const allowedZones = getLayoutAllowedZones(layout, creature);
    const intensity = settings.animationIntensity || 'normal';
    const particleIntensity = settings.particleIntensity || intensity;
    const reducedEffects = Boolean(settings.reducedEffects);
    const roaming = settings.creatureRoaming !== false && !reducedEffects;
    const interactive = settings.creatureInteractive !== false;

    const snd = ensureSound(settings);
    lastSettings = settings;
    activeCreature = creature;

    // Always mount the single independent living Shadow DOM Spider ecosystem so it
    // peacefully coexists with the equipped mythical creature (zero automatic battles!).
    ensureSpiderEcosystem(settings, snd);

    // If the equipped creature IS the spider species, avoid spawning a duplicate spider instance.
    if (creature.specialEngine === 'web_weaver') {
      unmountCreatureOnly();
      activeCreature = creature;
      mountedCreatureId = creature.id;
      return;
    }

    // Preserve the SAME living creature instance across SPA route transitions!
    if (mountedEl && mountedCreatureId === creature.id && controller) {
      mountedTier = tierNumber;
      applyLayoutClass(mountedEl, layout);
      controller.setAllowedZones(allowedZones);
      controller.updateOptions({ roaming, interactive, intensity, reducedEffects });
      if (renderer3d) {
        renderer3d.update({ tier: tierNumber, reducedEffects });
      }
      if (snd && settings.ambientSoundEnabled && settings.soundEnabled && !settings.soundMuted) {
        snd.startAmbient(creature.soundProfile || creature.id);
      }
      return;
    }

    const mountWithSnapshot = (saved) => {
      isMounting = false;
      if (!document.body) {
        document.addEventListener('DOMContentLoaded', () => mountWithSnapshot(saved), { once: true });
        return;
      }
      // Guard against race if another sync mounted the same creature during async read.
      if (mountedEl && mountedCreatureId === creature.id && controller) return;
      unmountCreatureOnly();
      activeCreature = creature;

      const stage = document.createElement('aside');
      stage.id = STAGE_ID;
      stage.className = 'gs-profile-stage';
      stage.setAttribute('aria-label', 'Interactive companion');
      applyLayoutClass(stage, layout);

      const actor = document.createElement('div');
      actor.className = 'gs-creature-actor';
      actor.setAttribute('role', 'button');
      actor.setAttribute('tabindex', '0');
      actor.setAttribute('aria-label', 'Interact with companion');

      const canvasHost = document.createElement('div');
      canvasHost.className = 'gs-creature-host3d';
      actor.innerHTML = `<div class="gs-stage-aura" aria-hidden="true"></div>`;
      actor.appendChild(canvasHost);

      // Prefer real-time 3D procedural skeletal renderer; gracefully fall back to SVG.
      const size = layout === 'problem' ? 96 : layout === 'contest' || layout === 'submissions' ? 108 : 124;
      mountedTier = tierNumber;
      if (creature3d && typeof creature3d.mount === 'function') {
        renderer3d = creature3d.mount(canvasHost, creature, {
          width: size,
          height: size,
          tier: tierNumber,
          particleIntensity,
          reducedEffects,
        });
      }
      if (!renderer3d) {
        canvasHost.innerHTML =
          buildParticlesHtml(creature, particleIntensity, reducedEffects) +
          creatureArt.renderCreatureSvg(creature.id, { size: 120, includeLabel: false });
      }

      stage.appendChild(actor);
      document.body.appendChild(stage);

      mountedEl = stage;
      mountedCreatureId = creature.id;

      controller = creatureBehaviour.createController(actor, creature, {
        stageEl: stage,
        useViewportRoaming: true,
        roaming,
        interactive,
        intensity,
        reducedEffects,
        allowedZones,
        initialZoneId: saved ? saved.zoneId : undefined,
        initialFacing: saved ? saved.facing : undefined,
        initialState: saved ? saved.state : undefined,
        initialLastSpecialAt: saved ? saved.lastSpecialAt : undefined,
        skipEntrance: Boolean(saved),
        soundManager: snd,
        onStateChange: (nextState, _c, action) => {
          if (renderer3d) {
            renderer3d.update({
              state: nextState,
              tier: mountedTier,
              isRare: Boolean(action && action.isRare),
            });
          }
          schedulePersist();
        },
        onClickBurst: ({ creature: c, action, reducedEffects: red }) => {
          if (renderer3d) {
            renderer3d.update({ state: 'SPECIAL_ACTION', tier: mountedTier, isRare: Boolean(action && action.isRare) });
          }
          spawnClickBurst(actor, c, action, red);
        },
      });

      let clickDelayTimer = null;
      const triggerSig = () => {
        if (snd) snd.unlock();
        if (clickDelayTimer) {
          clearTimeout(clickDelayTimer);
          clickDelayTimer = null;
          if (controller) controller.triggerInteractionEvent('double_click');
          return;
        }
        clickDelayTimer = setTimeout(() => {
          clickDelayTimer = null;
          // Explicit click on the equipped MYTHICAL CREATURE initiates spider discovery!
          const ec = ensureEcosystemController();
          if (ec && activeSpider && typeof activeSpider.getBattleHandle === 'function') {
            const cState = controller ? controller.getState() : null;
            const started = ec.handleCreatureClick({
              explicitCreatureClick: true,
              creature: activeCreature,
              creatureVisible: lastSettings.creatureVisible !== false,
              isPreviewMode: false,
              isEvolving: cState === 'EVOLVING',
              isProtectedInteraction: false,
              creatureHandle: createDiscoveryCreatureHandle(),
              spiderHandle: activeSpider.getBattleHandle(),
            });
            if (started && started.started) return;
          }
          if (controller) controller.triggerInteractionEvent('single_click');
        }, 220);
      };
      const triggerRare = (e) => {
        if (e) e.preventDefault();
        if (clickDelayTimer) {
          clearTimeout(clickDelayTimer);
          clickDelayTimer = null;
        }
        if (snd) snd.unlock();
        if (controller) controller.triggerInteractionEvent('double_click');
      };
      actor.addEventListener('click', triggerSig);
      actor.addEventListener('dblclick', triggerRare);
      actor.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (snd) snd.unlock();
          if (controller) {
            controller.triggerInteractionEvent(e.shiftKey ? 'double_click' : 'single_click');
          }
        }
      });
      actor.addEventListener(
        'mouseenter',
        () => {
          if (controller) controller.triggerHover();
        },
        { passive: true }
      );

      if (interactive && !pointerListenerBound) {
        window.addEventListener('mousemove', handlePointerProximity, { passive: true });
        pointerListenerBound = true;
      }
      if (!resizeListenerBound) {
        window.addEventListener('resize', handleResize, { passive: true });
        resizeListenerBound = true;
      }
    };

    // Guard against duplicate parallel async hydrations on rapid DOM/route events.
    if (isMounting) return;
    isMounting = true;

    // Hydrate persisted state asynchronously so page reloads preserve position, facing & state.
    hydratePersistedState(creature.id)
      .then(mountWithSnapshot)
      .catch(() => mountWithSnapshot(null));
  }

  function resetPosition() {
    if (controller && typeof controller.resetPosition === 'function') {
      controller.resetPosition();
      return true;
    }
    return false;
  }

  function setPaused(paused) {
    if (activeSpider) activeSpider.update({ paused });
    if (controller) controller.setPaused(paused);
    if (renderer3d) renderer3d.update({ paused });
    if (sound && paused) sound.stopAmbient();
  }

  /**
   * Multi-phase Evolution Cinematic Overlay (safe against interruption / reduced motion).
   */
  function showEvolutionCinematic(payload) {
    if (!payload || !payload.creatureId || !creaturesMod || !creatureArt) return;
    const creature = creaturesMod.getCreatureById(payload.creatureId);
    const prevCreature = payload.previousCreatureId
      ? creaturesMod.getCreatureById(payload.previousCreatureId)
      : null;

    const existing = document.getElementById(EVO_OVERLAY_ID);
    if (existing) existing.remove();
    if (activeEvoTimer) {
      clearTimeout(activeEvoTimer);
      activeEvoTimer = null;
    }

    if (controller) controller.setEvolving(true);

    const overlay = document.createElement('div');
    overlay.id = EVO_OVERLAY_ID;
    overlay.className = `gs-evolution-overlay gs-evo--${creature.cinematic || 'standard'}`;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `Evolution unlocked: ${creature.displayName}`);
    overlay.style.setProperty('--evo-accent', creature.energyAccent);
    overlay.style.setProperty('--evo-primary', creature.energyPrimary);
    overlay.style.setProperty('--evo-glow', creature.energyGlow);

    const nextText = payload.nextCreatureName
      ? `Next Evolution: ${payload.nextCreatureName} (${Number(payload.remaining || 0).toLocaleString()} remaining)`
      : 'Supreme Evolution Achieved';

    const showReveal = () => {
      overlay.innerHTML =
        `<div class="gs-evo-card">` +
        `  <div class="gs-evo-ring" aria-hidden="true"></div>` +
        `  <div class="gs-evo-eyebrow">${creature.cinematic === 'divine' ? 'ASCENSION COMPLETE' : 'EVOLUTION UNLOCKED'}</div>` +
        `  <div class="gs-evo-stage">` +
        `    ${buildParticlesHtml(creature, 'high', false)}` +
        `    ${creatureArt.renderCreatureSvg(creature.id, { size: 164 })}` +
        `  </div>` +
        `  <div class="gs-evo-name">${creature.name}</div>` +
        `  <div class="gs-evo-class">LVL ${creature.level} / 12 · ${creature.classification}</div>` +
        `  <div class="gs-evo-stats">${Number(payload.lifetimeUniqueSolved || 0).toLocaleString()} Lifetime Unique Solved<br/>${nextText}</div>` +
        `  <button type="button" class="gs-evo-btn">Continue</button>` +
        `</div>`;

      if (sound) sound.play('evolution', creature.soundProfile || creature.id);

      const dismiss = () => {
        if (activeEvoTimer) {
          clearTimeout(activeEvoTimer);
          activeEvoTimer = null;
        }
        overlay.classList.remove('is-visible');
        setTimeout(() => {
          if (overlay.parentElement) overlay.remove();
          if (controller) controller.setEvolving(false);
        }, 320);
      };
      overlay.querySelector('.gs-evo-btn').addEventListener('click', dismiss);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) dismiss();
      });
    };

    // Brief energy accumulation phase showing previous creature before transformation reveal.
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('is-visible'));

    if (prevCreature && !reducedMotion) {
      overlay.innerHTML =
        `<div class="gs-evo-card">` +
        `  <div class="gs-evo-ring" aria-hidden="true"></div>` +
        `  <div class="gs-evo-eyebrow">ENERGY SURGING</div>` +
        `  <div class="gs-evo-stage">${creatureArt.renderCreatureSvg(prevCreature.id, { size: 148 })}</div>` +
        `  <div class="gs-evo-name">${prevCreature.name}</div>` +
        `  <div class="gs-evo-class">Transforming...</div>` +
        `</div>`;
      activeEvoTimer = setTimeout(() => {
        activeEvoTimer = null;
        showReveal();
      }, 1100);
    } else {
      showReveal();
    }
  }

  return Object.freeze({
    detectPageLayout,
    getLayoutAllowedZones,
    buildParticlesHtml,
    spawnClickBurst,
    syncStage,
    flushPersist,
    resetPosition,
    setPaused,
    unmount,
    showEvolutionCinematic,
  });
});
